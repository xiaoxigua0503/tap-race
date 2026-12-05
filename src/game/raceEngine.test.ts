import { DEFAULT_APPEARANCE, characterFromAppearance, type Appearance } from '../shared/appearance';
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PLAYERS, RaceEngine } from './raceEngine';

test('host credential protects start, abort, and reset from normal players', () => {
  const engine = new RaceEngine(() => 0.25);
  const { roomCode, hostSecret } = engine.createRoom({ roomCodeOverride: 'TEST' });

  const join = engine.joinPlayer({ roomCode, nickname: 'Minh Anh' });
  assert.equal(join.ok, true);

  // Normal player or wrong secret cannot start
  const badStart = engine.startCountdown(roomCode, 'wrong-secret');
  assert.equal(badStart.ok, false);

  const badStart2 = engine.startCountdown(roomCode, join.playerToken!);
  assert.equal(badStart2.ok, false);

  // Valid host secret starts countdown
  const goodStart = engine.startCountdown(roomCode, hostSecret);
  assert.equal(goodStart.ok, true);
  assert.equal(goodStart.snapshot?.status, 'countdown');

  // Wrong secret cannot abort
  const badAbort = engine.abortRace(roomCode, 'fake');
  assert.equal(badAbort.ok, false);

  // Valid host can abort without fabricating finishers
  const goodAbort = engine.abortRace(roomCode, hostSecret);
  assert.equal(goodAbort.ok, true);
  assert.equal(goodAbort.snapshot?.status, 'aborted');
  assert.equal(goodAbort.snapshot?.podium.length, 0);

  // Wrong secret cannot reset
  const badReset = engine.resetToLobby(roomCode, 'fake');
  assert.equal(badReset.ok, false);

  const goodReset = engine.resetToLobby(roomCode, hostSecret);
  assert.equal(goodReset.ok, true);
  assert.equal(goodReset.snapshot?.status, 'lobby');
});

test('rejects 101st player and keeps 100 distinct identities sharing one default appearance', () => {
  const engine = new RaceEngine(() => 0.15);
  const { roomCode } = engine.createRoom({ roomCodeOverride: 'FULL' });

  const comboKeys = new Set<string>();
  const playerIds = new Set<string>();
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const res = engine.joinPlayer({ roomCode, nickname: `VĐV ${i + 1}` });
    assert.equal(res.ok, true);
    comboKeys.add(res.state!.player.character.comboKey);
    playerIds.add(res.playerId!);
  }
  assert.equal(playerIds.size, MAX_PLAYERS);
  assert.equal(comboKeys.size, 1);

  const res101 = engine.joinPlayer({ roomCode, nickname: 'Người thứ 101' });
  assert.equal(res101.ok, false);
  assert.match(res101.error ?? '', /100/);
});

test('reconnect restores exact same player identity, character, and progress', () => {
  const engine = new RaceEngine(() => 0.42);
  const { roomCode, hostSecret } = engine.createRoom({
    roomCodeOverride: 'RECN',
    config: { targetTaps: 40 },
  });

  const join = engine.joinPlayer({ roomCode, nickname: 'Thảo Vy' });
  assert.equal(join.ok, true);
  const charBefore = join.state!.player.character;

  engine.startCountdown(roomCode, hostSecret);
  for (let i = 0; i < 3; i++) engine.tickCountdown(roomCode);

  const tapRes = engine.processTapBatch({
    roomCode,
    playerId: join.playerId!,
    playerToken: join.playerToken!,
    roundId: join.state!.roundId,
    seq: 1,
    taps: 5,
  });
  assert.equal(tapRes.ack.acceptedTaps, 5);

  engine.setPlayerConnection(roomCode, join.playerId!, false);
  const reconnect = engine.joinPlayer({
    roomCode,
    nickname: 'IgnoredOnReconnect',
    playerId: join.playerId,
    playerToken: join.playerToken,
  });
  assert.equal(reconnect.ok, true);
  assert.equal(reconnect.reconnected, true);
  assert.equal(reconnect.state?.player.nickname, 'Thảo Vy');
  assert.deepEqual(reconnect.state?.player.character, charBefore);
  assert.equal(reconnect.state?.player.acceptedTaps, 5);
  assert.equal(reconnect.state?.player.connected, true);
});

