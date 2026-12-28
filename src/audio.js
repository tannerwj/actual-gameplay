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
  // A short noise burst through a resonant band: gives each gun and surface its own voice.
  crack(len, vol, freq, q = 1.2, type = 'bandpass') {
    if (!ac || !this.on) return; const t = ac.currentTime, b = ac.createBufferSource(), f = ac.createBiquadFilter(), a = ac.createGain(); b.buffer = noise; b.playbackRate.value = .85 + Math.random() * .3; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(freq * .35, t + len); a.gain.setValueAtTime(vol, t); a.gain.exponentialRampToValueAtTime(.001, t + len); b.connect(f).connect(a).connect(out); b.start(t, Math.random() * .2); b.stop(t + len);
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
      const gap = { shot: .07, die: .05, spark: .045, tick: .03, proc: 9e9, boom: .08 }[f.k] ?? .03; if (ac.currentTime - (last[f.k] ?? -1) < gap) continue; last[f.k] = ac.currentTime;
      if (f.k === 'shot') { // crack on top, thump underneath
        const [c, len, v, thump] = [[2100, .07, .26, 170], [2700, .05, .2, 200], [1100, .16, .5, 95], [3000, .08, .26, 150], [500, .22, .5, 70], [2300, .045, .2, 160], [0, 0, 0, 0]][f.gun]; if (f.gun === 6) { this.tone(1900, 420, .09, .05, 'sawtooth'); this.tone(950, 300, .07, .04, 'square'); } else { this.crack(len, v, c); this.tone(thump * (.95 + Math.random() * .1), thump * .35, len * 1.1, v * .55, 'sine'); }
      }
      if (f.k === 'spark') { if (f.on === 'crate') this.crack(.05, .22, 700, 3); else if (f.on === 'barrel' || f.on === 'boss' || f.on === 'shield') { const n = 1500 + Math.random() * 500; this.tone(n, n * .8, .06, .035, 'triangle'); } else this.crack(.045, .16, 420, 1.5); if (f.c) this.tone(1800, 2600, .08, .06, 'square'); }
      if (f.k === 'tick') { const n = 700 + Math.min(900, (this.run = (ac.currentTime - (this.lastTick || 0) < .4 ? this.run || 0 : 0) + 1) * 14); this.lastTick = ac.currentTime; this.tone(n, n * 1.02, .06, .075, 'triangle'); this.tone(n * 2, n * 2, .03, .02, 'sine'); if (f.max) [1047, 1319, 1568].forEach((m, i) => this.tone(m, m, .2, .09, 'triangle', i * .05)); }
      if (f.k === 'die') { const n = f.kind === 'brute' ? 130 : 330 + Math.random() * 110; this.tone(n, n * .28, f.kind === 'brute' ? .3 : .12, f.kind === 'brute' ? .3 : .11, 'triangle'); this.crack(f.kind === 'brute' ? .25 : .08, f.kind === 'brute' ? .4 : .2, 600, .8); }
      if (f.k === 'boom') this.hiss(.45, .5, 500);
      if (f.k === 'loss') this.tone(200, 60, .2, .16, 'sawtooth');
      if (f.k === 'gate') { this.crack(.3, .4, 3200, .7, 'highpass'); this.tone(90, 40, .22, .35, 'sine'); if (f.good && f.d > 0) for (let i = 0; i < Math.min(14, f.d); i++) this.tone(600 + i * 55, 600 + i * 55, .045, .045, 'triangle', .1 + i * .032); }
      if (f.k === 'gate') f.good ? [523, 659, 784].forEach((n, i) => this.tone(n, n, .12, .1, 'triangle', i * .06)) : this.tone(240, 80, .35, .2, 'sawtooth');
      if (f.k === 'gun') { this.crack(.3, .5, 500, .8); this.tone(180, 60, .1, .2, 'square', .5); this.crack(.05, .3, 2500, 4); }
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
