import { COTTON_SPRITE_BY_ID, COTTON_SPRITE_ROSTER, createCharacterFromCombo } from './characters';
import type { CottonCharacter, CottonSpriteId } from './types';

export const BODY_DESIGNS = [
  { id: 'cloud', label: 'Mây / Cloud' },
  { id: 'swirl', label: 'Xoắn / Swirl' },
  { id: 'star', label: 'Sao / Star' },
  { id: 'bear', label: 'Gấu / Bear' },
  { id: 'heart', label: 'Tim / Heart' },
  { id: 'tuft', label: 'Chỏm / Tuft' },
] as const;
export const BODY_COLORS = [
  { id: 'cream', label: 'Kem / Cream', hex: '#ffefda' },
  { id: 'pink', label: 'Hồng / Pink', hex: '#ff9dc5' },
  { id: 'mint', label: 'Bạc hà / Mint', hex: '#9ae7ba' },
  { id: 'mango', label: 'Xoài / Mango', hex: '#ffd368' },
  { id: 'lilac', label: 'Tím / Lilac', hex: '#ccadf7' },
  { id: 'blue', label: 'Biển / Blue', hex: '#98d3f8' },
] as const;
export const ITEMS = [
  { id: 'non-la', label: 'Nón lá / Conical hat', slot: 'head', artwork: 'canvas' },
  { id: 'turban', label: 'Khăn đóng / Turban', slot: 'head', artwork: 'canvas' },
  { id: 'lotus', label: 'Sen / Lotus clip', slot: 'head', artwork: 'raster' },
  { id: 'scarf', label: 'Khăn rằn / Scarf', slot: 'neck', artwork: 'canvas' },
  { id: 'bandana', label: 'Khăn đỏ / Bandana', slot: 'neck', artwork: 'canvas' },
  { id: 'fan', label: 'Quạt sen / Lotus fan', slot: 'hand', artwork: 'raster' },
  { id: 'rice', label: 'Lúa / Rice', slot: 'hand', artwork: 'raster' },
  { id: 'drum', label: 'Trống đồng / Bronze drum', slot: 'chest', artwork: 'raster' },
] as const;
export type BodyId = typeof BODY_DESIGNS[number]['id'];
export type ColorId = typeof BODY_COLORS[number]['id'];
export type ItemId = typeof ITEMS[number]['id'];
export type Appearance =
  | { kind: 'preset'; presetId: CottonSpriteId }
  | { kind: 'modular'; bodyId: BodyId; colorId: ColorId;
      headId: 'none' | 'non-la' | 'turban' | 'lotus';
      neckId: 'none' | 'scarf' | 'bandana';
      heldId: 'none' | 'fan' | 'rice' | 'drum' };
export const DEFAULT_APPEARANCE: Appearance = {
  kind: 'modular', bodyId: 'cloud', colorId: 'cream', headId: 'none', neckId: 'none', heldId: 'none',
};

/** Only allow known IDs; client-supplied URLs, dimensions, anchors and metadata never reach rendering. */
export function validateAppearance(value: unknown): Appearance | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const a = value as Record<string, unknown>;
  if (a.kind === 'preset') {
    if (Object.keys(a).some(k => !['kind', 'presetId'].includes(k))) return null;
    return COTTON_SPRITE_ROSTER.some(p => p.id === a.presetId)
      ? { kind: 'preset', presetId: a.presetId as CottonSpriteId } : null;
  }
  if (a.kind !== 'modular' || !BODY_DESIGNS.some(b => b.id === a.bodyId) ||
      !BODY_COLORS.some(c => c.id === a.colorId)) return null;
  const validSlot = (id: unknown, slots: string[]) => id === 'none' || ITEMS.some(item => item.id === id && slots.includes(item.slot));
  if (!validSlot(a.headId, ['head']) || !validSlot(a.neckId, ['neck']) || !validSlot(a.heldId, ['hand', 'chest'])) return null;
  // Explicitly reject conflicting slot payloads rather than quietly accepting a second held item.
  if (Object.keys(a).some(k => !['kind', 'bodyId', 'colorId', 'headId', 'neckId', 'heldId'].includes(k))) return null;
  return { kind: 'modular', bodyId: a.bodyId, colorId: a.colorId, headId: a.headId, neckId: a.neckId, heldId: a.heldId } as Appearance;
}

export function appearanceKey(a: Appearance): string {
  return a.kind === 'preset' ? `preset:${a.presetId}`
    : `modular:${a.bodyId}:${a.colorId}:${a.headId}:${a.neckId}:${a.heldId}`;
}
export function bodySpriteUrl(a: Appearance): string {
  return a.kind === 'preset' ? COTTON_SPRITE_BY_ID[a.presetId].url
    : `/assets/customization/body-${a.bodyId}-${a.colorId}.webp`;
}
export function characterFromAppearance(appearance: Appearance): CottonCharacter {
  if (appearance.kind === 'preset') {
    const spec = COTTON_SPRITE_BY_ID[appearance.presetId];
    return { ...createCharacterFromCombo({ ...spec, spriteId: spec.id, spriteUrl: spec.url,
      displayLabel: spec.nameVi, comboKey: appearanceKey(appearance), batchIndex: 0 }, 'happy'), appearance };
  }
  const body = BODY_DESIGNS.find(b => b.id === appearance.bodyId)!;
  const color = BODY_COLORS.find(c => c.id === appearance.colorId)!;
  return { comboKey: appearanceKey(appearance), spriteId: 'candy-01', spriteUrl: bodySpriteUrl(appearance),
    silhouette: 'classic-cloud', paletteId: 'peach', accessory: 'none', expression: 'happy',
    displayLabel: `${body.label} · ${color.label}`, appearance };
}
export function randomAppearance(): Appearance {
  const pick = <T,>(values: readonly T[]) => values[Math.floor(Math.random() * values.length)];
  return { kind: 'modular', bodyId: pick(BODY_DESIGNS).id, colorId: pick(BODY_COLORS).id,
    headId: pick(['none', 'non-la', 'turban', 'lotus'] as const),
    neckId: pick(['none', 'scarf', 'bandana'] as const), heldId: pick(['none', 'fan', 'rice', 'drum'] as const) };
}