test('deduplicates tap seq, drops stale round packets, and enforces rate limits', () => {
  const engine = new RaceEngine();
  const { roomCode, hostSecret } = engine.createRoom({
    roomCodeOverride: 'RATE',
    config: { targetTaps: 100, maxTapsPerSecond: 10, maxBurstTaps: 4 },
  });

  const join = engine.joinPlayer({ roomCode, nickname: 'Quốc Bảo' });
  const round1 = join.state!.roundId;

  // Taps before GO are ignored
  engine.startCountdown(roomCode, hostSecret);
  const preGo = engine.processTapBatch(
    {
      roomCode,
      playerId: join.playerId!,
      playerToken: join.playerToken!,
      roundId: round1,
      seq: 1,
      taps: 3,
    },
    1000,
  );
  assert.equal(preGo.ack.ok, false);
  assert.equal(preGo.ack.acceptedTaps, 0);

  // Start racing
  for (let i = 0; i < 3; i++) engine.tickCountdown(roomCode, 1000);

  // Burst cap limits single packet of 10 taps to 4
  const b1 = engine.processTapBatch(
    {
      roomCode,
      playerId: join.playerId!,
      playerToken: join.playerToken!,
      roundId: round1,
      seq: 1,
      taps: 10,
    },
    2000,
  );
  assert.equal(b1.ack.ok, true);
  assert.equal(b1.ack.acceptedDelta, 4);
  assert.equal(b1.ack.droppedByRateLimit, 6);

  // Duplicate seq=1 is idempotent and does not advance
  const dup = engine.processTapBatch(
    {
      roomCode,
      playerId: join.playerId!,
      playerToken: join.playerToken!,
      roundId: round1,
      seq: 1,
      taps: 4,
    },
    2100,
  );
  assert.equal(dup.ack.ok, true);
  assert.equal(dup.ack.acceptedDelta, 0);
  assert.equal(dup.ack.acceptedTaps, 4);

  // Sliding 1s window (max 10/s): b2 gets 4 (total 8), b3 gets 2 (total 10), b4 gets 0
  const b2 = engine.processTapBatch(
    {
      roomCode,
      playerId: join.playerId!,
      playerToken: join.playerToken!,
      roundId: round1,
      seq: 2,
      taps: 4,
    },
    2200,
  );
  assert.equal(b2.ack.acceptedDelta, 4);

  const b3 = engine.processTapBatch(
    {
      roomCode,
      playerId: join.playerId!,
      playerToken: join.playerToken!,
      roundId: round1,
      seq: 3,
      taps: 4,
    },
    2300,
  );
  assert.equal(b3.ack.acceptedDelta, 2);
  assert.equal(b3.ack.acceptedTaps, 10);

  // After >1000ms window clears, player can tap again
  const b4 = engine.processTapBatch(
    {
      roomCode,
      playerId: join.playerId!,
      playerToken: join.playerToken!,
      roundId: round1,
      seq: 4,
      taps: 4,
    },
    3400,
  );
  assert.equal(b4.ack.acceptedDelta, 4);

  // Reset room -> stale roundId packets from round1 are rejected
  engine.abortRace(roomCode, hostSecret);
  const reset = engine.resetToLobby(roomCode, hostSecret);
  const round2 = reset.snapshot!.roundId;
  assert.notEqual(round1, round2);

  engine.startCountdown(roomCode, hostSecret);
  for (let i = 0; i < 3; i++) engine.tickCountdown(roomCode, 4000);

  const stale = engine.processTapBatch(
    {
      roomCode,
      playerId: join.playerId!,
      playerToken: join.playerToken!,
      roundId: round1,
      seq: 1,
      taps: 2,
    },
    4100,
  );
  assert.equal(stale.ack.ok, false);
  assert.equal(stale.ack.acceptedTaps, 0);
});

