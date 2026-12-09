const MUTE_STORAGE_KEY = "cueball:muted";

class BilliardAudioEngine {
  private context: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private lastClackTime = 0;
  private lastRailTime = 0;

  constructor() {
    if (typeof window !== "undefined") {
      try {
        this.muted = window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
      } catch {
        this.muted = false;
      }
    }
  }

  isMuted() {
    return this.muted;
  }

  setMuted(nextMuted: boolean) {
    this.muted = nextMuted;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(MUTE_STORAGE_KEY, nextMuted ? "1" : "0");
      } catch {
        // Ignore storage write errors in restricted browsing modes.
      }
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  unlock() {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === "suspended") {
      void ctx.resume();
    }
  }

  playCueStrike(powerRatio: number) {
    if (this.muted) {
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }

    const now = ctx.currentTime;
    const strength = Math.min(Math.max(powerRatio, 0.12), 1);

    // Chalked leather tip transient + short wooden shaft resonance.
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(190 + strength * 95, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.065);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.16 * strength, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);

    this.playFilteredBurst(ctx, now, {
      centerFreq: 1650 + strength * 600,
      duration: 0.025,
      gain: 0.09 * strength,
      q: 2.2,
    });
  }

  playBallClack(intensity = 0.65) {
    if (this.muted) {
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }

    const now = ctx.currentTime;
    if (now - this.lastClackTime < 0.024) {
      return;
    }
    this.lastClackTime = now;

    const strength = Math.min(Math.max(intensity, 0.08), 1);

    // Phenolic resin click: paired high partials with crisp micro-decay.
    const primary = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const gain = ctx.createGain();

    primary.type = "sine";
    harmonic.type = "triangle";
    primary.frequency.setValueAtTime(2250 + strength * 520, now);
    primary.frequency.exponentialRampToValueAtTime(1180, now + 0.028);

    harmonic.frequency.setValueAtTime(4100 + strength * 700, now);
    harmonic.frequency.exponentialRampToValueAtTime(2100, now + 0.018);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.13 * strength, now + 0.0015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

    primary.connect(gain);
    harmonic.connect(gain);
    gain.connect(ctx.destination);

    primary.start(now);
    harmonic.start(now);
    primary.stop(now + 0.035);
    harmonic.stop(now + 0.024);
  }

  playRailBounce(intensity = 0.55) {
    if (this.muted) {
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }

    const now = ctx.currentTime;
    if (now - this.lastRailTime < 0.035) {
      return;
    }
    this.lastRailTime = now;

    const strength = Math.min(Math.max(intensity, 0.1), 1);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(145 + strength * 35, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.075);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.12 * strength, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playPocketDrop(isScratch = false) {
    if (this.muted) {
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = isScratch ? "sawtooth" : "triangle";
    osc.frequency.setValueAtTime(isScratch ? 210 : 320, now);
    osc.frequency.exponentialRampToValueAtTime(
      isScratch ? 96 : 138,
      now + 0.14,
    );

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(isScratch ? 0.075 : 0.11, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playWinChime() {
    if (this.muted) {
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }

    const notes = [523.25, 659.25, 783.99];
    const start = ctx.currentTime;

    for (let index = 0; index < notes.length; index += 1) {
      const noteTime = start + index * 0.08;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(notes[index], noteTime);
      gain.gain.setValueAtTime(0.0001, noteTime);
      gain.gain.linearRampToValueAtTime(0.08, noteTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, noteTime + 0.28);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(noteTime);
      osc.stop(noteTime + 0.3);
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") {
      return null;
    }

    if (!this.context) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;

      if (!AudioCtor) {
        return null;
      }

      this.context = new AudioCtor();
    }

    if (this.context.state === "suspended") {
      void this.context.resume();
    }

    return this.context;
  }

  private playFilteredBurst(
    ctx: AudioContext,
    startTime: number,
    options: { centerFreq: number; duration: number; gain: number; q: number },
  ) {
    if (!this.noiseBuffer) {
      const length = Math.floor(ctx.sampleRate * 0.06);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }

    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(options.centerFreq, startTime);
    filter.Q.setValueAtTime(options.q, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(options.gain, startTime);
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      startTime + options.duration,
    );

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(startTime);
    source.stop(startTime + options.duration + 0.005);
  }
}

export const billiardAudio = new BilliardAudioEngine();
