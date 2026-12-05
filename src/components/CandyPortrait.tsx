import { useEffect, useState } from 'react';
import { appearanceKey, bodySpriteUrl } from '../shared/appearance';
import { composeAppearance } from '../game/appearanceSprites';
import type { CottonCharacter } from '../shared/types';

export function useCandySprite(character: CottonCharacter): string {
  const appearance = character.appearance;
  const key = appearance ? appearanceKey(appearance) : character.spriteUrl;
  const [composed, setComposed] = useState<{ key: string; url: string } | null>(null);
  useEffect(() => {
    if (!appearance || appearance.kind === 'preset') return;
    let active = true;
    void composeAppearance(appearance).then(sprite => {
      if (active) setComposed({ key, url: sprite.url });
    }).catch(() => {});
    return () => { active = false; };
  }, [key]);
  if (composed?.key === key) return composed.url;
  return appearance ? bodySpriteUrl(appearance) : character.spriteUrl;
}

export function CandyPortrait({ character, size, className = '' }: { character: CottonCharacter; size: number; className?: string }) {
  const src = useCandySprite(character);
  return <img src={src} alt={character.displayLabel} width={size} height={size} className={`object-contain shrink-0 ${className}`} />;
}