test('finish ordering is deterministic, immutable, and transitions to podium immediately after 3rd place', () => {
  const engine = new RaceEngine();
  const { roomCode, hostSecret } = engine.createRoom({
    roomCodeOverride: 'FIN3',
    config: { targetTaps: 10, maxTapsPerSecond: 20, maxBurstTaps: 6 },
  });

  const p1 = engine.joinPlayer({ roomCode, nickname: 'An' });
  const p2 = engine.joinPlayer({ roomCode, nickname: 'Bình' });
  const p3 = engine.joinPlayer({ roomCode, nickname: 'Chi' });
  const p4 = engine.joinPlayer({ roomCode, nickname: 'Dũng' });

  engine.startCountdown(roomCode, hostSecret, 1000);
  for (let i = 0; i < 3; i++) engine.tickCountdown(roomCode, 1000);

  const roundId = engine.getRoom(roomCode)!.roundId;

  // p2 finishes 1st
  engine.processTapBatch({ roomCode, playerId: p2.playerId!, playerToken: p2.playerToken!, roundId, seq: 1, taps: 6 }, 2000);
  const f1 = engine.processTapBatch({ roomCode, playerId: p2.playerId!, playerToken: p2.playerToken!, roundId, seq: 2, taps: 4 }, 3100);
  assert.equal(f1.ack.finishedPlace, 1);
  assert.equal(f1.raceCompleted, false);

  // Additional taps by finished p2 do not change place or advance
  const postFinish = engine.processTapBatch({ roomCode, playerId: p2.playerId!, playerToken: p2.playerToken!, roundId, seq: 3, taps: 4 }, 3300);
  assert.equal(postFinish.ack.acceptedDelta, 0);
  assert.equal(postFinish.ack.finishedPlace, 1);

  // p4 finishes 2nd
  engine.processTapBatch({ roomCode, playerId: p4.playerId!, playerToken: p4.playerToken!, roundId, seq: 1, taps: 6 }, 2000);
  const f2 = engine.processTapBatch({ roomCode, playerId: p4.playerId!, playerToken: p4.playerToken!, roundId, seq: 2, taps: 4 }, 3200);
  assert.equal(f2.ack.finishedPlace, 2);
  assert.equal(f2.raceCompleted, false);

  // p1 finishes 3rd -> race immediately stops and transitions to podium
  engine.processTapBatch({ roomCode, playerId: p1.playerId!, playerToken: p1.playerToken!, roundId, seq: 1, taps: 6 }, 2000);
  const f3 = engine.processTapBatch({ roomCode, playerId: p1.playerId!, playerToken: p1.playerToken!, roundId, seq: 2, taps: 4 }, 3400);
  assert.equal(f3.ack.finishedPlace, 3);
  assert.equal(f3.raceCompleted, true);
  assert.equal(f3.ack.status, 'podium');

  const snap = engine.getRoomSnapshot(roomCode, 3500)!;
  assert.equal(snap.status, 'podium');
  assert.deepEqual(
    snap.podium.map((p) => p.nickname),
    ['Bình', 'Dũng', 'An'],
  );

  // p3 taps after podium -> rejected
  const afterPodium = engine.processTapBatch({ roomCode, playerId: p3.playerId!, playerToken: p3.playerToken!, roundId, seq: 1, taps: 6 }, 3500);
  assert.equal(afterPodium.ack.ok, false);
});

