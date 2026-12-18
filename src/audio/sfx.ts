import type { Player } from '../types/game';

// 5ms pure-zero PCM WAV data URI used to unlock iOS Safari's hardware playback channel
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YVAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';

type NavigatorWithAudioSession = Navigator & {
  audioSession?: {
    type: 'auto' | 'playback' | 'transient' | 'transient-solo' | 'ambient' | 'play-and-record';
  };
};

class TacticalAudioEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private silentEl: HTMLAudioElement | null = null;
  private silentWavPlayed = false;
  private silentBuffer: AudioBuffer | null = null;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isRunning(): boolean {
    return this.ctx?.state === 'running';
  }

  private ensureIOSPlaybackSession(): void {
    if (typeof navigator !== 'undefined') {
      try {
        const nav = navigator as NavigatorWithAudioSession;
        if (nav.audioSession && nav.audioSession.type !== 'playback') {
          nav.audioSession.type = 'playback';
        }
      } catch {
        // Ignore on browsers without writable audioSession
      }
    }

    // Fallback for iOS WebKit < 17 or strict silent-switch routing: trigger a 1-frame silent <audio> element once inside gesture
    if (!this.silentWavPlayed && typeof Audio !== 'undefined') {
      try {
        if (!this.silentEl) {
          const el = new Audio(SILENT_WAV_DATA_URI);
          el.setAttribute('playsinline', 'true');
          el.volume = 0.001;
          this.silentEl = el;
        }
        const playPromise = this.silentEl.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              this.silentWavPlayed = true;
            })
            .catch(() => {
              // Retry on next user gesture if blocked
            });
        } else {
          this.silentWavPlayed = true;
        }
      } catch {
        // Ignore in headless/non-HTMLAudio environments
      }
    }
  }

  private triggerSilentWebAudioNode(ctx: AudioContext): void {
    try {
      if (!this.silentBuffer || this.silentBuffer.sampleRate !== ctx.sampleRate) {
        this.silentBuffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      }
      const src = ctx.createBufferSource();
      src.buffer = this.silentBuffer;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Safe fallback
    }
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

    if (this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /** Must be called synchronously inside touch/click user gestures on iPhone / iOS Safari */
  public unlock(): AudioContext | null {
    this.ensureIOSPlaybackSession();
    const ctx = this.getSharedContext();
    if (!ctx) return null;

    if (ctx.state !== 'running') {
      void ctx.resume().catch(() => {});
      this.triggerSilentWebAudioNode(ctx);
    }
    return ctx;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled) return null;
    return this.unlock();
  }

  /** Crisp tactical click + mechanical thud on soldier deployment */
  public playDeploy(player: Player): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + 0.012;

    // 1. Tactical mechanical thud
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const startFreq = player === 'blue' ? 185 : 155;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.085);

    gain.gain.setValueAtTime(0.36, now);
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

    clickGain.gain.setValueAtTime(0.18, now);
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

    const now = ctx.currentTime + 0.01;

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
    brassGain.gain.linearRampToValueAtTime(0.26, now + 0.045);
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
      toneGain.gain.linearRampToValueAtTime(0.2, start + 0.012);
      toneGain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);

      toneOsc.connect(toneGain);
      toneGain.connect(ctx.destination);
      toneOsc.start(start);
      toneOsc.stop(start + 0.24);
    });
  }

  /** Crisp subtle UI click for arcade menu buttons and toggles */
  public playUiTap(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + 0.008;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.028);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  /** Subtle radio squelch chirp for pass/undo */
  public playPass(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + 0.01;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.09);

    gain.gain.setValueAtTime(0.15, now);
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

    const now = ctx.currentTime + 0.012;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, i) => {
      const t = now + i * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }
}

export const sfx = new TacticalAudioEngine();
