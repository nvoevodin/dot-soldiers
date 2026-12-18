import { sfx } from './sfx';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

type BassStyle = 'pulse' | 'steady' | 'sync';
type ArpStyle = 'wave' | 'rise' | 'skip';

interface BarSpec {
  root: number;
  fifth: number;
  chord: [number, number, number, number];
  lead: (number | null)[]; // 8 eighth-note steps
}

interface TrackSpec {
  id: string;
  title: string;
  bpm: number;
  filterHz: number;
  arpWave: OscillatorType;
  leadWave: OscillatorType;
  bassStyle: BassStyle;
  arpStyle: ArpStyle;
  bars: BarSpec[];
}

export interface CompiledTrack {
  id: string;
  title: string;
  bpm: number;
  filterHz: number;
  arpWave: OscillatorType;
  leadWave: OscillatorType;
  bass: (number | null)[];
  arp: (number | null)[];
  lead: (number | null)[];
}

function compileTrack(spec: TrackSpec): CompiledTrack {
  const bass: (number | null)[] = [];
  const arp: (number | null)[] = [];
  const lead: (number | null)[] = [];

  for (const bar of spec.bars) {
    const [c0, c1, c2, c3] = bar.chord;
    const { root, fifth } = bar;

    if (spec.bassStyle === 'pulse') {
      bass.push(root, null, null, fifth, null, root, null, fifth);
    } else if (spec.bassStyle === 'steady') {
      bass.push(root, null, fifth, null, root, null, fifth, null);
    } else {
      bass.push(root, null, fifth, root, null, null, fifth, null);
    }

    if (spec.arpStyle === 'wave') {
      arp.push(c0, c1, c2, c3, c2, c1, c0, c2);
    } else if (spec.arpStyle === 'rise') {
      arp.push(c0, c1, c2, c3, c1, c2, c3, null);
    } else {
      arp.push(c0, null, c1, c2, null, c3, c2, c1);
    }

    for (let i = 0; i < 8; i++) {
      lead.push(bar.lead[i] ?? null);
    }
  }

  return {
    id: spec.id,
    title: spec.title,
    bpm: spec.bpm,
    filterHz: spec.filterHz,
    arpWave: spec.arpWave,
    leadWave: spec.leadWave,
    bass,
    arp,
    lead,
  };
}

