/**
 * Optional local asset replacement slots.
 * Drop files into `public/assets/...` following these paths to override
 * built-in procedural illustrations or synthesized Web Audio effects.
 */
export const ASSET_SLOTS = {
  backgrounds: {
    halong: '/assets/backgrounds/halong.jpg',
    trangan: '/assets/backgrounds/trangan.jpg',
    hue: '/assets/backgrounds/hue.jpg',
    hoian: '/assets/backgrounds/hoian.jpg',
    mientay: '/assets/backgrounds/mientay.jpg',
  },
  characters: {
    'classic-cloud': '/assets/characters/classic-cloud.png',
    'swirl-cone': '/assets/characters/swirl-cone.png',
    'bear-tuft': '/assets/characters/bear-tuft.png',
    'star-puff': '/assets/characters/star-puff.png',
    'bunny-fluff': '/assets/characters/bunny-fluff.png',
    'crown-bun': '/assets/characters/crown-bun.png',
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

/**
 * Non-blocking preload for optional custom PNG/JPG overrides.
 * Returns loaded image if present and valid, otherwise null (falls back to built-in vector art).
 */
export function tryLoadOptionalImage(url: string): HTMLImageElement | null {
  if (typeof window === 'undefined') return null;
  if (loadedImages.has(url)) {
    return loadedImages.get(url) ?? null;
  }
  loadedImages.set(url, null);
  const img = new Image();
  img.onload = () => {
    if (img.naturalWidth > 0) {
      loadedImages.set(url, img);
    }
  };
  img.onerror = () => {
    loadedImages.set(url, null);
  };
  img.src = url;
  return null;
}
