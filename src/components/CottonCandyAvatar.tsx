import { useCandySprite } from './CandyPortrait';
import { useMemo, type CSSProperties } from 'react';
import { createCandyIdleProfile } from '../game/candyIdleMotion';
import type { CottonCharacter } from '../shared/types';

interface CottonCandyAvatarProps {
  character: CottonCharacter;
  size?: number;
  animate?: boolean;
  idle?: boolean;
  motionId?: string;
  expressive?: boolean;
  isFinished?: boolean;
  className?: string;
}

export function CottonCandyAvatar({
  character,
  size = 80,
  animate = false,
  idle = false,
  motionId,
  expressive = false,
  isFinished = false,
  className = '',
}: CottonCandyAvatarProps) {
  const id = motionId ?? character.comboKey ?? character.spriteId;
  const profile = useMemo(() => createCandyIdleProfile(id), [id]);
  const spriteUrl = useCandySprite(character);
  const running = animate || isFinished;
  const style = {
    width: size,
    height: size,
    '--idle-duration': `${profile.period * 4}s`,
    '--idle-delay': `${-profile.phase * profile.period}s`,
    '--hop-height': `${profile.height * size / 98 * (expressive ? 1.35 : 1)}px`,
    '--wiggle': `${profile.wiggle * size / 98}px`,
    '--tilt': `${profile.tilt * profile.direction}rad`,
    '--direction': profile.direction,
    '--idle-weight': idle && !running ? 1 : 0,
    '--run-weight': running ? 1 : 0,
    '--run-height': `${size / 98 * (isFinished ? 5.5 : 9)}px`,
    '--run-duration': isFinished ? '0.7s' : '0.96s',
  } as CSSProperties;

  // Transparent DOM sprites share CSS animations: no per-avatar Canvas or frame loop.
  // Nested transforms blend idle out and running in over 220ms during a mode change.
  return (
    <div style={style} className={`candy-avatar relative shrink-0 select-none ${className}`}
      data-motion-id={id} aria-label={character.displayLabel}>
      <div className="candy-contact-shadow absolute rounded-full" aria-hidden="true" />
      <div className="candy-idle-pose relative z-10 w-full h-full">
        <img src={spriteUrl} alt={character.displayLabel} width={size} height={size}
          draggable={false} className="candy-run-pose w-full h-full object-contain block" />
      </div>
    </div>
  );
}
