import { ASSEMBLY_SCALE, CANDY_RIGS } from './appearanceRig';
import { drawHeadBack, drawHeadFront, drawNeckBack, drawNeckFront, drawContact, drawHeld, drawGrip, drawSurfaceItem, restoreFluff } from './fittedAccessories';
import { ITEMS, appearanceKey, bodySpriteUrl, type Appearance } from '../shared/appearance';
import { preloadImageAsset } from './assetsRegistry';

interface ComposedSprite { canvas: HTMLCanvasElement; url: string }
interface Entry { ready?: ComposedSprite; pending: Promise<ComposedSprite>; retryAt?: number }
const cache = new Map<string, Entry>();
const CACHE_LIMIT = 192;

/** One composition per configuration, shared by previews, DOM portraits and every Canvas racer. */
export function composeAppearance(a: Appearance): Promise<ComposedSprite> {
  const key = appearanceKey(a);
  let existing = cache.get(key);
  if (existing?.retryAt && performance.now() >= existing.retryAt) { cache.delete(key); existing = undefined; }
  if (existing) {
    cache.delete(key); cache.set(key, existing);
    return existing.pending;
  }
  const entry: Entry = { pending: null! };
  entry.pending = (async () => {
    // Only the four retained painted details need raster loading. Headwear and
    // fabric are authored as fitted back/front paths in fittedAccessories.ts.
    const selectedIds: readonly string[] = a.kind === 'modular' ? [a.headId, a.heldId] : [];
    const selected = ITEMS.filter(item => item.artwork === 'raster' && selectedIds.includes(item.id));
    const images = await Promise.all([bodySpriteUrl(a), ...selected.map(item => `/assets/customization/item-${item.id}.webp`)].map(preloadImageAsset));
    if (images.some(img => !img)) throw new Error('Candy assets could not be loaded');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const body = images[0]!;
    if (a.kind === 'modular') {
      const rig = CANDY_RIGS[a.bodyId];
      const itemImages = new Map(selected.map((item, i) => [item.id, images[i + 1]!]));
      ctx.translate(128, 240); ctx.scale(ASSEMBLY_SCALE, ASSEMBLY_SCALE); ctx.translate(-128, -240);
      drawHeadBack(ctx, a.headId, rig);
      drawNeckBack(ctx, a.neckId, rig);
      ctx.drawImage(body, 0, 0, 256, 256);
      drawContact(ctx, body, rig, a.headId, a.neckId, a.heldId === 'drum');
      drawHeadFront(ctx, a.headId, rig);
      drawNeckFront(ctx, a.neckId, rig);
      if (a.headId === 'lotus') drawSurfaceItem(ctx, 'lotus', itemImages.get('lotus')!, body, rig);
      if (a.heldId === 'drum') drawSurfaceItem(ctx, 'drum', itemImages.get('drum')!, body, rig);
      if (a.heldId === 'fan' || a.heldId === 'rice') {
        drawHeld(ctx, a.heldId, itemImages.get(a.heldId)!, rig);
        drawGrip(ctx, body, rig);
      }
      // The front brim occludes the cotton. Never repaint an opaque oval over it.
      if (a.neckId !== 'none') {
        for (const region of rig.neck.buriedEnds) restoreFluff(ctx, body, region, .88);
        const [x,y,w,h] = rig.hand.patch;
        restoreFluff(ctx, body, [x+w/2,y+h/2,w*.47,h*.44], .95);
      }
    } else ctx.drawImage(body, 0, 0, 256, 256);
    const result = { canvas, url: canvas.toDataURL('image/png') };
    entry.ready = result;
    return result;
  })();
  // Failed assets can be retried, without unhandled rejections in the shared draw loop.
  void entry.pending.catch(() => { entry.retryAt = performance.now() + 5000; });
  cache.set(key, entry);
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  return entry.pending;
}

export function getComposedAppearance(a: Appearance): HTMLCanvasElement | null {
  const entry = cache.get(appearanceKey(a));
  if (entry?.ready) {
    const key = appearanceKey(a);
    cache.delete(key); cache.set(key, entry);
    return entry.ready.canvas;
  }
  if (!entry || (entry.retryAt && performance.now() >= entry.retryAt)) void composeAppearance(a).catch(() => {});
  return null;
}
