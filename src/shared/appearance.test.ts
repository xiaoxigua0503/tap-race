import { CANDY_RIGS } from '../game/appearanceRig';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { BODY_DESIGNS, BODY_COLORS, ITEMS, DEFAULT_APPEARANCE, appearanceKey, bodySpriteUrl, characterFromAppearance, validateAppearance } from './appearance';
import { COTTON_SPRITE_ROSTER } from './characters';

test('selectable bodies have assets and independent rigs; raster accessories exist', () => {
  for (const body of BODY_DESIGNS) {
    for (const color of BODY_COLORS) {
      const appearance = { ...DEFAULT_APPEARANCE, bodyId: body.id, colorId: color.id };
      const valid = validateAppearance(appearance)!;
      assert.ok(valid);
      assert.ok(existsSync(`public${bodySpriteUrl(valid)}`));
    }
    for (const slot of ['head', 'neck', 'hand', 'chest'] as const) {
      assert.ok(Number.isFinite(CANDY_RIGS[body.id][slot].angle));
      assert.ok(CANDY_RIGS[body.id][slot].scale > 0);
    }
    assert.ok(existsSync(`public/assets/customization/mask-${body.id}.png`));
  }
  for (const item of ITEMS.filter(item => item.artwork === 'raster')) assert.ok(existsSync(`public/assets/customization/item-${item.id}.webp`));
});

test('complete skins remain a distinct allowlisted category with no recolor or extra items', () => {
  for (const sprite of COTTON_SPRITE_ROSTER) {
    const appearance = validateAppearance({ kind: 'preset', presetId: sprite.id })!;
    assert.equal(characterFromAppearance(appearance).spriteUrl, sprite.url);
  }
  assert.equal(validateAppearance({ kind: 'preset', presetId: 'constructor' }), null);
  assert.equal(validateAppearance({ ...DEFAULT_APPEARANCE, spriteUrl: 'https://example.com/evil.svg' }), null);
  assert.equal(appearanceKey(DEFAULT_APPEARANCE), appearanceKey(validateAppearance({ ...DEFAULT_APPEARANCE })!));
});


test('each body has an independent fit, grip, and neck occlusion configuration', () => {
  for (const slot of ['head', 'neck', 'hand', 'chest'] as const) {
    assert.equal(new Set(BODY_DESIGNS.map(body => JSON.stringify(CANDY_RIGS[body.id][slot]))).size, BODY_DESIGNS.length);
  }
  for (const rig of Object.values(CANDY_RIGS)) {
    assert.ok(rig.neck.buriedEnds.length >= 2);
    assert.ok(rig.hand.riceAngle < rig.hand.angle, 'rice rises from the same grip without using the fan pose');
    const [x,y,w,h] = rig.hand.patch;
    assert.ok(x >= 0 && y >= 0 && x+w <= 256 && y+h <= 256);
  }
});