const RAW_TRACKS: TrackSpec[] = [
  {
    id: 'operation-midnight',
    title: 'Operation Midnight',
    bpm: 86,
    filterHz: 1120,
    arpWave: 'square',
    leadWave: 'triangle',
    bassStyle: 'pulse',
    arpStyle: 'wave',
    bars: [
      { root: 38, fifth: 45, chord: [62, 65, 69, 76], lead: [null, null, 74, null, 76, null, 74, null] },
      { root: 34, fifth: 41, chord: [58, 62, 65, 69], lead: [72, null, null, null, 69, null, null, null] },
      { root: 31, fifth: 38, chord: [55, 58, 62, 65], lead: [null, null, 70, null, 72, null, 74, null] },
      { root: 33, fifth: 40, chord: [57, 62, 64, 67], lead: [69, null, null, null, null, null, null, null] },
      { root: 38, fifth: 45, chord: [62, 65, 69, 76], lead: [null, null, 77, null, 76, null, 74, null] },
      { root: 41, fifth: 48, chord: [53, 57, 60, 64], lead: [72, null, null, 74, 72, null, 69, null] },
      { root: 36, fifth: 43, chord: [60, 64, 67, 74], lead: [null, null, 67, null, 69, null, 72, null] },
      { root: 33, fifth: 40, chord: [57, 62, 64, 67], lead: [69, null, null, null, null, null, null, null] },
    ],
  },
  {
    id: 'iron-horizon',
    title: 'Iron Horizon',
    bpm: 92,
    filterHz: 1080,
    arpWave: 'square',
    leadWave: 'triangle',
    bassStyle: 'steady',
    arpStyle: 'skip',
    bars: [
      { root: 40, fifth: 47, chord: [64, 67, 71, 74], lead: [76, null, 74, null, 71, null, null, null] },
      { root: 36, fifth: 43, chord: [60, 64, 67, 71], lead: [null, null, 72, null, 71, null, 67, null] },
      { root: 33, fifth: 40, chord: [57, 60, 64, 67], lead: [69, null, null, 71, 69, null, null, null] },
      { root: 35, fifth: 42, chord: [59, 64, 66, 69], lead: [66, null, 69, null, 71, null, null, null] },
      { root: 40, fifth: 47, chord: [64, 67, 71, 74], lead: [null, 79, null, 78, 76, null, 74, null] },
      { root: 36, fifth: 43, chord: [60, 64, 67, 71], lead: [72, null, null, null, 71, null, 69, null] },
      { root: 38, fifth: 45, chord: [62, 66, 69, 74], lead: [null, null, 74, null, 76, null, 74, null] },
      { root: 35, fifth: 42, chord: [59, 63, 66, 71], lead: [71, null, null, null, null, null, null, null] },
    ],
  },
  {
    id: 'winter-radar',
    title: 'Winter Radar',
    bpm: 80,
    filterHz: 980,
    arpWave: 'triangle',
    leadWave: 'sine',
    bassStyle: 'sync',
    arpStyle: 'wave',
    bars: [
      { root: 33, fifth: 40, chord: [57, 60, 64, 71], lead: [null, null, 72, null, null, 76, null, null] },
      { root: 38, fifth: 45, chord: [62, 66, 69, 72], lead: [74, null, null, null, 72, null, null, null] },
      { root: 41, fifth: 48, chord: [53, 57, 60, 64], lead: [null, null, 69, null, 72, null, 71, null] },
      { root: 40, fifth: 47, chord: [52, 57, 59, 64], lead: [69, null, null, null, null, null, null, null] },
      { root: 33, fifth: 40, chord: [57, 60, 64, 71], lead: [null, 76, null, 74, 72, null, null, null] },
      { root: 38, fifth: 45, chord: [62, 66, 69, 76], lead: [74, null, null, 72, 69, null, null, null] },
      { root: 36, fifth: 43, chord: [60, 64, 67, 71], lead: [null, null, 71, null, 69, null, 67, null] },
      { root: 40, fifth: 47, chord: [52, 56, 59, 64], lead: [64, null, null, null, null, null, null, null] },
    ],
  },
  {
    id: 'red-meridian',
    title: 'Red Meridian',
    bpm: 96,
    filterHz: 1180,
    arpWave: 'square',
    leadWave: 'triangle',
    bassStyle: 'pulse',
    arpStyle: 'rise',
    bars: [
      { root: 36, fifth: 43, chord: [60, 63, 67, 70], lead: [72, null, 75, null, 74, null, null, null] },
      { root: 32, fifth: 39, chord: [56, 60, 63, 67], lead: [72, null, null, null, 70, null, 68, null] },
      { root: 29, fifth: 36, chord: [53, 56, 60, 63], lead: [null, null, 67, null, 68, null, 72, null] },
      { root: 31, fifth: 38, chord: [55, 60, 62, 65], lead: [70, null, null, null, 67, null, null, null] },
      { root: 36, fifth: 43, chord: [60, 63, 67, 74], lead: [null, null, 75, null, 79, null, 77, null] },
      { root: 32, fifth: 39, chord: [56, 60, 63, 67], lead: [75, null, null, null, 74, null, 72, null] },
      { root: 34, fifth: 41, chord: [58, 62, 65, 70], lead: [null, null, 70, null, 72, null, 74, null] },
      { root: 31, fifth: 38, chord: [55, 59, 62, 67], lead: [72, null, null, null, null, null, null, null] },
    ],
  },
  {
    id: 'echoes-sevastopol',
    title: 'Echoes of Sevastopol',
    bpm: 84,
    filterHz: 1040,
    arpWave: 'triangle',
    leadWave: 'triangle',
    bassStyle: 'steady',
    arpStyle: 'wave',
    bars: [
      { root: 31, fifth: 38, chord: [55, 58, 62, 69], lead: [null, 70, null, 74, 72, null, 70, null] },
      { root: 39, fifth: 46, chord: [51, 55, 58, 62], lead: [67, null, null, null, 65, null, null, null] },
      { root: 36, fifth: 43, chord: [60, 63, 67, 70], lead: [null, 67, null, 70, 72, null, 70, null] },
      { root: 38, fifth: 45, chord: [62, 66, 69, 72], lead: [69, null, null, null, null, null, null, null] },
      { root: 31, fifth: 38, chord: [55, 58, 62, 69], lead: [null, null, 74, null, 75, null, 74, null] },
      { root: 39, fifth: 46, chord: [51, 55, 58, 62], lead: [72, null, 70, null, 67, null, null, null] },
      { root: 34, fifth: 41, chord: [58, 62, 65, 69], lead: [null, null, 69, null, 70, null, 67, null] },
      { root: 38, fifth: 45, chord: [62, 66, 69, 72], lead: [66, null, null, null, 67, null, null, null] },
    ],
  },
  {
    id: 'subzero-patrol',
    title: 'Subzero Patrol',
    bpm: 88,
    filterHz: 940,
    arpWave: 'square',
    leadWave: 'sine',
    bassStyle: 'sync',
    arpStyle: 'skip',
    bars: [
      { root: 30, fifth: 37, chord: [54, 57, 61, 64], lead: [null, null, 69, null, null, 71, null, null] },
      { root: 38, fifth: 45, chord: [62, 66, 69, 73], lead: [73, null, null, null, 71, null, null, null] },
      { root: 35, fifth: 42, chord: [59, 62, 66, 69], lead: [null, null, 66, null, 69, null, 71, null] },
      { root: 37, fifth: 44, chord: [61, 66, 68, 71], lead: [69, null, null, null, 68, null, null, null] },
      { root: 30, fifth: 37, chord: [54, 57, 61, 66], lead: [null, 73, null, 71, 69, null, null, null] },
      { root: 38, fifth: 45, chord: [62, 66, 69, 73], lead: [74, null, null, 73, 71, null, null, null] },
      { root: 33, fifth: 40, chord: [57, 61, 64, 69], lead: [null, null, 69, null, 68, null, 66, null] },
      { root: 37, fifth: 44, chord: [61, 65, 68, 73], lead: [66, null, null, null, null, null, null, null] },
    ],
  },
  {
    id: 'signal-tower',
    title: 'Signal Tower',
    bpm: 94,
    filterHz: 1150,
    arpWave: 'square',
    leadWave: 'triangle',
    bassStyle: 'pulse',
    arpStyle: 'wave',
    bars: [
      { root: 35, fifth: 42, chord: [59, 62, 66, 69], lead: [74, null, null, 71, 74, null, 73, null] },
      { root: 31, fifth: 38, chord: [55, 59, 62, 66], lead: [71, null, null, null, 69, null, null, null] },
      { root: 40, fifth: 47, chord: [64, 67, 71, 74], lead: [null, null, 76, null, 74, null, 71, null] },
      { root: 30, fifth: 37, chord: [54, 59, 61, 66], lead: [69, null, null, null, 66, null, null, null] },
      { root: 35, fifth: 42, chord: [59, 62, 66, 73], lead: [null, null, 74, null, 78, null, 76, null] },
      { root: 31, fifth: 38, chord: [55, 59, 62, 66], lead: [74, null, null, null, 71, null, 69, null] },
      { root: 33, fifth: 40, chord: [57, 61, 64, 69], lead: [null, null, 69, null, 71, null, 73, null] },
      { root: 30, fifth: 37, chord: [54, 58, 61, 66], lead: [71, null, null, null, null, null, null, null] },
    ],
  },
  {
    id: 'velvet-bunker',
    title: 'Velvet Bunker',
    bpm: 78,
    filterHz: 920,
    arpWave: 'triangle',
    leadWave: 'sine',
    bassStyle: 'steady',
    arpStyle: 'rise',
    bars: [
      { root: 33, fifth: 40, chord: [57, 60, 64, 67], lead: [null, null, 72, null, null, 71, null, null] },
      { root: 41, fifth: 48, chord: [53, 57, 60, 64], lead: [69, null, null, null, 67, null, null, null] },
      { root: 38, fifth: 45, chord: [62, 65, 69, 72], lead: [null, null, 69, null, 72, null, 74, null] },
      { root: 40, fifth: 47, chord: [52, 57, 59, 64], lead: [71, null, null, null, null, null, null, null] },
      { root: 33, fifth: 40, chord: [57, 60, 64, 71], lead: [null, 76, null, 74, 72, null, null, null] },
      { root: 41, fifth: 48, chord: [53, 57, 60, 64], lead: [69, null, null, 71, 69, null, null, null] },
      { root: 36, fifth: 43, chord: [60, 64, 67, 72], lead: [null, null, 67, null, 69, null, 72, null] },
      { root: 40, fifth: 47, chord: [52, 56, 59, 64], lead: [69, null, null, null, null, null, null, null] },
    ],
  },
  {
    id: 'northern-front',
    title: 'Northern Front',
    bpm: 100,
    filterHz: 1200,
    arpWave: 'square',
    leadWave: 'triangle',
    bassStyle: 'pulse',
    arpStyle: 'skip',
    bars: [
      { root: 40, fifth: 47, chord: [64, 67, 71, 76], lead: [76, null, 72, null, 74, null, 71, null] },
      { root: 41, fifth: 48, chord: [53, 57, 60, 64], lead: [69, null, null, null, 72, null, null, null] },
      { root: 38, fifth: 45, chord: [62, 65, 69, 72], lead: [null, null, 74, null, 72, null, 69, null] },
      { root: 40, fifth: 47, chord: [64, 67, 71, 74], lead: [71, null, null, null, 67, null, null, null] },
      { root: 40, fifth: 47, chord: [64, 67, 71, 76], lead: [null, 79, null, 77, 76, null, 74, null] },
      { root: 41, fifth: 48, chord: [53, 57, 60, 64], lead: [72, null, null, null, 69, null, 71, null] },
      { root: 38, fifth: 45, chord: [62, 65, 69, 74], lead: [null, null, 74, null, 76, null, 74, null] },
      { root: 40, fifth: 47, chord: [64, 67, 71, 76], lead: [76, null, null, null, null, null, null, null] },
    ],
  },
  {
    id: 'dawn-citadel',
    title: 'Dawn Over Citadel',
    bpm: 90,
    filterHz: 1140,
    arpWave: 'triangle',
    leadWave: 'triangle',
    bassStyle: 'steady',
    arpStyle: 'wave',
    bars: [
      { root: 41, fifth: 48, chord: [53, 57, 60, 64], lead: [null, null, 72, null, 76, null, 74, null] },
      { root: 43, fifth: 50, chord: [55, 59, 62, 64], lead: [71, null, null, null, 74, null, null, null] },
      { root: 40, fifth: 47, chord: [52, 55, 59, 62], lead: [null, null, 71, null, 72, null, 74, null] },
      { root: 33, fifth: 40, chord: [57, 60, 64, 71], lead: [72, null, null, null, 69, null, null, null] },
      { root: 41, fifth: 48, chord: [53, 57, 60, 64], lead: [null, 76, null, 79, 76, null, 74, null] },
      { root: 43, fifth: 50, chord: [55, 59, 62, 67], lead: [74, null, null, 72, 71, null, null, null] },
      { root: 36, fifth: 43, chord: [60, 64, 67, 72], lead: [null, null, 72, null, 74, null, 76, null] },
      { root: 33, fifth: 40, chord: [57, 60, 64, 71], lead: [72, null, null, null, null, null, null, null] },
    ],
  },
];