test('handles fewer than 3 participants by waiting for all eligible participants', () => {
  const engine = new RaceEngine();
  const { roomCode, hostSecret } = engine.createRoom({
    roomCodeOverride: 'TWO2',
    config: { targetTaps: 8, maxTapsPerSecond: 20, maxBurstTaps: 6 },
  });

  const p1 = engine.joinPlayer({ roomCode, nickname: 'Một' });
  const p2 = engine.joinPlayer({ roomCode, nickname: 'Hai' });

  engine.startCountdown(roomCode, hostSecret, 1000);
  for (let i = 0; i < 3; i++) engine.tickCountdown(roomCode, 1000);
  const roundId = engine.getRoom(roomCode)!.roundId;

  // 1st finishes, race must stay 'racing' waiting for 2nd
  engine.processTapBatch({ roomCode, playerId: p1.playerId!, playerToken: p1.playerToken!, roundId, seq: 1, taps: 5 }, 2000);
  const r1 = engine.processTapBatch({ roomCode, playerId: p1.playerId!, playerToken: p1.playerToken!, roundId, seq: 2, taps: 3 }, 3100);
  assert.equal(r1.ack.finishedPlace, 1);
  assert.equal(r1.raceCompleted, false);
  assert.equal(engine.getRoomSnapshot(roomCode)?.status, 'racing');

  // 2nd finishes -> now transitions to podium
  engine.processTapBatch({ roomCode, playerId: p2.playerId!, playerToken: p2.playerToken!, roundId, seq: 1, taps: 5 }, 2000);
  const r2 = engine.processTapBatch({ roomCode, playerId: p2.playerId!, playerToken: p2.playerToken!, roundId, seq: 2, taps: 3 }, 3200);
  assert.equal(r2.ack.finishedPlace, 2);
  assert.equal(r2.raceCompleted, true);
  assert.equal(engine.getRoomSnapshot(roomCode)?.status, 'podium');
});

test('deterministic tie-breaking when multiple racers cross in same batch evaluation', () => {
  const engine = new RaceEngine();
  const { roomCode, hostSecret } = engine.createRoom({
    roomCodeOverride: 'TIE1',
    config: { targetTaps: 10 },
  });
  engine.joinPlayer({ roomCode, nickname: 'A' });
  engine.joinPlayer({ roomCode, nickname: 'B' });
  engine.startCountdown(roomCode, hostSecret, 1000);
  for (let i = 0; i < 3; i++) engine.tickCountdown(roomCode, 1000);

  const room = engine.getRoom(roomCode)!;
  const players = [...room.players.values()];
  // Player B needed only 1/4 of batch, Player A needed 3/4 of batch -> B crossed earlier!
  const res = engine.resolveBatchCrossings(
    room,
    [
      { player: players[0], neededFraction: 0.75, receivedAtMs: 5000 },
      { player: players[1], neededFraction: 0.25, receivedAtMs: 5000 },
    ],
    5000,
  );
  assert.equal(res.raceCompleted, true);
  assert.deepEqual(
    res.newlyFinished.map((p) => p.nickname),
    ['B', 'A'],
  );
});

test('host can remove a player in lobby with valid hostSecret', () => {
  const engine = new RaceEngine(() => 0.3);
  const { roomCode, hostSecret } = engine.createRoom({ roomCodeOverride: 'KICK' });

  const p1 = engine.joinPlayer({ roomCode, nickname: 'Người A' });
  const p2 = engine.joinPlayer({ roomCode, nickname: 'Người B' });
  assert.equal(p1.ok, true);
  assert.equal(p2.ok, true);

  // Player cannot remove another player
  const bad = engine.removePlayer(roomCode, p1.playerToken!, p2.playerId!);
  assert.equal(bad.ok, false);

  // Host can remove in lobby
  const good = engine.removePlayer(roomCode, hostSecret, p2.playerId!);
  assert.equal(good.ok, true);
  assert.equal(good.snapshot?.playerCount, 1);

  // Cannot remove during countdown/racing
  engine.startCountdown(roomCode, hostSecret);
  const midRace = engine.removePlayer(roomCode, hostSecret, p1.playerId!);
  assert.equal(midRace.ok, false);
});


