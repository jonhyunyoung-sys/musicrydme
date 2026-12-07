import { InstrumentId, pitchToFreq } from '../data/schoolRoadScore';

/**
 * Web Audio API 기반 6악기 합주 신시사이저
 * - 외부 MP3 없이 모든 태블릿/크롬북에서 즉시 저지연 연주
 * - 마스터 컴프레서로 6개 악기 동시 합주 시 클리핑 방지
 */
class EnsembleSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
      compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
      compressor.attack.setValueAtTime(0.005, this.ctx.currentTime);
      compressor.release.setValueAtTime(0.15, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.85, this.ctx.currentTime);
      this.masterGain.connect(compressor);
      compressor.connect(this.ctx.destination);

      this.createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer() {
    if (!this.ctx) return;
    const length = Math.floor(this.ctx.sampleRate * 0.25);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  public getCurrentTime(): number {
    return this.ensureContext().currentTime;
  }

  public playClick(isAccent: boolean, when?: number, volume = 0.28) {
    const ctx = this.ensureContext();
    if (!this.masterGain) return;
    const t = when ?? ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isAccent ? 1120 : 780, t);
    osc.frequency.exponentialRampToValueAtTime(isAccent ? 660 : 500, t + 0.045);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.055);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  public playNote(
    instrument: InstrumentId,
    pitches: string[],
    durationSec: number,
    volume = 0.5,
    when?: number
  ) {
    const ctx = this.ensureContext();
    if (!this.masterGain) return;
    const t = Math.max(ctx.currentTime, when ?? ctx.currentTime);
    const dur = Math.max(0.08, durationSec);

    if (instrument === 'snare_drum') {
      this.triggerSnare(ctx, t, volume);
      return;
    }
    if (instrument === 'bass_drum') {
      this.triggerBassDrum(ctx, t, volume);
      return;
    }

    const perVoiceVol = volume / Math.sqrt(Math.max(1, pitches.length));
    for (const p of pitches) {
      const baseFreq = pitchToFreq(p);
      if (instrument === 'recorder_high') {
        this.triggerRecorder(ctx, baseFreq * 2, t, dur, perVoiceVol * 0.42, true);
      } else if (instrument === 'recorder_low') {
        this.triggerRecorder(ctx, baseFreq * 2, t, dur, perVoiceVol * 0.34, false);
      } else if (instrument === 'accordion') {
        this.triggerAccordion(ctx, baseFreq, t, dur, perVoiceVol * 0.36);
      } else if (instrument === 'xylophone') {
        this.triggerXylophone(ctx, baseFreq * 2, t, dur, perVoiceVol * 0.48);
      }
    }
  }

  private triggerRecorder(
    ctx: AudioContext,
    freq: number,
    t: number,
    dur: number,
    vol: number,
    bright: boolean
  ) {
    if (!this.masterGain) return;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, t);
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq, t);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(bright ? 0.22 : 0.12, t);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(bright ? 3600 : 2200, t);

    const holdEnd = Math.max(t + 0.04, t + dur * 0.88);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.022);
    gain.gain.setValueAtTime(vol * 0.92, holdEnd);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur + 0.05);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + dur + 0.07);
    osc2.stop(t + dur + 0.07);
  }

  private triggerAccordion(
    ctx: AudioContext,
    freq: number,
    t: number,
    dur: number,
    vol: number
  ) {
    if (!this.masterGain) return;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, t);
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 1.003, t); // 살짝 디튠으로 아코디언 리드 울림

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1450, t);
    filter.Q.setValueAtTime(1.1, t);

    const holdEnd = Math.max(t + 0.05, t + dur * 0.9);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.03);
    gain.gain.setValueAtTime(vol * 0.85, holdEnd);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur + 0.06);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + dur + 0.08);
    osc2.stop(t + dur + 0.08);
  }

  private triggerXylophone(
    ctx: AudioContext,
    freq: number,
    t: number,
    dur: number,
    vol: number
  ) {
    if (!this.masterGain) return;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    const gain2 = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, t);
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 3, t); // 목금 배음

    const decay = Math.min(0.45, Math.max(0.22, dur * 0.85));
    gain1.gain.setValueAtTime(0.0001, t);
    gain1.gain.linearRampToValueAtTime(vol, t + 0.004);
    gain1.gain.exponentialRampToValueAtTime(0.0008, t + decay);

    gain2.gain.setValueAtTime(0.0001, t);
    gain2.gain.linearRampToValueAtTime(vol * 0.25, t + 0.002);
    gain2.gain.exponentialRampToValueAtTime(0.0005, t + 0.065);

    osc1.connect(gain1);
    osc2.connect(gain2);
    gain1.connect(this.masterGain);
    gain2.connect(this.masterGain);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + decay + 0.03);
    osc2.stop(t + 0.08);
  }

  private triggerSnare(ctx: AudioContext, t: number, vol: number) {
    if (!this.masterGain || !this.noiseBuffer) return;

    // 스네어 와이어 노이즈
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1350, t);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(vol * 0.55, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);

    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(t);
    noise.stop(t + 0.12);

    // 스네어 통 울림
    const body = ctx.createOscillator();
    const bGain = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(210, t);
    body.frequency.exponentialRampToValueAtTime(125, t + 0.05);
    bGain.gain.setValueAtTime(vol * 0.45, t);
    bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);

    body.connect(bGain);
    bGain.connect(this.masterGain);
    body.start(t);
    body.stop(t + 0.07);
  }

  private triggerBassDrum(ctx: AudioContext, t: number, vol: number) {
    if (!this.masterGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(128, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.16);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol * 0.95, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.28);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  public playFeedbackChime(type: 'perfect' | 'good' | 'miss') {
    if (type !== 'miss') return;
    const ctx = this.ensureContext();
    if (!this.masterGain) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.08);
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.1);
  }
}

export const ensembleSynth = new EnsembleSynth();
