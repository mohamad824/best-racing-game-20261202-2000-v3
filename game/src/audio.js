// audio.js — tiny WebAudio sound: engine hum tied to speed, countdown
// beeps, item jingles and boost whooshes. Starts on the first user gesture.
export class GameAudio {
  constructor() {
    this.ctx = null;
    this.engineOsc = null;
    this.engineGain = null;
  }

  ensure() {
    if (this.ctx) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      this.engineOsc.connect(filter).connect(this.engineGain).connect(this.ctx.destination);
      this.engineOsc.start();
    } catch {
      this.ctx = null;
    }
  }

  setEngine(speed, boosting) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(55 + speed * 3.4 + (boosting ? 40 : 0), t, 0.08);
    this.engineGain.gain.setTargetAtTime(Math.min(0.06, 0.012 + speed * 0.0011), t, 0.1);
  }

  stopEngine() {
    if (!this.ctx) return;
    this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
  }

  beep(freq, dur = 0.16, gain = 0.12) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + dur);
  }

  countBeep(final) {
    this.beep(final ? 880 : 440, final ? 0.4 : 0.18, 0.14);
  }

  itemJingle() {
    this.beep(660, 0.09, 0.08);
    setTimeout(() => this.beep(990, 0.12, 0.08), 80);
  }

  boostWhoosh() {
    this.beep(220, 0.3, 0.05);
    setTimeout(() => this.beep(440, 0.25, 0.05), 60);
  }

  thud() {
    this.beep(90, 0.2, 0.16);
  }
}
