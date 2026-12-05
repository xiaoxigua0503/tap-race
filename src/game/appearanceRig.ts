import type { BodyId } from '../shared/appearance';

export interface Attachment { x: number; y: number; scale: number; angle: number }
export interface CandyRig {
  head: Attachment;
  neck: Attachment & { width: number; drop: number; buriedEnds: readonly (readonly [number, number, number, number])[] };
  hand: Attachment & { root: readonly [number, number]; riceAngle: number; patch: readonly [number, number, number, number] };
  chest: Attachment & { fluff: readonly [number, number, number, number] };
}
/** Authored against the bare 256px artwork, not the legacy decorated skins.
 * Angles are degrees. Every shape has its own fitting, grip and overlap regions.
 * One uniform assembly scale reserves space for held objects without distorting assets.
 */
export const CANDY_RIGS: Record<BodyId, CandyRig> = {
  cloud: {
    head: { x: 127, y: 91, scale: 1.04, angle: -9 },
    neck: { x: 147, y: 171, scale: 1, angle: -7, width: 140, drop: 38, buriedEnds: [[76,171,9,11],[214,159,8,8]] },
    hand: { x: 216, y: 185, scale: 1, angle: 41, root: [203, 182], riceAngle: 15, patch: [86, 168, 37, 25] },
    chest: { x: 144, y: 181, scale: 1, angle: -13, fluff: [145, 202, 19, 3] },
  },
  swirl: {
    head: { x: 135, y: 88, scale: .98, angle: -12 },
    neck: { x: 150, y: 176, scale: .94, angle: -10, width: 135, drop: 37, buriedEnds: [[82,177,9,10],[215,161,7,9]] },
    hand: { x: 218, y: 191, scale: .96, angle: 44, root: [203, 189], riceAngle: 17, patch: [89, 172, 35, 25] },
    chest: { x: 146, y: 185, scale: .95, angle: -16, fluff: [148, 206, 18, 3] },
  },
  star: {
    head: { x: 124, y: 88, scale: 1.02, angle: -6 },
    neck: { x: 146, y: 172, scale: .94, angle: -6, width: 137, drop: 37, buriedEnds: [[77,172,8,9],[212,161,7,8]] },
    hand: { x: 217, y: 184, scale: .95, angle: 47, root: [204, 180], riceAngle: 14, patch: [90, 167, 34, 25] },
    chest: { x: 141, y: 181, scale: .92, angle: -9, fluff: [143, 201, 18, 3] },
  },
  bear: {
    head: { x: 130, y: 95, scale: 1.06, angle: -10 },
    neck: { x: 150, y: 174, scale: .98, angle: -9, width: 142, drop: 36, buriedEnds: [[78,175,8,10],[218,158,7,9]] },
    hand: { x: 217, y: 190, scale: 1.02, angle: 43, root: [204, 185], riceAngle: 16, patch: [89, 173, 37, 25] },
    chest: { x: 146, y: 185, scale: .96, angle: -12, fluff: [148, 207, 19, 3] },
  },
  heart: {
    head: { x: 128, y: 94, scale: 1.02, angle: -13 },
    neck: { x: 146, y: 174, scale: .94, angle: -12, width: 136, drop: 35, buriedEnds: [[77,176,9,10],[210,158,8,8]] },
    hand: { x: 214, y: 187, scale: .97, angle: 46, root: [201, 183], riceAngle: 18, patch: [84, 173, 35, 25] },
    chest: { x: 141, y: 182, scale: .94, angle: -17, fluff: [143, 204, 18, 3] },
  },
  tuft: {
    head: { x: 131, y: 94, scale: .97, angle: -8 },
    neck: { x: 149, y: 179, scale: .91, angle: -7, width: 130, drop: 34, buriedEnds: [[83,180,8,10],[211,167,7,8]] },
    hand: { x: 216, y: 193, scale: .93, angle: 42, root: [203, 189], riceAngle: 13, patch: [87, 178, 35, 24] },
    chest: { x: 144, y: 189, scale: .92, angle: -11, fluff: [145, 209, 17, 3] },
  },
};
export const ASSEMBLY_SCALE = .88;
