// Tiny synth; the context is created on the first tap, as browsers require.
let ac, out, noise, last = {};
export const audio = {
  on: true,
  start() {
    if (ac) return ac.resume();
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC(); out = ac.createDynamicsCompressor(); const v = ac.createGain(); v.gain.value = .5; this.meter = ac.createAnalyser(); this.meter.fftSize = 2048; out.connect(v).connect(this.meter).connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * .5, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  },
  peak() { if (!ac) return 0; const d = new Float32Array(2048); this.meter.getFloatTimeDomainData(d); return d.reduce((a, v) => Math.max(a, Math.abs(v)), 0); },
  tone(f, f2, len, vol, type = 'square', at = 0) {
    if (!ac || !this.on) return; const t = ac.currentTime + at, o = ac.createOscillator(), a = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + len); a.gain.setValueAtTime(vol, t); a.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(a).connect(out); o.start(t); o.stop(t + len);
  },
  hiss(len, vol, freq) {
    if (!ac || !this.on) return; const t = ac.currentTime, b = ac.createBufferSource(), f = ac.createBiquadFilter(), a = ac.createGain();
    b.buffer = noise; f.type = 'lowpass'; f.frequency.value = freq; a.gain.setValueAtTime(vol, t); a.gain.exponentialRampToValueAtTime(.001, t + len); b.connect(f).connect(a).connect(out); b.start(t); b.stop(t + len);
  },
  // Adaptive score: 16th-note sequencer whose layers follow the fight (0 calm, 1 waves, 2 boss or Overdrive).
  music(level) {
    if (!ac) return; const step = 60 / 128 / 4;
    if (!this.on || level < 0) { this.next = 0; return; }
    if (!this.next || this.next < ac.currentTime - .2) { this.next = ac.currentTime + .05; this.i ??= 0; }
    while (this.next < ac.currentTime + .12) {
      const i = this.i++, at = this.next - ac.currentTime, b = i % 16, root = [55, 55, 43.65, 49][(i >> 5) % 4], scale = [1, 1.189, 1.498, 1.782, 2, 2.378];
      if (level > 0 && b % 4 === 0) this.tone(150, 38, .16, .34, 'sine', at);
      if (b % 8 === 4 && level > 0) this.tone(420, 160, .09, .07, 'triangle', at);
      if ([0, 3, 6, 8, 11, 14].includes(b)) this.tone(root * (b === 11 ? 1.5 : 1), root, .15, .13, 'sawtooth', at);
      if (level > 0 || b % 4 === 0) { const n = root * 4 * scale[(i * 5 + (i >> 4) * 2) % 6]; this.tone(n, n, .1, level > 1 ? .045 : .03, 'square', at); }
      if (level > 1 && b % 2) this.tone(6500, 5000, .025, .025, 'square', at);
      if (level > 1 && b % 8 === 0) { const n = root * 8 * scale[(i >> 3) % 6]; this.tone(n, n * .995, .4, .05, 'triangle', at); }
      this.next += step;
    }
  },
  play(list) {
    if (!ac || !this.on) return;
    for (const f of list) {
      const gap = { shot: .07, die: .05, spark: 9e9, boom: .08 }[f.k] ?? .03; if (ac.currentTime - (last[f.k] ?? -1) < gap) continue; last[f.k] = ac.currentTime;
      if (f.k === 'shot') f.gun === 6 ? this.tone(1500, 500, .07, .03, 'sawtooth') : this.hiss(.06, f.gun === 4 ? .3 : .1, [1800, 2600, 1200, 3200, 500, 2800][f.gun] || 2000);
      if (f.k === 'tick') { const n = 700 + Math.min(900, (this.run = (ac.currentTime - (this.lastTick || 0) < .4 ? this.run || 0 : 0) + 1) * 14); this.lastTick = ac.currentTime; this.tone(n, n * 1.02, .05, .05, 'triangle'); }
      if (f.k === 'die') this.tone(300 + Math.random() * 120, 90, .1, .07);
      if (f.k === 'boom') this.hiss(.45, .5, 500);
      if (f.k === 'loss') this.tone(200, 60, .2, .16, 'sawtooth');
      if (f.k === 'gate') f.good ? [523, 659, 784].forEach((n, i) => this.tone(n, n, .12, .1, 'triangle', i * .06)) : this.tone(240, 80, .35, .2, 'sawtooth');
      if (f.k === 'gun' || f.k === 'boost') [659, 880, 1175].forEach((n, i) => this.tone(n, n, .14, .1, 'square', i * .07));
      if (f.k === 'use') this.tone(300, 1200, .25, .12);
      if (f.k === 'boss') [110, 104, 98].forEach((n, i) => this.tone(n, n * .9, .4, .22, 'sawtooth', i * .35));
      if (f.k === 'arc') this.tone(2400, 300, .07, .05, 'sawtooth');
      if (f.k === 'od') { this.tone(110, 880, .5, .2, 'sawtooth'); this.hiss(.6, .4, 1500); }
      if (f.k === 'perk' || f.k === 'revive') [440, 554, 659, 880, 1109].forEach((n, i) => this.tone(n, n, .2, .1, 'triangle', i * .05));
      if (f.k === 'bossdie') { this.hiss(1.4, .9, 400); this.tone(200, 30, 1.2, .4, 'sawtooth'); }
      if (f.k === 'win') [523, 659, 784, 1047, 1319].forEach((n, i) => this.tone(n, n, .28, .14, 'triangle', i * .11));
      if (f.k === 'over') [330, 262, 196].forEach((n, i) => this.tone(n, n * .8, .3, .15, 'triangle', i * .18));
    }
  },
};