export const TRACK_PLAYLIST: CompiledTrack[] = RAW_TRACKS.map(compileTrack);

const LOOKAHEAD_MS = 100;
const SCHEDULE_AHEAD_SEC = 0.25;
const LOOPS_PER_TRACK = 2;

export interface TrackInfo {
  index: number;
  total: number;
  title: string;
}

class TacticalMusicEngine {
  private enabled = true;
  private hasUserGesture = false;
  private isPlaying = false;
  private timerId: number | null = null;
  private nextStepTime = 0;
  private currentStep = 0;
  private trackIndex = 0;
  private loopsPlayedOnTrack = 0;
  private masterGain: GainNode | null = null;
  private lowpassFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private listeners = new Set<(info: TrackInfo) => void>();

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isActive(): boolean {
    return this.isPlaying;
  }

  public getCurrentTrackInfo(): TrackInfo {
    const track = TRACK_PLAYLIST[this.trackIndex];
    return {
      index: this.trackIndex,
      total: TRACK_PLAYLIST.length,
      title: track.title,
    };
  }

  public onTrackChange(listener: (info: TrackInfo) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitTrackChange(): void {
    const info = this.getCurrentTrackInfo();
    for (const cb of this.listeners) {
      cb(info);
    }
  }

  public nextTrack(): void {
    this.trackIndex = (this.trackIndex + 1) % TRACK_PLAYLIST.length;
    this.currentStep = 0;
    this.loopsPlayedOnTrack = 0;

    const ctx = sfx.unlock();
    if (ctx && this.lowpassFilter) {
      this.lowpassFilter.frequency.setTargetAtTime(
        TRACK_PLAYLIST[this.trackIndex].filterHz,
        ctx.currentTime,
        0.15
      );
    }
    if (this.hasUserGesture && this.enabled) {
      this.start();
    }
    this.emitTrackChange();
  }

  public unlockAndStart(): void {
    this.hasUserGesture = true;
    sfx.unlock();
    if (this.enabled) {
      this.start();
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.stop();
    } else if (this.hasUserGesture) {
      sfx.unlock();
      this.start();
    }
  }

  private ensureGraph(ctx: AudioContext): boolean {
    if (!this.masterGain || this.masterGain.context !== ctx) {
      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = 0;

      this.lowpassFilter = ctx.createBiquadFilter();
      this.lowpassFilter.type = 'lowpass';
      this.lowpassFilter.frequency.value = TRACK_PLAYLIST[this.trackIndex].filterHz;
      this.lowpassFilter.Q.value = 0.7;

      this.lowpassFilter.connect(this.masterGain);
      this.masterGain.connect(ctx.destination);
    }

    if (!this.noiseBuffer || this.noiseBuffer.sampleRate !== ctx.sampleRate) {
      const length = Math.floor(ctx.sampleRate * 0.04);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }

    return true;
  }

  public start(): void {
    if (!this.enabled) return;
    const ctx = sfx.unlock();
    if (!ctx) return;

    this.ensureGraph(ctx);
    if (!this.masterGain) return;

    if (this.isPlaying && ctx.state === 'running') {
      if (this.masterGain.gain.value < 0.35) {
        const now = ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(Math.max(0.01, this.masterGain.gain.value), now);
        this.masterGain.gain.linearRampToValueAtTime(0.58, now + 0.35);
      }
      return;
    }

    if (!this.isPlaying) {
      this.isPlaying = true;
      const now = ctx.currentTime;
      this.nextStepTime = now + 0.06;

      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.001, this.masterGain.gain.value), now);
      this.masterGain.gain.linearRampToValueAtTime(0.58, now + 0.45);

      this.timerId = window.setInterval(() => this.scheduler(), LOOKAHEAD_MS);
    }

