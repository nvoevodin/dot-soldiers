import type { Player } from '../types/game';

class TacticalAudioEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getSharedContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled) return null;
    return this.getSharedContext();
  }

  /** Crisp tactical click + mechanical thud on soldier deployment */
  public playDeploy(player: Player): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Tactical mechanical thud
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const startFreq = player === 'blue' ? 185 : 155;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.085);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);

    // 2. Crisp tactical switch click
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = 'sine';
    clickOsc.frequency.setValueAtTime(player === 'blue' ? 1480 : 1240, now);
    clickOsc.frequency.exponentialRampToValueAtTime(420, now + 0.025);

    clickGain.gain.setValueAtTime(0.11, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);

    clickOsc.connect(clickGain);
    clickGain.connect(ctx.destination);
    clickOsc.start(now);
    clickOsc.stop(now + 0.032);
  }

  /** Distinct low-brass swell + tactical radio chime when a capture occurs */
  public playCapture(capturedCount = 1): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // Low-brass resonant chord
    const brassOsc = ctx.createOscillator();
    const brassSub = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const brassGain = ctx.createGain();

    brassOsc.type = 'sawtooth';
    brassSub.type = 'triangle';
    const baseFreq = capturedCount >= 3 ? 130.81 : 110.0; // C3 or A2
    brassOsc.frequency.setValueAtTime(baseFreq, now);
    brassSub.frequency.setValueAtTime(baseFreq * 1.5, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(240, now);
    filter.frequency.exponentialRampToValueAtTime(980, now + 0.14);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.45);
    filter.Q.value = 3.2;

    brassGain.gain.setValueAtTime(0.001, now);
    brassGain.gain.linearRampToValueAtTime(0.18, now + 0.045);
    brassGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

    brassOsc.connect(filter);
    brassSub.connect(filter);
    filter.connect(brassGain);
    brassGain.connect(ctx.destination);

    brassOsc.start(now);
    brassSub.start(now);
    brassOsc.stop(now + 0.52);
    brassSub.stop(now + 0.52);

    // Tactical radio confirmation chime (two-tone ping)
    const tones = capturedCount >= 2 ? [659.25, 880, 1046.5] : [587.33, 880];
    tones.forEach((freq, idx) => {
      const start = now + 0.05 + idx * 0.075;
      const toneOsc = ctx.createOscillator();
      const toneGain = ctx.createGain();
      toneOsc.type = 'sine';
      toneOsc.frequency.setValueAtTime(freq, start);

      toneGain.gain.setValueAtTime(0.001, start);
      toneGain.gain.linearRampToValueAtTime(0.12, start + 0.012);
      toneGain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);

      toneOsc.connect(toneGain);
      toneGain.connect(ctx.destination);
      toneOsc.start(start);
      toneOsc.stop(start + 0.24);
    });
  }

  /** Subtle radio squelch chirp for pass/undo */
  public playPass(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.09);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  /** Mission complete confirmation triad */
  public playGameOver(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, i) => {
      const t = now + i * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }
}

export const sfx = new TacticalAudioEngine();
