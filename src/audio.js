// Tiny synth; the context is created on the first tap, as browsers require.
let ac, out, sfxBus, musicBus, noise, last = {}, hush;
const silence = () => { // half a second of nothing, as a WAV
  const n = 4000, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (o, t) => [...t].forEach((c, i) => { b[o + i] = c.charCodeAt(0); }); w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44); return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
};
export const audio = {
  on: true, vol: { music: .7, sfx: 1 },
  get state() { return ac ? ac.state : 'none'; },
  // Call from any tap or key press. iPhones start audio only then, and put it to sleep again after calls and app switches.
  wake() {
    if (!this.on) return;
    // The ringer switch silences web audio unless the page says it is playing media. Older iPhones need a real, silent, player.
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; else if (navigator.maxTouchPoints > 1 && /iP|Mac/.test(navigator.platform)) { hush ??= Object.assign(new Audio(silence()), { loop: true, playsInline: true }); hush.play().catch(() => {}); } } catch { /* sound still works with the ringer on */ }
    if (!ac) this.build(); if (!ac || ac.state === 'running') return;
    const mine = ac; Promise.resolve(mine.resume()).catch(() => {});
    setTimeout(() => { if (ac === mine && mine.state !== 'running' && !document.hidden) { ac = null; mine.close?.().catch(() => {}); } }, 700); // stuck: the next tap starts afresh
  },
  sleep() { hush?.pause(); if (ac?.state === 'running') ac.suspend().catch(() => {}); },
  build() {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC(); last = {}; this.next = 0; const squeeze = ac.createDynamicsCompressor(), master = ac.createGain(); squeeze.threshold.value = -14; squeeze.knee.value = 8; squeeze.ratio.value = 12; squeeze.attack.value = .003; squeeze.release.value = .14; master.gain.value = .66; this.meter = ac.createAnalyser(); this.meter.fftSize = 2048; this.meter.smoothingTimeConstant = 0;
    sfxBus = ac.createGain(); musicBus = ac.createGain(); out = sfxBus; // buses -> shape for small speakers -> limiter -> soft ceiling, in that order, so nothing after the limiter can clip
    const lift = ac.createBiquadFilter(), cut = ac.createBiquadFilter(), ceiling = ac.createWaveShaper(); lift.type = 'highshelf'; lift.frequency.value = 700; lift.gain.value = 6; cut.type = 'highpass'; cut.frequency.value = 75; ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i / 1024 - 1) * 1.6) * .95);
    sfxBus.connect(cut); musicBus.connect(cut); cut.connect(lift).connect(squeeze).connect(master).connect(ceiling).connect(this.meter).connect(ac.destination); this.level();
    noise = ac.createBuffer(1, Math.floor(ac.sampleRate * .5), ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  },
  level() { if (!ac) return; const t = ac.currentTime; sfxBus.gain.setTargetAtTime(this.on ? this.vol.sfx ** 1.6 * 3 : 0, t, .02); musicBus.gain.setTargetAtTime(this.on ? this.vol.music ** 1.6 * 4.2 : 0, t, .02); },
  // How loud it is where a phone speaker can actually play it, in decibels.
  heard() { if (!ac) return -200; const d = new Float32Array(1024); this.meter.getFloatFrequencyData(d); const hz = ac.sampleRate / 2048; let e = 0; for (let i = Math.ceil(400 / hz); i < 6000 / hz; i++) e += 10 ** (d[i] / 10); return 10 * Math.log10(e + 1e-20); },
  peak() { if (!ac) return 0; const d = new Float32Array(2048); this.meter.getFloatTimeDomainData(d); return d.reduce((a, v) => Math.max(a, Math.abs(v)), 0); },
  tone(f, f2, len, vol, type = 'square', at = 0) {
    if (!ac || !this.on || ac.state !== 'running') return; const t = ac.currentTime + at, o = ac.createOscillator(), a = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + len); a.gain.setValueAtTime(vol, t); a.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(a).connect(out); o.start(t); o.stop(t + len);
  },
  // A short noise burst through a resonant band: gives each gun and surface its own voice.
  crack(len, vol, freq, q = 1.2, type = 'bandpass') {
    if (!ac || !this.on || ac.state !== 'running') return; const t = ac.currentTime, b = ac.createBufferSource(), f = ac.createBiquadFilter(), a = ac.createGain(); b.buffer = noise; b.playbackRate.value = .85 + Math.random() * .3; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(freq * .35, t + len); a.gain.setValueAtTime(vol, t); a.gain.exponentialRampToValueAtTime(.001, t + len); b.connect(f).connect(a).connect(out); b.start(t, Math.random() * .2); b.stop(t + len);
  },
  hiss(len, vol, freq) {
    if (!ac || !this.on || ac.state !== 'running') return; const t = ac.currentTime, b = ac.createBufferSource(), f = ac.createBiquadFilter(), a = ac.createGain();
    b.buffer = noise; f.type = 'lowpass'; f.frequency.value = freq; a.gain.setValueAtTime(vol, t); a.gain.exponentialRampToValueAtTime(.001, t + len); b.connect(f).connect(a).connect(out); b.start(t); b.stop(t + len);
  },
  // Adaptive score: 16th-note sequencer whose layers follow the fight (0 calm, 1 waves, 2 boss or Overdrive).
  music(level) {
    if (!ac || ac.state !== 'running') return; const step = 60 / 128 / 4;
    if (!this.on || !this.vol.music || level < 0) { this.next = 0; return; }
    out = musicBus;
    if (!this.next || this.next < ac.currentTime - .2) { this.next = ac.currentTime + .05; this.i ??= 0; }
    while (this.next < ac.currentTime + .12) {
      const i = this.i++, at = this.next - ac.currentTime, b = i % 16, root = [55, 55, 43.65, 49][(i >> 5) % 4], scale = [1, 1.189, 1.498, 1.782, 2, 2.378];
      if (level > 0 && b % 4 === 0) this.tone(150, 38, .16, .34, 'sine', at);
      if (b % 8 === 4 && level > 0) this.tone(420, 160, .09, .07, 'triangle', at);
      if ([0, 3, 6, 8, 11, 14].includes(b)) this.tone(root * (b === 11 ? 1.5 : 1), root, .15, .13, 'sawtooth', at), this.tone(root * 4, root * 4, .1, .05, 'sawtooth', at);
      if (level > 0 || b % 4 === 0) { const n = root * 4 * scale[(i * 5 + (i >> 4) * 2) % 6]; this.tone(n, n, .13, level > 1 ? .06 : .045, 'square', at); this.tone(n * 2, n * 2, .09, .025, 'triangle', at); }
      if (b === 0) for (const k of [1, 1.189, 1.498]) this.tone(root * 8 * k, root * 8 * k, step * 14, .035, 'triangle', at);
      if (level > 0 && b % 4 === 2) this.tone(7000, 4000, .03, .03, 'square', at);
      if (level > 1 && b % 2) this.tone(6500, 5000, .025, .025, 'square', at);
      if (level > 1 && b % 8 === 0) { const n = root * 8 * scale[(i >> 3) % 6]; this.tone(n, n * .995, .4, .05, 'triangle', at); }
      this.next += step;
    }
    out = sfxBus;
  },
  play(list) {
    if (!ac || !this.on || ac.state !== 'running') return;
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