test('lobby styling validates slots and credentials, preserves scoring and broadcasts canonical appearance', () => {
  const engine = new RaceEngine();
  const { roomCode, hostSecret } = engine.createRoom();
  const alice = engine.joinPlayer({ roomCode, nickname: 'Alice' });
  const bob = engine.joinPlayer({ roomCode, nickname: 'Bob' });
  const appearance: Appearance = { kind: 'modular', bodyId: 'heart', colorId: 'mint', headId: 'lotus', neckId: 'scarf', heldId: 'fan' };
  const payload = { roomCode, playerId: alice.playerId!, playerToken: alice.playerToken!, roundId: alice.state!.roundId, appearance };
  const before = alice.state!.player;
  assert.equal(engine.updateAppearance({ ...payload, playerToken: bob.playerToken! }).ok, false);
  for (const invalid of [null, {}, { ...appearance, bodyId: '__proto__' }, { ...appearance, colorId: 'unknown' },
    { ...appearance, headId: 'fan' }, { ...appearance, neckId: 'non-la' },
    { ...appearance, heldId: 'scarf' }, { ...appearance, handId: 'rice', chestId: 'drum' }]) {
    assert.equal(engine.updateAppearance({ ...payload, appearance: invalid }).ok, false);
  }
  const result = engine.updateAppearance(payload);
  assert.equal(result.ok, true);
  assert.deepEqual(result.state!.player.character.appearance, appearance);
  assert.equal(result.state!.player.acceptedTaps, before.acceptedTaps);
  assert.equal(result.state!.player.progress, before.progress);
  assert.equal(result.state!.player.rank, before.rank);
  assert.deepEqual(engine.getRoomSnapshot(roomCode)!.top10[0].character, characterFromAppearance(appearance));
  assert.equal(engine.updateAppearance({ ...payload, playerId: bob.playerId!, playerToken: bob.playerToken! }).ok, true);
  assert.deepEqual(engine.getPhoneState(roomCode, bob.playerId!)!.player.character.appearance, appearance);
  engine.setPlayerConnection(roomCode, alice.playerId!, false);
  const reconnect = engine.joinPlayer({ roomCode, nickname: 'Ignored', playerId: alice.playerId, playerToken: alice.playerToken, appearance: DEFAULT_APPEARANCE });
  assert.deepEqual(reconnect.state!.player.character.appearance, appearance);
  engine.startCountdown(roomCode, hostSecret);
  assert.equal(engine.updateAppearance({ ...payload, appearance: DEFAULT_APPEARANCE }).ok, false);
  engine.tickCountdown(roomCode); engine.tickCountdown(roomCode); engine.tickCountdown(roomCode);
  assert.equal(engine.updateAppearance(payload).ok, false);
  engine.abortRace(roomCode, hostSecret);
  assert.equal(engine.updateAppearance(payload).ok, false);
  engine.resetToLobby(roomCode, hostSecret);
  assert.equal(engine.updateAppearance(payload).ok, false, 'stale round cannot change the next lobby');
  assert.deepEqual(engine.getPhoneState(roomCode, alice.playerId!)!.player.character.appearance, appearance);
});

test('a customized appearance survives podium and complete skins replace modular layers', () => {
  const engine = new RaceEngine();
  const { roomCode, hostSecret } = engine.createRoom({ config: { targetTaps: 1, countdownSeconds: 1 } });
  const appearance: Appearance = { kind: 'preset', presetId: 'candy-08' };
  const joined = engine.joinPlayer({ roomCode, nickname: 'Racer', appearance });
  assert.equal(joined.ok, true);
  engine.startCountdown(roomCode, hostSecret); engine.tickCountdown(roomCode);
  engine.processTapBatch({ roomCode, playerId: joined.playerId!, playerToken: joined.playerToken!, roundId: joined.state!.roundId, seq: 1, taps: 1 });
  const snapshot = engine.getRoomSnapshot(roomCode)!;
  assert.equal(snapshot.status, 'podium');
  assert.deepEqual(snapshot.podium[0].character.appearance, appearance);
  assert.ok(snapshot.podium[0].character.spriteUrl.endsWith('candy_08.webp'));
});
