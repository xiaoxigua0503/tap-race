import assert from 'node:assert/strict';
import test from 'node:test';
import { createCandyIdleProfile, sampleCandyIdle } from './candyIdleMotion';

test('100 identities retain individual motion across reconstructed snapshots', () => {
  const profiles = Array.from({ length: 100 }, (_, i) => createCandyIdleProfile(`player-${i}`));
  assert.equal(new Set(profiles.map(p => p.period)).size, 100);
  assert.equal(new Set(profiles.map(p => p.phase)).size, 100);
  for (const [i, profile] of profiles.entries()) {
    assert.deepEqual(createCandyIdleProfile(`player-${i}`), profile);
    assert.ok(profile.period >= 1.2 && profile.period <= 2.2);
    assert.deepEqual(sampleCandyIdle(120, profile), sampleCandyIdle(120, { ...profile }));
  }
});

test('idle stays above planted feet, returns to rest, and remains continuous across loops', () => {
  const profile = { ...createCandyIdleProfile('mascot'), phase: 0 };
  let grounded = 0;
  let airborne = 0;
  let previous = sampleCandyIdle(0, profile);
  for (let i = 1; i <= 8000; i++) {
    const pose = sampleCandyIdle(i / 1000 * profile.period, profile);
    assert.ok(pose.hop >= 0 && pose.hop <= profile.height * 1.51);
    assert.ok(pose.scaleX > 0.9 && pose.scaleX < 1.1);
    assert.ok(pose.scaleY > 0.89 && pose.scaleY < 1.11);
    assert.ok(Math.abs(pose.hop - previous.hop) < 0.25);
    if (pose.hop === 0) grounded++;
    else airborne++;
    previous = pose;
  }
  assert.ok(grounded > 2000, 'brief planted pauses between jumps');
  assert.ok(airborne > 2000, 'repeated hops persist over multiple loops');
  assert.deepEqual(sampleCandyIdle(0, profile), sampleCandyIdle(4 * profile.period, profile));
});
