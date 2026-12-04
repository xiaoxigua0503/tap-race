import { ASSET_SLOTS } from '../game/assetsRegistry';

type AudioSlot = keyof typeof ASSET_SLOTS.audio;

class FestivalSoundEngine {
  private ctx: AudioContext | null = null;
  private unlocked = false;
  private muted = false;
  private activeLoop: 'none' | 'lobby' | 'race' = 'none';
  private loopTimer: number | null = null;
  private customAudioCache = new Map<AudioSlot, HTMLAudioElement | null>();
  private activeCustomBg: HTMLAudioElement | null = null;

  public isUnlocked(): boolean {
    return this.unlocked;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.activeCustomBg) {
      this.activeCustomBg.muted = muted;
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /**
   * Must be invoked from an explicit host user gesture (e.g. clicking "Bật âm thanh").
   */
  public async unlock(): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    this.unlocked = true;
    this.muted = false;
    // Probe optional local audio overrides silently
    (Object.keys(ASSET_SLOTS.audio) as AudioSlot[]).forEach((slot) => {
      this.probeCustomAudio(slot);
    });
    return true;
  }

  private probeCustomAudio(slot: AudioSlot) {
    if (this.customAudioCache.has(slot)) return;
    const url = ASSET_SLOTS.audio[slot];
    fetch(url, { method: 'HEAD' })
      .then((res) => {
        if (res.ok && res.headers.get('content-type')?.includes('audio')) {
          const audio = new Audio(url);
          audio.preload = 'auto';
          this.customAudioCache.set(slot, audio);
        } else {
          this.customAudioCache.set(slot, null);
        }
      })
      .catch(() => {
        this.customAudioCache.set(slot, null);
      });
  }

  private playCustom(slot: AudioSlot, loop = false): boolean {
    const el = this.customAudioCache.get(slot);
    if (!el) return false;
    try {
      if (loop) {
        if (this.activeCustomBg && this.activeCustomBg !== el) {
          this.activeCustomBg.pause();
          this.activeCustomBg.currentTime = 0;
        }
        el.loop = true;
        el.volume = 0.35;
        el.muted = this.muted;
        void el.play().catch(() => {});
        this.activeCustomBg = el;
      } else {
        const clone = el.cloneNode(true) as HTMLAudioElement;
        clone.volume = 0.55;
        clone.muted = this.muted;
        void clone.play().catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.12,
    delaySec = 0,
  ) {
    if (!this.ctx || !this.unlocked || this.muted) return;
    const now = this.ctx.currentTime + delaySec;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  public startMusic(mode: 'lobby' | 'race' | 'none'): void {
    if (this.activeLoop === mode) return;
    this.stopMusic();
    this.activeLoop = mode;
    if (mode === 'none' || !this.unlocked) return;

    if (this.playCustom(mode, true)) return;

    // Vietnamese pentatonic festival loop (C5, D5, E5, G5, A5, C6)
    const lobbyNotes = [523.25, 659.25, 783.99, 659.25, 880.0, 783.99, 587.33, 523.25];
    const raceNotes = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 880.0, 783.99];
    const notes = mode === 'lobby' ? lobbyNotes : raceNotes;
    const stepMs = mode === 'lobby' ? 420 : 210;
    let step = 0;

    this.loopTimer = window.setInterval(() => {
      if (!this.unlocked || this.muted) return;
      const n = notes[step % notes.length];
      if (mode === 'lobby') {
        this.playTone(n, 0.34, 'sine', 0.055);
      } else {
        this.playTone(n, 0.16, 'triangle', 0.075);
        if (step % 2 === 0) {
          // Light festival drum thump
          this.playTone(130.81, 0.1, 'sine', 0.09);
        }
      }
      step++;
    }, stepMs);
  }

  public stopMusic(): void {
    this.activeLoop = 'none';
    if (this.loopTimer !== null) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
    if (this.activeCustomBg) {
      this.activeCustomBg.pause();
      this.activeCustomBg.currentTime = 0;
      this.activeCustomBg = null;
    }
  }

  public playCountdownTick(count: number): void {
    if (!this.unlocked || this.muted) return;
    if (this.playCustom('countdown', false)) return;
    const base = count === 1 ? 659.25 : 523.25;
    this.playTone(base, 0.18, 'triangle', 0.16);
  }

  public playGo(): void {
    if (!this.unlocked || this.muted) return;
    if (this.playCustom('go', false)) return;
    this.playTone(523.25, 0.22, 'triangle', 0.18, 0);
    this.playTone(659.25, 0.24, 'triangle', 0.18, 0.06);
    this.playTone(783.99, 0.28, 'triangle', 0.18, 0.12);
    this.playTone(1046.5, 0.45, 'sine', 0.2, 0.18);
  }

  public playFinisher(place: number): void {
    if (!this.unlocked || this.muted) return;
    if (this.playCustom('finish', false)) return;
    const root = place === 1 ? 783.99 : place === 2 ? 659.25 : 587.33;
    this.playTone(root, 0.2, 'sine', 0.16, 0);
    this.playTone(root * 1.25, 0.26, 'triangle', 0.16, 0.08);
    this.playTone(root * 1.5, 0.35, 'sine', 0.15, 0.16);
  }

  public playPodiumCelebration(): void {
    if (!this.unlocked || this.muted) return;
    this.stopMusic();
    if (this.playCustom('podium', false)) return;
    const fanfare = [
      [523.25, 0, 0.18],
      [659.25, 0.1, 0.18],
      [783.99, 0.2, 0.22],
      [1046.5, 0.34, 0.55],
      [880.0, 0.56, 0.18],
      [1046.5, 0.72, 0.75],
    ] as const;
    for (const [freq, delay, dur] of fanfare) {
      this.playTone(freq, dur, 'triangle', 0.17, delay);
    }
  }
}

export const soundEngine = new FestivalSoundEngine();
