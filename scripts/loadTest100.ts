import { BODY_DESIGNS, BODY_COLORS, appearanceKey, type Appearance } from '../src/shared/appearance';
import assert from 'node:assert/strict';
import { io, type Socket } from 'socket.io-client';
import { createGameServer } from '../server';
import type { PhonePlayerState, RoomSnapshot, TapBatchAck } from '../src/shared/types';

/**
 * Synthetic Load Test for 100 concurrent Socket.IO clients.
 * Note: This verifies server throughput, 100-player join/cap, tap batching,
 * broadcast delivery, and podium transition on localhost loopback.
 * It is NOT a substitute for testing 100 real mobile phones on event Wi-Fi/4G.
 */
async function main() {
  const externalUrl = process.env.LOAD_TEST_URL;
  let serverHandle: Awaited<ReturnType<typeof createGameServer>> | null = null;
  let targetUrl = externalUrl || '';

  if (!targetUrl) {
    serverHandle = await createGameServer({ serveAssets: false });
    await new Promise<void>((resolve) => {
      serverHandle!.server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = serverHandle.server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind ephemeral port');
    }
    targetUrl = `http://127.0.0.1:${addr.port}`;
  }

  console.log(`[LoadTest] Target server: ${targetUrl}`);

  const hostSocket = io(targetUrl, {
    transports: ['websocket'],
    forceNew: true,
  });

  await new Promise<void>((resolve, reject) => {
    hostSocket.on('connect', () => resolve());
    hostSocket.on('connect_error', reject);
  });

  // Create room with shorter distance (24 taps) so 100-client full race test finishes in ~8s
  const created = await new Promise<{
    ok: boolean;
    roomCode: string;
    hostSecret: string;
    snapshot: RoomSnapshot;
  }>((resolve) => {
    hostSocket.emit(
      'host:create',
      { protocolVersion:2, isDemo: false, config: { targetTaps: 24, countdownSeconds: 1 } },
      resolve,
    );
  });

  assert.equal(created.ok, true, 'Host room creation failed');
  const { roomCode, hostSecret } = created;
  console.log(`[LoadTest] Created room ${roomCode}`);

  let hostSnapshotsReceived = 0;
  let podiumSnapshot: RoomSnapshot | null = null;
  hostSocket.on('room:progress',()=>{hostSnapshotsReceived+=1;});
  hostSocket.on('room:snapshot', () => {
    hostSnapshotsReceived += 1;
  });
  hostSocket.on('room:podium', (snap: RoomSnapshot) => {
    podiumSnapshot = snap;
  });

  interface ClientRecord {
    idx: number;
    socket: Socket;
    playerId: string;
    playerToken: string;
    tapEpoch: string;
    roundId: string;
    seq: number;
    acceptedTaps: number;
    updatesReceived: number;
    finishedPlace: number | null;
  }

  const clients: ClientRecord[] = [];
  const CLIENT_COUNT = 100;

  // Connect and join 100 clients concurrently in waves of 25
  for (let start = 0; start < CLIENT_COUNT; start += 25) {
    const batch = Array.from({ length: 25 }, async (_, offset) => {
      const idx = start + offset + 1;
      const sock = io(targetUrl, {
        transports: ['websocket'],
        forceNew: true,
      });
      await new Promise<void>((resolve, reject) => {
        sock.once('connect', () => resolve());
        sock.once('connect_error', reject);
      });

      const joinRes = await new Promise<{
        ok: boolean;
        error?: string;
        playerId?: string;
        playerToken?: string;
        tapEpoch?: string;
        state?: PhonePlayerState;
      }>((resolve) => {
        sock.emit(
          'player:join',
          { roomCode, nickname: `Khach_${idx}`, protocolVersion:2 },
          resolve,
        );
      });

      assert.equal(joinRes.ok, true, `Client ${idx} failed to join: ${joinRes.error}`);
      const rec: ClientRecord = {
        idx,
        socket: sock,
        playerId: joinRes.playerId!,
        playerToken: joinRes.playerToken!,
        tapEpoch: joinRes.tapEpoch!,
        roundId: joinRes.state!.roundId,
        seq: 0,
        acceptedTaps: 0,
        updatesReceived: 0,
        finishedPlace: null,
      };
      sock.on('phone:state', (st: PhonePlayerState) => {
        rec.updatesReceived += 1;
        rec.roundId = st.roundId;
        rec.acceptedTaps = st.player.acceptedTaps;
        rec.finishedPlace = st.player.finishedPlace;
      });
      sock.on('phone:progress', (st: import('../src/network/protocol').PhoneProgress)=>{rec.updatesReceived++;rec.acceptedTaps=st.player[1];rec.finishedPlace=st.player[3];});
      sock.on('room:snapshot', () => {
        rec.updatesReceived += 1;
      });
      clients.push(rec);
    });
    await Promise.all(batch);
  }

  console.log(`[LoadTest] All ${clients.length} clients joined room ${roomCode}`);

  const appearances = new Map<string, Appearance>();
  await Promise.all(clients.map(async (c, i) => {
    const appearance: Appearance = { kind: 'modular', bodyId: BODY_DESIGNS[i % 6].id,
      colorId: BODY_COLORS[Math.floor(i / 6) % 6].id,
      headId: (['none', 'non-la', 'turban', 'lotus'] as const)[Math.floor(i / 36) % 4],
      neckId: i % 2 ? 'scarf' : 'bandana', heldId: i % 3 ? 'fan' : 'drum' };
    appearances.set(c.playerId, appearance);
    const res = await new Promise<{ ok: boolean; state?: PhonePlayerState }>(resolve => c.socket.emit('player:appearance',
      { roomCode, playerId: c.playerId, playerToken: c.playerToken, roundId: c.roundId, appearance }, resolve));
    assert.equal(res.ok, true);
    assert.deepEqual(res.state!.player.character.appearance, appearance);
    assert.equal(res.state!.player.acceptedTaps, 0);
  }));
  const observer = io(targetUrl, { transports: ['websocket'], forceNew: true });
  await new Promise<void>(resolve => observer.once('connect', resolve));
  const watching = await new Promise<{ ok: boolean; snapshot: RoomSnapshot }>(resolve => observer.emit('projector:watch', { roomCode, protocolVersion:2 }, resolve));
  assert.equal(watching.ok, true);
  for (const player of watching.snapshot.players) assert.deepEqual(player.character.appearance, appearances.get(player.id));
  const first = clients[0];
  const rejoined = await new Promise<{ ok: boolean; state: PhonePlayerState; tapEpoch:string; nextTapSeq:number }>(resolve => first.socket.emit('player:join',
    { roomCode, nickname: 'Ignored', playerId: first.playerId, playerToken: first.playerToken, protocolVersion:2 }, resolve));
  assert.equal(rejoined.ok, true);first.tapEpoch=rejoined.tapEpoch;first.seq=rejoined.nextTapSeq-1;
  assert.deepEqual(rejoined.state.player.character.appearance, appearances.get(first.playerId));
  console.log('[LoadTest] 100 styles saved, shared with projector, and retained on reconnect');

  // Verify 101st client is rejected gracefully
  const sock101 = io(targetUrl, { transports: ['websocket'], forceNew: true });
  await new Promise<void>((resolve) => sock101.once('connect', () => resolve()));
  const res101 = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
    sock101.emit('player:join', { roomCode, nickname: 'Client_101' }, resolve);
  });
  assert.equal(res101.ok, false, '101st client should be rejected');
  sock101.disconnect();
  console.log(`[LoadTest] Verified 101st client rejected: "${res101.error}"`);

  // Start race
  const goPromise = new Promise<void>((resolve) => {
    hostSocket.once('room:go', () => resolve());
  });
  const startRes = await new Promise<{ ok: boolean }>((resolve) => {
    hostSocket.emit('host:start', { roomCode, hostSecret }, resolve);
  });
  assert.equal(startRes.ok, true);
  const locked = await new Promise<{ ok: boolean }>(resolve => first.socket.emit('player:appearance',
    { roomCode, playerId: first.playerId, playerToken: first.playerToken, roundId: first.roundId, appearance: { kind: 'preset', presetId: 'candy-01' } }, resolve));
  assert.equal(locked.ok, false, 'styling must lock immediately at countdown');
  await goPromise;
  console.log('[LoadTest] Countdown complete -> GO received!');

  // All 100 clients send tap batches every 140ms until podium finishes
  const tapTimer = setInterval(() => {
    if (podiumSnapshot) return;
    for (const c of clients) {
      if (c.finishedPlace !== null) continue;
      // Vary tap speed slightly per client so top 3 pull ahead naturally
      const taps = c.idx <= 5 ? 2 : 1;
      c.seq += 1;
      c.socket.emit(
        'player:tapBatch',
        {
          roomCode,
          playerId: c.playerId,
          playerToken: c.playerToken,
          tapEpoch: c.tapEpoch,
          roundId: c.roundId,
          seq: c.seq,
          taps,
        },
        (ack: TapBatchAck) => {
          if (ack?.ok) {
            c.acceptedTaps = ack.acceptedTaps;
            c.finishedPlace = ack.finishedPlace;
          }
        },
      );
    }
  }, 140);

  // Wait for podium (timeout 15s)
  const deadline = Date.now() + 15000;
  while (!podiumSnapshot && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 100));
  }
  clearInterval(tapTimer);

  assert.ok(podiumSnapshot, 'Race did not reach podium within timeout');
  const podium = (podiumSnapshot as RoomSnapshot).podium;
  assert.equal(podium.length, 3, 'Podium must have exactly 3 finishers');
  for (const player of podium) assert.equal(appearanceKey(player.character.appearance!), appearanceKey(appearances.get(player.id)!));

  const advancedClients = clients.filter((c) => c.acceptedTaps > 0).length;
  const updatedClients = clients.filter((c) => c.updatesReceived > 0).length;

  console.log(
    `[LoadTest] SUCCESS! Advanced=${advancedClients}/100, ReceivedUpdates=${updatedClients}/100, HostSnapshots=${hostSnapshotsReceived}`,
  );
  console.log(
    `[LoadTest] Top 3: ${podium.map((p) => `#${p.finishedPlace} ${p.nickname} (${p.finishTimeMs}ms)`).join(' | ')}`,
  );

  assert.equal(advancedClients, 100, 'Every client should advance');
  assert.equal(updatedClients, 100, 'Every client should receive updates');

  for (const c of clients) c.socket.disconnect();
  observer.disconnect();
  hostSocket.disconnect();
  if (serverHandle) {
    await new Promise<void>((resolve) => serverHandle!.server.close(() => resolve()));
  }
  process.exit(0);
}

main().catch((err) => {
  console.error('[LoadTest] FAILED:', err);
  process.exit(1);
});
