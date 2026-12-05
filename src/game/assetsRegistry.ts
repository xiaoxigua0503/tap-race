import { COTTON_SPRITE_ROSTER } from '../shared/characters';

/**
 * Local WebP visual assets and optional audio files served directly from `public/assets/...`.
 */
export const ASSET_SLOTS = {
  backgrounds: {
    halong: '/assets/backgrounds/halong.webp',
    trangan: '/assets/backgrounds/trangan.webp',
    hue: '/assets/backgrounds/hue.webp',
    hoian: '/assets/backgrounds/hoian.webp',
    mientay: '/assets/backgrounds/mientay.webp',
  },
  characters: {
    'candy-01': '/assets/characters/candy_01.webp',
    'candy-02': '/assets/characters/candy_02.webp',
    'candy-03': '/assets/characters/candy_03.webp',
    'candy-04': '/assets/characters/candy_04.webp',
    'candy-05': '/assets/characters/candy_05.webp',
    'candy-06': '/assets/characters/candy_06.webp',
    'candy-07': '/assets/characters/candy_07.webp',
    'candy-08': '/assets/characters/candy_08.webp',
    'candy-09': '/assets/characters/candy_09.webp',
    'candy-10': '/assets/characters/candy_10.webp',
    'candy-11': '/assets/characters/candy_11.webp',
    'candy-12': '/assets/characters/candy_12.webp',
  },
  audio: {
    lobby: '/assets/audio/lobby.mp3',
    race: '/assets/audio/race.mp3',
    countdown: '/assets/audio/countdown.mp3',
    go: '/assets/audio/go.mp3',
    finish: '/assets/audio/finish.mp3',
    podium: '/assets/audio/podium.mp3',
  },
} as const;

export type BackgroundId = keyof typeof ASSET_SLOTS.backgrounds;

const loadedImages = new Map<string, HTMLImageElement | null>();
const pendingPromises = new Map<string, Promise<HTMLImageElement | null>>();
const listeners = new Map<string, Set<() => void>>();

function notifyListeners(url: string): void {
  const subs = listeners.get(url);
  if (!subs) return;
  for (const cb of subs) {
    try {
      cb();
    } catch {}
  }
  listeners.delete(url);
}

/**
 * Starts loading (and decoding) a local image asset and caches it once ready.
 * Returns the HTMLImageElement immediately if already loaded & decoded, otherwise null.
 */
export function tryLoadOptionalImage(url: string): HTMLImageElement | null {
  if (typeof window === 'undefined') return null;
  const cached = loadedImages.get(url);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return cached;
  }
  if (!pendingPromises.has(url)) {
    void preloadImageAsset(url);
  }
  return null;
}

export function preloadImageAsset(url: string): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  const existing = loadedImages.get(url);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return Promise.resolve(existing);
  }
  const inflight = pendingPromises.get(url);
  if (inflight) return inflight;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') {
          await img.decode();
        }
      } catch {}
      if (img.naturalWidth > 0) {
        loadedImages.set(url, img);
        notifyListeners(url);
        resolve(img);
      } else {
        loadedImages.set(url, null);
        resolve(null);
      }
    };
    img.onerror = () => {
      loadedImages.set(url, null);
      pendingPromises.delete(url);
      resolve(null);
    };
    img.src = url;
  });

  pendingPromises.set(url, promise);
  return promise;
}

export function onImageReady(url: string, cb: () => void): () => void {
  const existing = loadedImages.get(url);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return () => {};
  }
  let set = listeners.get(url);
  if (!set) {
    set = new Set();
    listeners.set(url, set);
  }
  set.add(cb);
  void preloadImageAsset(url);
  return () => {
    set?.delete(cb);
  };
}

let allAssetsPromise: Promise<void> | null = null;

/**
 * Preloads & decodes all 5 WebP Vietnam scenes and all 12 WebP cotton candy sprites before the race starts.
 */
export function preloadAllGameAssets(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (allAssetsPromise) return allAssetsPromise;
  const urls: string[] = [
    ...Object.values(ASSET_SLOTS.backgrounds),
    ...COTTON_SPRITE_ROSTER.map((c) => c.url),
  ];
  allAssetsPromise = Promise.all(urls.map((u) => preloadImageAsset(u))).then(
    () => undefined,
  );
  return allAssetsPromise;
}

let cachedSoftwareCanvasMode: boolean | null = null;

/**
 * Detects headless/software WebGL rasterizers (e.g., SwiftShader, llvmpipe)
 * even when automation flags hide navigator.webdriver, allowing Canvas 2D
 * to stay on pure CPU rasterization instead of queueing expensive software GL readbacks.
 */
export function isSoftwareCanvasMode(): boolean {
  if (cachedSoftwareCanvasMode !== null) return cachedSoftwareCanvasMode;
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    cachedSoftwareCanvasMode = false;
    return false;
  }
  if (typeof navigator !== 'undefined' && navigator.webdriver) {
    cachedSoftwareCanvasMode = true;
    return true;
  }
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl');
    if (!gl) {
      cachedSoftwareCanvasMode = true;
      return true;
    }
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
      : String(gl.getParameter(gl.RENDERER));
    cachedSoftwareCanvasMode = /swiftshader|llvmpipe|software|mesa offscreen/i.test(
      renderer,
    );
    return cachedSoftwareCanvasMode;
  } catch {
    cachedSoftwareCanvasMode = false;
    return false;
  }
}
