/** Procedural Web Audio synthesizer for realistic football match sounds (no external MP3s required). */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  kick(power = .6, type = 'shot') {
    this.unlock();
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const p = Math.max(.15, Math.min(1, power));

    // Low-end leather thud
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const baseFreq = type === 'header' || type === 'diving_header' ? 95 : 135 + p * 45;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + .14);

    gain.gain.setValueAtTime(.38 * p + .12, now);
    gain.gain.exponentialRampToValueAtTime(.001, now + .16);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + .17);

    // Crisp boot-to-ball snap transient
    this.noiseBurst(.045, 900 + p * 1200, .18 * p + .05);
  }

  postHit(speed = 15) {
    this.unlock();
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.min(.55, Math.max(.12, speed / 35));
    for (const freq of [310, 625, 1180]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * .96, now + .45);
      gain.gain.setValueAtTime(vol * (310 / freq), now);
      gain.gain.exponentialRampToValueAtTime(.001, now + .48);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + .5);
    }
  }

  netRipple(speed = 12) {
    const vol = Math.min(.35, Math.max(.08, speed / 45));
    this.noiseBurst(.26, 2200, vol);
  }

  keeperSave(caught = false) {
    this.unlock();
    if (!this.ctx || this.muted) return;
    this.noiseBurst(caught ? .07 : .11, caught ? 750 : 1450, caught ? .22 : .32);
  }

  slideTackle() {
    this.noiseBurst(.34, 1600, .18);
  }

  whistle(long = false) {
    this.unlock();
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = long ? .68 : .32;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(2850, now);
    lfo.frequency.setValueAtTime(34, now);
    lfoGain.gain.setValueAtTime(65, now);

    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    gain.gain.setValueAtTime(.001, now);
    gain.gain.linearRampToValueAtTime(.16, now + .03);
    gain.gain.setValueAtTime(.16, now + dur - .06);
    gain.gain.exponentialRampToValueAtTime(.001, now + dur);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + .02);
    lfo.stop(now + dur + .02);
  }

  noiseBurst(duration, filterFreq, volume) {
    this.unlock();
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const sampleRate = this.ctx.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * .45));
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.setValueAtTime(1.4, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(.001, now + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    source.start(now);
  }
}