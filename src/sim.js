// Pure game simulation: no DOM, seeded RNG, plain-JSON state. Runs in the browser and in Node (see scripts/playtest.js).
export const Sim = (() => {
  const DT = 1 / 60, ROAD = 5, SPAWN = 75, SCROLL = 9;

  // Every gun is at least a third stronger than the one before, so a weapon crate is always worth having.
  // dps = one soldier's damage per second. every = seconds between one soldier's shots; at most `streams` soldiers
  // fire real bullets, which share the whole squad's damage. gate = what one hit adds to a gate.
  const GUNS = [
    { name: 'Pistol',    dps: 2.6, every: .36, streams: 8,  range: 44, spread: .3 },
    { name: 'SMG',       dps: 4, every: .17, streams: 8,  range: 42, spread: 1.3 },
    { name: 'Shotgun',   dps: 6, every: .5,  streams: 14, range: 34, spread: 4.5, volley: 1 },
    { name: 'Rifle',     dps: 8.5, every: .2,  streams: 7,  range: 60, spread: .2, pierce: 1 },
    { name: 'Launcher',  dps: 11.2,every: .6,  streams: 5,  range: 52, spread: .4, splash: 2.4, gate: 5 },
    { name: 'Minigun',   dps: 15,  every: .13, streams: 8,  range: 50, spread: 1.1 },
    { name: 'Laser',     dps: 20,  every: .15, streams: 6,  range: 65, spread: 0, pierce: 99 },
  ];
  const SPEED = 62, BULLET = .12, MAXN = 9999;

  // hp and bite are multiples of a grunt's
  const FOES = {
    grunt:  { hp: 1,   bite: 1, v: 8,  r: .62, from: 1, w: 10 },
    runner: { hp: .6,  bite: 1, v: 14, r: .6, from: 2, w: 4 },
    brute:  { hp: 9,   bite: 6, v: 6,  r: 1.3, from: 2, w: .8 },
    shield: { hp: 3,   bite: 2, v: 7,  r: .8, from: 3, w: 2.5 },
    bomber: { hp: 1.6, bite: 5, v: 9,  r: .8, from: 4, w: 1.4 },
    lobber: { hp: 3,   bite: 2, v: 8,  r: .7, from: 5, w: 1 },
  };
  const BOSSES = ['The Pop-Up', 'The Unskippable', 'The Cookie Wall', 'The Fake X'];

  // Run-only upgrades, offered three at a time. w = how often each turns up.
  const PERKS = [
    { id: 'dmg',     name: 'Hollow points',  rarity: 'common', w: 6, max: 6, text: () => '+15% damage' },
    { id: 'rate',    name: 'Hair trigger',   rarity: 'common', w: 6, max: 6, text: () => '+12% fire rate' },
    { id: 'crit',    name: 'Sharpshooters',  rarity: 'common', w: 5, max: 5, text: l => `${l * 8}% of shots hit for triple` },
    { id: 'frost',   name: 'Frostbite',      rarity: 'common', w: 4, max: 3, text: l => `Shots slow bad guys by ${l * 15}%` },
    { id: 'greed',   name: 'Fine print',     rarity: 'common', w: 4, max: 4, text: l => `Blue gates pay ${l * 20}% more` },
    { id: 'pierce',  name: 'Tungsten core',  rarity: 'rare',   w: 3, max: 3, text: l => `Shots punch through ${l} more` },
    { id: 'wide',    name: 'Side guns',      rarity: 'rare',   w: 3, max: 4, text: l => `${l * 2} extra angled shots a volley` },
    { id: 'recruit', name: 'Word of mouth',  rarity: 'rare',   w: 3, max: 4, text: l => `+1 soldier every ${Math.ceil(36 / l)} kills` },
    { id: 'blocker', name: 'Ad blocker',     rarity: 'rare',   w: 3, max: 3, text: l => `+${l * 30}% damage to bosses` },
    { id: 'boom',    name: 'Chain reaction', rarity: 'epic',   w: 1.6, max: 3, text: l => `Kills explode for ${l * 30}% of their health` },
    { id: 'chain',   name: 'Tesla rounds',   rarity: 'epic',   w: 1.6, max: 3, text: l => `${l * 10}% of hits arc to 3 more` },
    { id: 'drone',   name: 'Wingman drone',  rarity: 'epic',   w: 1.6, max: 4, text: l => `${l} drone${l > 1 ? 's' : ''} hunting on their own` },
    { id: 'last',    name: 'Free trial',     rarity: 'epic',   w: 1, max: 1, text: () => 'Get wiped out once, come back with 10' },
  ];
  const OD_TIME = 6;

  const TECH = [
    { id: 'recruits', name: 'Recruits',    max: 12, cost: 20, text: l => `Start with ${4 + l} soldiers` },
    { id: 'damage',   name: 'Firepower',   max: 20, cost: 30, text: l => `+${l * 10}% damage` },
    { id: 'rate',     name: 'Quick hands', max: 12, cost: 45, text: l => `+${l * 6}% fire rate` },
    { id: 'gates',    name: 'Gate hacker', max: 8,  cost: 50, text: l => `Gates can be shot up ${l * 12}% higher` },
    { id: 'medic',    name: 'Medic',       max: 8,  cost: 55, text: l => `${l * 5}% fewer losses` },
    { id: 'stock',    name: 'Stockpile',   max: 3,  cost: 90, text: l => `Start with ${1 + l} of each boost` },
    { id: 'armory',   name: 'Armory',      max: 4,  cost: 150, text: l => `Start with the ${GUNS[l].name}` },
    { id: 'veteran',  name: 'Veterans',    max: 99, cost: 600, grow: 1.12, after: 'damage', text: l => `+${l * 4}% damage, on top of everything` },
  ];
  // Runs are replayed on the server, so the rules only use maths every browser rounds the same way:
  // no hypot, pow or trig (the one use of trig, below, is rounded).
  const pow = (b, n) => { let v = 1; while (n-- > 0) v *= b; return v; }, dist = (x, y) => Math.sqrt(x * x + y * y);
  const techCost = (t, l) => Math.round(t.cost * pow(t.grow || 1.5, l) / 5) * 5;

  // mulberry32, state kept on the object so a run can be serialised
  function rnd(s) {
    let t = s.seed = (s.seed + 0x6D2B79F5) | 0;
    t = Math.imul(t ^ t >>> 15, 1 | t);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }

  // s.plan tracks the squad a decent player should have (E); every threat is sized against it.
  const cue = (s, at, o) => s.script.push({ at, ...o });
  function addSegment(s, i, frac, press, L) {
    const p = s.plan, R = () => rnd(s.map), pick = a => a[Math.floor(R() * a.length)], E = p.E, t = p.t;
    // Every bullet that lands on a gate is +1, so g is what steady aim adds in the few seconds a gate is in range.
    const gun = GUNS[p.gun], g = Math.round(Math.min(gun.streams, E) / gun.every * 2.2 * (gun.gate || 1)), side = R() < .5 ? -1 : 1, dps = E * gun.dps, r = R();
    const first = i === 0; let best = 0;  // soldiers gained by taking (and shooting) the better gate
    const gate = (lane, op, val, grow = g) => {
      const room = Math.round(grow * s.hack);
      cue(s, t, { type: 'gate', z: first ? 48 : 75, lane, op, val, max: op === 'mul' ? val + .5 : op === 'add' ? val + room : val + 25 });
      best = Math.max(best, op === 'mul' ? E * (val - .7) : op === 'add' ? val + grow * .9 : 0);
    };
    if (i % 3 === 1) {
      const next = Math.max(p.gun, Math.min(GUNS.length - 1, p.gun + 1 + (R() < .3 ? 1 : 0), 1 + Math.ceil(L / 2) + Math.floor(i / 3))), up = next > p.gun;
      cue(s, t, { type: 'crate', lane: side, hp: dps * 1.9, gun: up ? next : -1, boost: up ? -1 : Math.floor(R() * 3) });
      gate(-side, 'add', 1, g * .5);
      p.gun = next;
    } else if (i === 0) {
      gate(side, 'add', 1); gate(-side, 'add', -10, g * .7);
    } else if (r < .3 && p.mul < 2 && E < 500) {
      gate(side, 'mul', 2); gate(-side, 'add', Math.round(E * (.2 + R() * .7)), g * .5); p.mul++;
    } else if (r < .5) {
      gate(side, 'add', -Math.round(g * .5), g * 1.9); gate(-side, 'add', Math.round(g * .3), g * .4);
    } else if (r < .72) {
      gate(side, pick(['dmg', 'rate']), 10); gate(-side, 'add', Math.round(g * .2), g * .7);
    } else {
      gate(side, 'add', Math.round(g * .2)); gate(-side, 'add', -g, g * .8);
    }
    p.E = E + best * .9; p.t += first ? .3 : 3;

    const count = Math.min(54, Math.round(8 + L * 1.6 + i * 2.5));
    const pool = Object.keys(FOES).filter(k => FOES[k].from <= L), sum = pool.reduce((a, k) => a + FOES[k].w, 0);
    const wave = Array.from({ length: count }, () => { let q = R() * sum; return pool.find(k => (q -= FOES[k].w) < 0) || 'grunt'; });
    const budget = p.E * GUNS[p.gun].dps * 7.6 * Math.max(s.mode === 'level' ? .3 : .5, press) * (.8 + .5 * frac);
    const hp = budget / wave.reduce((a, k) => a + FOES[k].hp, 0), bite = Math.max(1, p.E * .02);
    const shape = pick(['wide', 'column', 'split']), col = (R() * 2 - 1) * 2.5;
    wave.forEach((kind, j) => {
      const x = shape === 'wide' ? (R() * 2 - 1) * 4.2 : shape === 'column' ? col + (R() * 2 - 1) * 1.6 : (j % 2 ? -1 : 1) * (2.6 + R() * 1.6);
      cue(s, p.t + j * 3.2 / count, { type: 'foe', kind, x, hp: hp * FOES[kind].hp, bite: bite * FOES[kind].bite });
    });
    if (R() < .5) cue(s, p.t + 1.6, { type: 'barrel', x: shape === 'column' ? col : (R() * 2 - 1) * 3, hp: hp * 1.5, power: hp * 9 });
    if (i % 2 === 1) cue(s, p.t + 3.4, { type: 'pickup', x: (R() * 2 - 1) * 3.8, boost: Math.floor(R() * 3) });
    p.t += 5.6;
  }
  function addBoss(s, kind, press) {
    const p = s.plan, dps = p.E * GUNS[p.gun].dps;
    s.par = Math.round(p.E); s.end = p.t;
    cue(s, p.t, { type: 'boss', kind, gun: p.gun, sturdy: Math.min(5, 2 + (s.mode === 'level' ? s.level : s.sector) * .4), x: 0, hp: dps * 20 * press, minion: dps * .22 * Math.min(1, press), bite: Math.max(1, p.E * .02) });
    s.script.sort((a, b) => a.at - b.at);
  }
  // How hard a level pushes. Gentle for three levels while people learn, then climbing faster than tech does,
  // then a slow steady climb once tech starts to run out (about level 25), so it never turns into a wall.
  function pressure(L) {
    const n = Math.min(L, 25), late = Math.max(0, n - 9), ease = Math.min(1, .5 + .17 * (L - 1));
    return (.28 + .1 * n + .022 * n * n + .05 * late * late) * ease + .8 * Math.max(0, L - 25);
  }
  function buildLevel(s) {
    const L = s.level, segs = Math.min(9, 4 + Math.ceil(L / 2)), press = pressure(L), cards = L === 1 ? [2] : [1, Math.floor(segs * .6)];
    for (let i = 0; i < segs; i++) {
      addSegment(s, i, i / segs, press, L);
      if (cards.includes(i)) cue(s, s.plan.t - .1, { type: 'card' });
    }
    addBoss(s, (L - 1) % BOSSES.length, press * Math.min(1, .25 + .2 * L));
  }
  // Endless: three waves and a boss, a card, then the same again but meaner.
  function buildSector(s) {
    const k = s.sector, press = .38 * pow(1.5, k - 1);
    s.script = []; s.next = 0; s.start = s.t;
    if (k > 1) s.plan = { ...s.plan, t: s.t + 1, mul: 1 };
    for (let i = 0; i < 3; i++) addSegment(s, i + (k > 1 ? 1 : 0), i / 3, press, k);
    addBoss(s, (k - 1) % BOSSES.length, press);
  }

  function create(level, tech = {}, seed = level * 7919, mode = 'level') {
    const T = k => tech[k] || 0;
    const s = {
      level, seed, t: 0, x: 0, px: 0, tx: 0, turn: 0, fired: 0, landed: 0, n: 4 + T('recruits'), gun: T('armory'), ents: [], shots: [], id: 1, cool: 0,
      dmg: (1 + .1 * T('damage')) * (1 + .12 * T('underdog')) * (1 + .04 * T('veteran')), rate: 1 + .06 * T('rate'), hack: 1 + .12 * T('gates'), medic: .05 * T('medic'),
      boosts: Array(3).fill(1 + T('stock')), freeze: 0, shield: 0, kills: 0, coins: 0, score: 0, peak: 0, over: 0, script: [], next: 0, fx: [],
      // Layout has its own dice, so how you shoot can't change what comes next. Nothing ever gets tougher because you are doing well: threats follow the plan, not your squad.
      map: { seed: seed ^ 0x5bd1e995 }, mode: mode === 'daily' ? 'endless' : mode, daily: mode === 'daily', sector: 1, start: 0, perks: {}, cards: null, od: 0, odT: 0, combo: 0, comboT: 0, best: 0, droneT: 0,
      plan: { E: 4, gun: 0, t: .5, mul: 0 },
    };
    if (s.mode === 'endless') buildSector(s); else buildLevel(s);
    s.peak = s.n;
    return s;
  }

  const radius = s => Math.min(2.3, .3 + .24 * Math.sqrt(s.n));
  // Where soldier i stands relative to the squad's centre (x across, z ahead). The renderer draws them here too.
  const SHOWN = 170, SPOTS = Array.from({ length: SHOWN }, (_, i) => { const r = Math.sqrt(i + .35), a = i * 2.39996; return [Math.round(Math.cos(a) * r * 1e4) / 1e4, Math.round(Math.sin(a) * r * 1e4) / 1e4]; });
  const slot = (s, i) => { const n = Math.max(1, Math.min(SHOWN, s.n)); i = Math.max(0, Math.min(n - 1, i)); const gap = n > 1 ? radius(s) / Math.sqrt(n) * 1.12 : 0; return [SPOTS[i][0] * gap, SPOTS[i][1] * gap]; };
  // Solid shapes, matching the models: half-width and half-depth for boxes, radius for the rest.
  const BOX = { gate: [2.4, .15], crate: [1.27, .95], boss: [3.6, .8] };

  // Fraction of this step at which a bullet first touches e, or -1. Both move, so work in e's frame.
  function touch(e, x0, z0, x1, z1) {
    const ax = x0 - e.px, az = z0 - e.pz, dx = x1 - e.x - ax, dz = z1 - e.z - az, box = BOX[e.type];
    if (box) {
      let lo = 0, hi = 1;
      for (const [a, d, h] of [[ax, dx, box[0] + BULLET], [az, dz, box[1] + BULLET]]) {
        if (Math.abs(d) < 1e-9) { if (Math.abs(a) > h) return -1; continue; }
        const p = (-h - a) / d, q = (h - a) / d; lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q));
      }
      return lo <= hi ? lo : -1;
    }
    const r = e.r + BULLET, c = ax * ax + az * az - r * r; if (c <= 0) return 0;
    const a = dx * dx + dz * dz, b = ax * dx + az * dz, disc = b * b - a * c; if (b >= 0 || disc < 0) return -1;
    const t = (-b - Math.sqrt(disc)) / a; return t <= 1 ? t : -1;
  }
  const dpsOf = s => s.n * GUNS[s.gun].dps * s.dmg * s.rate;
  const has = (s, k) => s.perks[k] || 0;
  function offer(s) {
    const pool = PERKS.filter(p => has(s, p.id) < p.max); s.cards = [];
    while (s.cards.length < 3 && pool.length) {
      let q = rnd(s.map) * pool.reduce((a, p) => a + p.w, 0), i = pool.findIndex(p => (q -= p.w) < 0); if (i < 0) i = 0;
      s.cards.push(pool.splice(i, 1)[0].id);
    }
    if (!s.cards.length) s.cards = null; else s.fx.push({ k: 'cards' });
  }
  function choose(s, i) {
    const id = s.cards?.[i]; if (!id) return;
    s.perks[id] = has(s, id) + 1; s.cards = null;
    if (id === 'dmg') s.dmg *= 1.15;
    if (id === 'rate') s.rate *= 1.12;
    s.fx.push({ k: 'perk', id, text: PERKS.find(p => p.id === id).name });
  }
  function overdrive(s) { if (s.over || s.od < 1) return false; s.od = 0; s.odT = OD_TIME; s.fx.push({ k: 'od' }); return true; }
  const mult = s => 1 + Math.min(4, Math.floor(s.combo / 20));
  const isFoe = e => e.type === 'foe' || e.type === 'boss';

  function wiped(s) {
    if (has(s, 'last') && !s.revived) { s.revived = 1; s.n = 10; s.shield = 3; s.fx.push({ k: 'revive', x: s.x }); return; }
    s.n = 0; s.over = -1; s.fx.push({ k: 'over' });
  }
  function lose(s, amount, x) {
    if (s.shield > 0 || s.over) return;
    const f = amount * (1 - s.medic), k = Math.min(s.n, Math.floor(f) + (rnd(s) < f % 1 ? 1 : 0));
    if (!k) return;
    s.n -= k; s.fx.push({ k: 'loss', n: k, x });
    s.combo = Math.floor(s.combo / 2);
    if (s.n <= 0) wiped(s);
  }

  function hurt(s, e, d) {
    if (e.dead) return;
    if (e.type === 'boss') d *= 1 + .3 * has(s, 'blocker');
    e.hp -= d; e.hit = 1;
    if (e.hp > 0) return;
    e.dead = 1;
    if (e.type === 'foe') {
      const m = mult(s);
      s.kills++; s.combo++; s.comboT = 2.2; s.best = Math.max(s.best, s.combo);
      s.coins += (e.kind === 'brute' ? 4 : 1) * (.75 + .25 * m); s.score += Math.round(10 * FOES[e.kind].hp) * m;
      if (s.odT <= 0) s.od = Math.min(1, s.od + (e.kind === 'brute' ? .08 : .02));
      s.fx.push({ k: 'die', kind: e.kind, x: e.x, z: e.z });
      if (has(s, 'recruit') && s.kills % Math.ceil(36 / has(s, 'recruit')) === 0) { s.n = Math.min(MAXN, s.n + 1); s.fx.push({ k: 'join', x: s.x }, { k: 'proc', id: 'recruit' }); }
      if (e.kind === 'bomber') blast(s, e.x, e.z, 2.6, e.max * 2.5);
      else if (has(s, 'boom')) s.fx.push({ k: 'proc', id: 'boom' }), blast(s, e.x, e.z, 1.7, e.max * .3 * has(s, 'boom'));
    } else if (e.type === 'boss') {
      s.kills++; s.score += 500 * s.sector * mult(s);
      s.fx.push({ k: 'bossdie', kind: e.kind, x: e.x, z: e.z });
      if (s.mode === 'endless') {
        s.coins += 20 + 10 * s.sector; s.sector++;
        for (const o of s.ents) if (o.type === 'foe' && !o.dead) { o.dead = 1; s.fx.push({ k: 'die', kind: o.kind, x: o.x, z: o.z }); }
        s.breather = 1.6;
      } else { s.over = 1; s.coins += 25 + 12 * s.level; s.fx.push({ k: 'win' }); }
    } else if (e.type === 'barrel') blast(s, e.x, e.z, 3.6, e.power);
    else if (e.type === 'crate') {
      if (e.gun >= 0) { s.was = s.gun; s.gun = Math.max(s.gun, e.gun); if (e.tune) s.dmg *= 1 + e.tune / 100; s.fx.push({ k: 'gun', x: e.x, z: e.z, gun: e.gun, gain: e.tune || Math.round((GUNS[s.gun].dps / GUNS[s.was].dps - 1) * 100), tune: e.tune || 0, text: GUNS[e.gun].name }); }
      else { s.boosts[e.boost]++; s.fx.push({ k: 'boost', x: e.x, z: e.z, i: e.boost, crate: 1 }); }
    }
  }

  // One bullet, one tick of the sign.
  function hitGate(e, worth) {
    e.val = e.op === 'mul' ? Math.min(e.max, Math.round((e.val + .01 * worth) * 100) / 100) : Math.min(e.max, e.val + worth);
    e.hits = (e.hits || 0) + 1; e.hit = 1;
  }

  function blast(s, x, z, r, d) {
    s.fx.push({ k: 'boom', x, z, r });
    for (const e of s.ents) if ((isFoe(e) || e.type === 'barrel') && !e.dead && dist(e.x - x, e.z - z) < r + (e.r || .5)) hurt(s, e, d);
  }

  function spawn(s, o) {
    const e = { ...o, id: s.id++, z: o.z ?? SPAWN };
    if (e.type === 'gate') e.x = e.lane * 2.5;
    if (e.type === 'crate') {
      e.x = e.lane * 2.5; e.r = 1.3;
      // Sized to what you hold now, never a gun you've already beaten. With the best gun, crates tune it instead.
      if (e.gun >= 0) { if (e.gun <= s.gun) e.gun = s.gun + 1; if (e.gun >= GUNS.length) { e.gun = GUNS.length - 1; e.tune = 15; } e.gain = e.tune || Math.round((GUNS[e.gun].dps / GUNS[s.gun].dps - 1) * 100); }
    }
    if (e.type === 'barrel') e.r = .62;
    if (e.type === 'foe') e.r = FOES[e.kind].r;
    // Missing a weapon crate should make a boss harder, not hopeless.
    if (e.type === 'boss' && s.mode === 'level') e.hp *= .2 + .8 * Math.min(1, GUNS[s.gun].dps / GUNS[e.gun].dps);
    // On top of that, seconds of your own real firepower: a big squad still wins faster, but every boss gets to fight.
    if (e.type === 'boss' && e.sturdy) e.hp += dpsOf(s) * e.sturdy;
    if (e.type === 'boss') { e.r = 3; e.cd = 1.2; e.cd2 = 3; e.z = 62; s.fx.push({ k: 'boss', text: BOSSES[e.kind] }); }
    if (e.hp) e.max = e.hp;
    e.px = e.x; e.pz = e.z;
    s.ents.push(e);
    return e;
  }

  const zone = (s, x, r, frac) => spawn(s, { type: 'zone', x: Math.max(-4.2, Math.min(4.2, x)), z: 0, r, frac, fuse: 1.25 });

  function boost(s, i) {
    if (s.over || !s.boosts[i]) return false;
    s.boosts[i]--;
    if (i === 0) {
      const d = dpsOf(s) * .9 + 5;
      for (const e of [...s.ents]) if (isFoe(e) && !e.dead && e.z < 62) { hurt(s, e, e.type === 'boss' ? d * 3 : d); s.fx.push({ k: 'boom', x: e.x, z: e.z, r: 1.6 }); }
    }
    if (i === 1) s.freeze = 3.5;
    if (i === 2) s.shield = 5;
    s.fx.push({ k: 'use', i });
    return true;
  }

  function applyGate(s, e) {
    const was = s.n;
    if (e.op === 'add') { if (e.val >= 0) s.n += Math.round(e.val * (1 + .2 * has(s, 'greed'))); else { s.n = Math.max(0, s.n + e.val); } }
    if (e.op === 'mul') s.n = Math.round(s.n * e.val);
    if (e.op === 'dmg') s.dmg *= 1 + e.val / 100;
    if (e.op === 'rate') s.rate *= 1 + e.val / 100;
    s.n = Math.min(MAXN, s.n);
    if (e.op === 'add' && e.val > 0 && has(s, 'greed')) s.fx.push({ k: 'proc', id: 'greed' });
    s.fx.push({ k: 'gate', good: s.n >= was, x: s.x, gx: e.x, d: s.n - was, op: e.op, val: e.val, full: e.val >= e.max });
    if (!s.n) wiped(s);
  }

  function step(s) {
    if (s.cards) return;
    s.t += DT;
    if (s.over) return;
    if (s.breather > 0 && (s.breather -= DT) <= 0) { buildSector(s); offer(s); return; }
    s.odT = Math.max(0, s.odT - DT);
    if (s.comboT > 0 && (s.comboT -= DT) <= 0) s.combo = 0;
    while (s.next < s.script.length && s.script[s.next].at <= s.t) { const o = s.script[s.next++]; if (o.type === 'card') { offer(s); return; } spawn(s, o); }
    const rad = radius(s), lim = ROAD - Math.min(rad, 1.6) * .8;
    s.tx = Math.max(-lim, Math.min(lim, s.tx));
    s.px = s.x; s.x += Math.max(-13 * DT, Math.min(13 * DT, s.tx - s.x));
    s.freeze = Math.max(0, s.freeze - DT); s.shield = Math.max(0, s.shield - DT);

    // Soldiers take turns, so fire is a steady stream; `late` places each bullet exactly where it would be by now.
    const g = GUNS[s.gun], k = g.volley ? g.streams : Math.min(g.streams, s.n), pace = s.rate * (s.odT > 0 ? 2 : 1), gap = g.volley ? g.every : g.every / k;
    const fire = (x, z, vx, d, late) => {
      const c = rnd(s) < .08 * has(s, 'crit'); s.fired++;
      s.shots.push({ x, z: z + SPEED * late, px: x, pz: z, vx, d: c ? d * 3 : d, c: c ? 1 : 0, p: (g.pierce || 0) + has(s, 'pierce'), g: s.gun, hits: [], fresh: 1, late });
    };
    s.cool -= DT * pace;
    while (s.cool <= 0) {
      const late = Math.min(DT, -s.cool / pace); s.cool += gap;
      const men = Math.min(SHOWN, s.n), d = s.n * g.dps * g.every * s.dmg / k;
      for (let i = 0; i < (g.volley ? k : 1); i++) { const [ox, oz] = slot(s, s.turn++ % men); fire(s.x + ox, oz + .9, g.volley ? ((i + rnd(s)) / k * 2 - 1) * g.spread : (rnd(s) * 2 - 1) * g.spread, d, late); }
      if (s.turn % 4 === 0) for (let i = 1; i <= has(s, 'wide'); i++) for (const sd of [-1, 1]) fire(s.x + sd * rad * .8, .9, sd * 4.5 * i, d * .8, late);
      s.fx.push({ k: 'shot', gun: s.gun, i: (s.turn - 1) % men });
    }

    if (has(s, 'drone') && (s.droneT -= DT) <= 0) {
      s.droneT = .3; s.fx.push({ k: 'proc', id: 'drone' }); const prey = s.ents.filter(e => isFoe(e) && !e.dead && e.z > 2 && e.z < 55).sort((a, b) => a.z - b.z);
      for (let i = 0; i < has(s, 'drone') && prey.length; i++) {
        const e = prey[i % prey.length], x = s.x + (i % 2 ? 1 : -1) * (rad + 1 + (i >> 1)), v = e.type === 'foe' ? FOES[e.kind].v : 1;
        s.shots.push({ x, z: .8, px: x, pz: .8, vx: (e.x - x) * (SPEED + v) / e.z, d: dpsOf(s) * .3 * .14 + 1, p: 0, g: 7, hits: [], late: DT });
      }
    }

    for (const e of s.ents) {
      if (e.dead) continue;
      e.px = e.x; e.pz = e.z; e.hit = Math.max(0, (e.hit || 0) - DT * 8);
      const cold = s.freeze > 0 && isFoe(e);
      if (e.type === 'zone') {
        if (s.freeze > 0) continue;
        if ((e.fuse -= DT) <= 0) {
          e.dead = 1; s.fx.push({ k: 'boom', x: e.x, z: 0, r: e.r, bad: 1 });
          if (Math.abs(e.x - s.x) < e.r + rad * .3) lose(s, 1 + s.n * e.frac, s.x);
        }
      } else if (e.type === 'boss') {
        if (cold) continue;
        e.z -= (e.z > 34 ? 16 : e.lunge > 0 ? 7 : 1.1) * DT; e.lunge = Math.max(0, (e.lunge || 0) - DT);
        e.x += Math.max(-1.2 * DT, Math.min(1.2 * DT, s.x * .7 - e.x));
        if (e.z > 36) continue;
        if ((e.cd -= DT) <= 0) {
          e.cd = s.mode === 'level' ? Math.max(1.9, s.level < 4 ? 4.6 - s.level * .45 : 3.4 - s.level * .07) : Math.max(1.8, 3.4 - s.sector * .16);
          zone(s, s.x, 1.7, .16);
          if (e.kind === 3) e.echo = .6;
          if (e.kind === 1) zone(s, s.x + (s.x > 0 ? -3.6 : 3.6), 1.5, .16);
        }
        if (e.echo > 0 && (e.echo -= DT) <= 0) zone(s, s.x, 1.25, .1);
        if ((e.cd2 -= DT) <= 0) {
          e.cd2 = 4.5;
          if (e.kind === 0) for (let i = 0; i < 5; i++) spawn(s, { type: 'foe', kind: 'runner', x: e.x + (i - 2) * 1.2, z: e.z - 2, hp: e.minion * .6, bite: e.bite });
          if (e.kind === 2) e.lunge = .8;
        }
        if (e.z < 2) { e.z = 2; if ((e.chomp = (e.chomp || 0) - DT) <= 0) { e.chomp = .6; lose(s, 2 + s.n * .16 + s.peak * .03, s.x); } }
      } else {
        const v = e.type === 'foe' ? FOES[e.kind].v : SCROLL;
        e.slow = Math.max(0, (e.slow || 0) - DT);
        if (!cold) e.z -= v * DT * (e.slow > 0 ? 1 - .15 * has(s, 'frost') : 1);
        if (e.type === 'foe' && !cold) {
          if (e.z < 32) e.x += Math.max(-2.4 * DT, Math.min(2.4 * DT, s.x - e.x));
          if (e.kind === 'lobber' && !e.lobbed && e.z < 26) { e.lobbed = 1; zone(s, s.x, 1.3, .1); s.fx.push({ k: 'lob' }); }
        }
        if (e.type === 'gate' && e.z <= 0) { e.dead = 1; if (Math.sign(s.x || 1) === e.lane) applyGate(s, e); }
        else if (e.type !== 'gate' && dist(e.x - s.x, e.z) < rad + (e.r ?? 1.4) * .8) {
          e.dead = 1;
          if (e.type === 'pickup') { s.boosts[e.boost]++; s.fx.push({ k: 'boost', x: e.x, z: 0, i: e.boost }); }
          else if (e.type === 'foe') { lose(s, e.bite * Math.max(.35, e.hp / e.max), e.x); s.fx.push({ k: 'die', kind: e.kind, x: e.x, z: e.z }); }
          else if (e.type === 'crate') { lose(s, 1 + s.n * .25, e.x); s.fx.push({ k: 'boom', x: e.x, z: 0, r: 1.5, bad: 1 }); }
          else { lose(s, 1 + s.n * .15, e.x); s.fx.push({ k: 'boom', x: e.x, z: 0, r: 2, bad: 1 }); }
        }
        if (e.z < -7) e.dead = 1;
      }
      if (s.over) break;
    }

    // Swept collision: each bullet tests the whole path it covered this step and lands on the first thing it touched.
    const solid = s.ents.filter(e => !e.dead && e.type !== 'zone' && e.type !== 'pickup');
    for (const b of s.shots) {
      const x0 = b.x, z0 = b.fresh ? b.pz : b.z;
      if (b.fresh) b.fresh = 0; else b.z += SPEED * DT;
      b.x += b.vx * b.late; b.late = DT; b.px = x0; b.pz = z0;
      const spent = b.z > (GUNS[b.g]?.range || 60);
      while (!b.dead) {
        let best = null, at = 2;
        for (const e of solid) {
          if (e.dead || b.hits.includes(e.id) || (e.type === 'gate' && e.val >= e.max)) continue;
          const t = touch(e, x0, z0, b.x, b.z); if (t >= 0 && t < at) { at = t; best = e; }
        }
        if (!best) break;
        const g = GUNS[b.g] || GUNS[0], hx = x0 + (b.x - x0) * at, hz = z0 + (b.z - z0) * at;
        s.landed++; b.hits.push(best.id);
        if (best.type === 'gate') { hitGate(best, g.gate || 1); s.fx.push({ k: 'tick', x: hx, z: hz, n: g.gate || 1, op: best.op, max: best.val >= best.max }); b.dead = 1; }
        else {
          s.fx.push({ k: 'spark', x: hx, z: hz, g: b.g, c: b.c, on: best.kind ?? best.type });
          const left = best.type === 'foe' ? b.d - Math.max(0, best.hp) : 0;
          hurt(s, best, b.d);
          if (b.c) s.fx.push({ k: 'proc', id: 'crit' }); if (b.hits.length > 1 && has(s, 'pierce')) s.fx.push({ k: 'proc', id: 'pierce' });
          if (best.type === 'boss' && has(s, 'blocker')) s.fx.push({ k: 'proc', id: 'blocker' });
          if (isFoe(best)) {
            if (has(s, 'frost')) { if (!(best.slow > 0)) s.fx.push({ k: 'proc', id: 'frost' }); best.slow = 1.2; }
            if (has(s, 'chain') && rnd(s) < .1 * has(s, 'chain')) {
              let from = best; s.fx.push({ k: 'proc', id: 'chain' });
              for (const o of solid.filter(o => isFoe(o) && !o.dead && o !== best && dist(o.x - best.x, o.z - best.z) < 6).slice(0, 3)) { s.fx.push({ k: 'arc', x: from.x, z: from.z, x2: o.x, z2: o.z }); hurt(s, o, b.d * 1.5); from = o; }
            }
          }
          if (g.splash) blast(s, hx, hz, g.splash, b.d * .45);
          // A shot that kills keeps going with whatever damage is left, so a bigger squad cuts deeper into a crowd.
          if (left > 0) b.d = left; else if (b.p-- <= 0) b.dead = 1;
        }
        if (b.dead) { b.x = hx; b.z = hz; }
        if (s.over) break;
      }
      if (spent) b.dead = 1;
      if (s.over) break;
    }
    s.shots = s.shots.filter(b => !b.dead);
    s.ents = s.ents.filter(e => !e.dead);
    s.peak = Math.max(s.peak, s.n);
  }

  // --- Recording and replay -------------------------------------------------
  // A run is fully described by its map and what the player did on which step, as [steps since last, code, ...].
  // Codes: 0-1000 steer (x = (code - 500) / 100), 2000+i boost, 2100 Overdrive, 2200+i pick card.
  const DAILY = { recruits: 8, damage: 5, rate: 3 }, STEER = 100, LIMIT = 60 * 60 * 20;
  const daily = day => create(1, DAILY, day, 'daily');
  const recorder = () => ({ log: [], at: 0, n: 0, last: -1 });
  const note = (rec, code) => { rec.log.push(rec.n - rec.at, code); rec.at = rec.n; };
  function act(s, code) {
    if (code >= 2200) choose(s, code - 2200); else if (code === 2100) overdrive(s); else if (code >= 2000) boost(s, code - 2000); else s.tx = (code - 500) / STEER;
  }
  const steer = x => Math.max(0, Math.min(1000, Math.round(x * STEER) + 500));
  // The live game calls this instead of step() when a run is being recorded.
  function record(s, rec) { const c = steer(s.tx); if (c !== rec.last) { note(rec, c); rec.last = c; } s.tx = (c - 500) / STEER; step(s); rec.n++; }
  function replay(s, log) {
    if (!Array.isArray(log) || log.length % 2) return null;
    let i = 0, due = log.length ? log[0] : Infinity, want = 500;
    for (let n = 0; !s.over && n < LIMIT; n++) {
      while (due === n && i < log.length) { const c = log[i + 1]; if (!Number.isInteger(c) || c < 0 || c > 2202) return null; if (c <= 1000) want = c; else act(s, c); i += 2; if (i < log.length) { if (!Number.isInteger(log[i]) || log[i] < 0) return null; due += log[i]; } }
      if (s.cards) return null;  // a card was never picked, so this isn't a finished run
      s.tx = (want - 500) / STEER; step(s); s.fx.length = 0;
    }
    return s.over && i >= log.length ? s : null;
  }

  // --- Bots ---------------------------------------------------------------
  const worth = (s, e) => e.type === 'crate' ? (e.gain ? s.n * e.gain / 100 : 1) : e.op === 'add' ? e.val + (e.max - e.val) * .4 : e.op === 'mul' ? s.n * (e.val - 1) : s.n * .2;
  const near = (s, f) => s.ents.filter(f).sort((a, b) => a.z - b.z)[0];
  function smartBot(s) {
    if (s.cards) { choose(s, Math.floor(s.t * 7) % s.cards.length); return; }
    if (s.od >= 1 && s.ents.filter(isFoe).length > 5) overdrive(s);
    const danger = near(s, e => e.type === 'zone');
    if (danger && Math.abs(danger.x - s.x) < danger.r + 1.2) { s.tx = danger.x > 0 ? danger.x - 4 : danger.x + 4; return; }
    const foe = near(s, e => isFoe(e) && e.z > 0), opts = s.ents.filter(e => (e.type === 'gate' || e.type === 'crate') && e.z > 0 && e.z < 46);
    if (opts.length && !(foe && foe.z < 9 && opts[0].z > 14)) {
      opts.sort((a, b) => a.z - b.z || 0);
      const pair = opts.filter(e => e.z < opts[0].z + 1).sort((a, b) => worth(s, b) - worth(s, a));
      s.tx = pair[0].type === 'crate' && pair[0].z < 4 ? -pair[0].x : pair[0].x; return;
    }
    if (foe) s.tx = foe.x;
    if (s.ents.some(e => e.type === 'boss' && e.z < 34)) { if (s.boosts[0]) boost(s, 0); }
    if (foe && foe.z < 5 && s.boosts[2] && !s.shield && s.ents.filter(e => isFoe(e) && e.z < 10).length > 6) boost(s, 2);
  }
  // Plays like the person in the ad: always finds the worst gate, admires the scenery otherwise.
  function adGuy(s) {
    if (s.cards) choose(s, s.cards.length - 1);
    const opts = s.ents.filter(e => (e.type === 'gate' || e.type === 'crate') && e.z > 0 && e.z < 24);
    if (opts.length) {
      const z = Math.min(...opts.map(e => e.z)), pair = opts.filter(e => e.z < z + 1).sort((a, b) => worth(s, a) - worth(s, b));
      s.tx = pair[0].x * (z > 9 ? -.7 : 1);  // feints at the right one first
    } else { const foe = near(s, e => isFoe(e) && e.z > 0 && e.z < 40); s.tx = foe ? (foe.x > 0 ? -3.8 : 3.8) : Math.sin(s.t * 1.7) * 3.8; }  // shoots at the view, not the bad guys
  }
  function run(level, tech, bot, seed, mode) {
    const s = create(level, tech, seed, mode);
    while (!s.over && s.t < (s.mode === 'endless' ? 480 : 240)) { bot(s); step(s); s.fx.length = 0; }
    return s;
  }
  // Boss fights count as the last 15% of the bar, by damage dealt.
  const progress = s => {
    if (s.over > 0) return 1;
    const b = s.ents.find(e => e.type === 'boss');
    return b ? .85 + .14 * (1 - Math.max(0, b.hp) / b.max) : Math.min(.85, .85 * (s.t - s.start) / (s.end - s.start));
  };

  // Bump when a saved run could no longer be picked up safely.
  const RULES = 1;
  return { RULES, DT, ROAD, SPEED, BULLET, BOX, GUNS, FOES, BOSSES, PERKS, OD_TIME, TECH, techCost, create, step, dpsOf, daily, recorder, note, record, replay, touch, slot, SHOWN, boost, choose, overdrive, mult, radius, dpsOf, smartBot, adGuy, run, progress };
})();
