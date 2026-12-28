// audio.js — lightweight WebAudio engine, horn and interface sounds.
// No audio files are required, which keeps the game quick to install and play.

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.muted = false;
  }

  // Must be called from a user gesture on browsers with autoplay restrictions.
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    try {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.42;
      this.master.connect(this.ctx.destination);

      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = "lowpass";
      this.engineFilter.frequency.value = 420;
      this.engineFilter.Q.value = 0.7;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.master);

      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = "sawtooth";
      this.engineOsc.frequency.value = 48;
      this.engineOsc.connect(this.engineFilter);
      this.engineOsc.start();

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = "triangle";
      this.engineOsc2.frequency.value = 96;
      const secondGain = this.ctx.createGain();
      secondGain.gain.value = 0.22;
      this.engineOsc2.connect(secondGain);
      secondGain.connect(this.engineFilter);
      this.engineOsc2.start();
    } catch (err) {
      // Audio is an enhancement; the game remains playable without it.
      console.warn("Audio unavailable", err);
      this.ctx = null;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.03);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  startEngine() {
    this.ensure();
    if (!this.ctx || !this.engineGain) return;
    this.engineGain.gain.setTargetAtTime(0.12, this.ctx.currentTime, 0.08);
  }

  stopEngine() {
    if (!this.ctx || !this.engineGain) return;
    this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
  }

  setEngine(speedRatio, kind = "road", active = true) {
    if (!this.ctx || !this.engineOsc || !this.engineGain) return;
    const now = this.ctx.currentTime;
    const ratio = Math.max(0, Math.min(1.2, speedRatio || 0));
    const isTrain = kind === "train";
    const base = isTrain ? 38 : 46;
    const frequency = base + ratio * (isTrain ? 105 : 145);
    this.engineOsc.frequency.setTargetAtTime(frequency, now, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(frequency * 2.01, now, 0.06);
    this.engineFilter.frequency.setTargetAtTime(260 + ratio * 850, now, 0.08);
    const volume = active ? 0.055 + ratio * 0.105 : 0;
    this.engineGain.gain.setTargetAtTime(volume, now, 0.08);
  }

  horn() {
    this.ensure();
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    // Two slightly detuned notes give truck and bus a friendly Indian horn.
    for (const [frequency, delay, duration] of [[392, 0, 0.34], [494, 0.035, 0.31]]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(frequency, now + delay);
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.16, now + delay + 0.018);
      gain.gain.setValueAtTime(0.16, now + delay + duration - 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now + delay);
      osc.stop(now + delay + duration + 0.02);
    }
  }

  sfx(kind = "city") {
    this.ensure();
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const notes = kind === "win" ? [523, 659, 784, 1047]
      : kind === "collect" ? [660, 880]
      : kind === "fuel" ? [440, 554]
      : [392, 523, 659];
    notes.forEach((frequency, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const start = now + i * 0.095;
      osc.type = "sine";
      osc.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(kind === "win" ? 0.18 : 0.11, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(start);
      osc.stop(start + 0.26);
    });
  }
}