    if (ctx.state !== 'running') {
      void ctx
        .resume()
        .then(() => {
          if (!this.isPlaying || !this.enabled || !this.masterGain) return;
          const now = ctx.currentTime;
          this.nextStepTime = now + 0.03;
          this.masterGain.gain.cancelScheduledValues(now);
          this.masterGain.gain.setValueAtTime(Math.max(0.01, this.masterGain.gain.value), now);
          this.masterGain.gain.linearRampToValueAtTime(0.58, now + 0.35);
          this.scheduler();
        })
        .catch(() => {});
    } else {
      this.scheduler();
    }
  }

  public stop(): void {
    if (!this.isPlaying) return;
    this.isPlaying = false;

    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }

    const ctx = sfx.getSharedContext();
    if (ctx && this.masterGain) {
      const now = ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.25);
    }
  }

  public handleVisibilityChange(hidden: boolean): void {
    if (!this.enabled || !this.hasUserGesture) return;
    if (hidden) {
      this.stop();
    } else {
      this.start();
    }
  }

  private scheduler(): void {
    if (!this.isPlaying || !this.enabled) return;
    const ctx = sfx.getSharedContext();
    if (!ctx || ctx.state !== 'running') return;

    // Prevent catch-up note bursts after iOS Safari suspension or screen-lock interruption
    if (this.nextStepTime < ctx.currentTime - 0.15) {
      this.nextStepTime = ctx.currentTime + 0.03;
    }

    while (this.nextStepTime < ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      const track = TRACK_PLAYLIST[this.trackIndex];
      const stepSec = 60 / track.bpm / 2;

      this.scheduleStep(ctx, track, this.currentStep, stepSec, this.nextStepTime);
      this.nextStepTime += stepSec;
      this.currentStep += 1;

      if (this.currentStep >= track.bass.length) {
        this.currentStep = 0;
        this.loopsPlayedOnTrack += 1;
        if (this.loopsPlayedOnTrack >= LOOPS_PER_TRACK) {
          this.loopsPlayedOnTrack = 0;
          this.trackIndex = (this.trackIndex + 1) % TRACK_PLAYLIST.length;
          if (this.lowpassFilter) {
            this.lowpassFilter.frequency.setTargetAtTime(
              TRACK_PLAYLIST[this.trackIndex].filterHz,
              this.nextStepTime,
              0.2
            );
          }
          this.emitTrackChange();
        }
      }
    }
  }

  private scheduleStep(
    ctx: AudioContext,
    track: CompiledTrack,
    step: number,
    stepSec: number,
    time: number
  ): void {
    if (!this.lowpassFilter || !this.masterGain) return;

    // 1. Warm Triangle Bass Pulse
    const bassMidi = track.bass[step];
    if (bassMidi !== null) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(bassMidi), time);

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.2, time + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + stepSec * 1.45);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(time);
      osc.stop(time + stepSec * 1.5);
    }

    // 2. Quiet Filtered 8-Bit Tactical Arpeggio
    const arpMidi = track.arp[step];
    if (arpMidi !== null) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = track.arpWave;
      osc.frequency.setValueAtTime(midiToFreq(arpMidi), time);

      const peak = track.arpWave === 'square' ? 0.052 : 0.072;
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(peak, time + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + stepSec * 0.85);

      osc.connect(gain);
      gain.connect(this.lowpassFilter);
      osc.start(time);
      osc.stop(time + stepSec * 0.9);
    }

    // 3. Sparse Contemplative Lead Motif
    const leadMidi = track.lead[step];
    if (leadMidi !== null) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = track.leadWave;
      osc.frequency.setValueAtTime(midiToFreq(leadMidi), time);

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.1, time + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + stepSec * 1.85);

      osc.connect(gain);
      gain.connect(this.lowpassFilter);
      osc.start(time);
      osc.stop(time + stepSec * 1.9);
    }

    // 4. Subtle Stealth Kick & Whisper-Quiet Telemetry Tick
    if (step % 8 === 0) {
      const kick = ctx.createOscillator();
      const kickGain = ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(82, time);
      kick.frequency.exponentialRampToValueAtTime(38, time + 0.11);

      kickGain.gain.setValueAtTime(0.11, time);
      kickGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.12);

      kick.connect(kickGain);
      kickGain.connect(this.masterGain);
      kick.start(time);
      kick.stop(time + 0.13);
    } else if (step % 2 === 1 && this.noiseBuffer) {
      const hat = ctx.createBufferSource();
      hat.buffer = this.noiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 5200;

      const hatGain = ctx.createGain();
      hatGain.gain.setValueAtTime(0.02, time);
      hatGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.028);

      hat.connect(hp);
      hp.connect(hatGain);
      hatGain.connect(this.masterGain);
      hat.start(time);
      hat.stop(time + 0.035);
    }
  }
}

export const music = new TacticalMusicEngine();
