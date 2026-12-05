/** Cosmetic, deterministic motion. IDs never depend on roster order or snapshot identity. */
export interface CandyIdleProfile {
  period: number;
  phase: number;
  height: number;
  wiggle: number;
  tilt: number;
  direction: number;
}

export function createCandyIdleProfile(id: string): CandyIdleProfile {
  let seed = 2166136261;
  for (const char of id) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
  const next = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
  return {
    period: 1.2 + next(),
    phase: next() * 4,
    height: 5 + next() * 4,
    wiggle: 0.7 + next() * 1.1,
    tilt: 0.025 + next() * 0.035,
    direction: next() < 0.5 ? -1 : 1,
  };
}

// Four beats: two alternating hops, an excited high hop, then a double hop.
// Every hop includes planted anticipation, flight, landing compression, and rest.
export function sampleCandyIdleBeat(cycles: number) {
  const beat = ((cycles % 4) + 4) % 4;
  const index = Math.floor(beat);
  let t = beat - index;
  let boost = index === 2 ? 1.5 : 1;
  if (index === 3) {
    if (t < 0.48) t /= 0.48;
    else t = (t - 0.48) / 0.52;
    boost = 0.78;
  }
  let hop = 0;
  let squash = 0;
  if (t < 0.14) squash = Math.sin(t / 0.14 * Math.PI / 2);
  else if (t < 0.22) squash = 1 - (t - 0.14) / 0.08 * 1.7;
  else if (t < 0.66) {
    const flight = (t - 0.22) / 0.44;
    hop = Math.sin(flight * Math.PI) * boost;
    squash = -0.7 * (1 - flight);
  } else if (t < 0.76) squash = Math.sin((t - 0.66) / 0.1 * Math.PI) * 0.8;
  const direction = index % 2 === 0 ? 1 : -1;
  const sway = Math.sin(Math.PI * t) * direction;
  return { hop, squash, sway };
}

export function sampleCandyIdle(time: number, profile: CandyIdleProfile, amount = 1) {
  const pose = sampleCandyIdleBeat(time / profile.period + profile.phase);
  return {
    hop: pose.hop * profile.height * amount,
    x: pose.sway * profile.wiggle * profile.direction * amount,
    tilt: pose.sway * profile.tilt * profile.direction * amount,
    scaleX: 1 + pose.squash * 0.085 * amount,
    scaleY: 1 - pose.squash * 0.10 * amount,
  };
}
