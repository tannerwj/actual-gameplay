// Pure game simulation: no DOM, seeded RNG, plain-JSON state. Runs in the browser and in Node (see scripts/playtest.js).
export const Sim = (() => {
  const DT = 1 / 60, ROAD = 5, SPAWN = 75, SCROLL = 9;

  // dps = one soldier's damage per second
  const GUNS = [
    { name: 'Pistol',    dps: 2.6, every: .36, range: 42, spread: .3 },
    { name: 'SMG',       dps: 4.2, every: .12, range: 40, spread: 1.6 },
    { name: 'Shotgun',   dps: 6.4, every: .55, range: 30, spread: 5, streams: 22 },
    { name: 'Rifle',     dps: 6.6, every: .22, range: 60, spread: .2, pierce: 1 },
    { name: 'Launcher',  dps: 6.4, every: .7,  range: 52, spread: .4, splash: 2.4, streams: 5 },
    { name: 'Minigun',   dps: 11,  every: .06, range: 50, spread: 1.4 },
    { name: 'Laser',     dps: 12,  every: .1,  range: 65, spread: 0, pierce: 99, streams: 6 },
  ];

  // hp and bite are multiples of a grunt's
  const FOES = {
    grunt:  { hp: 1,   bite: 1, v: 8,  r: .5,  from: 1, w: 10 },
    runner: { hp: .6,  bite: 1, v: 14, r: .45, from: 2, w: 4 },
    brute:  { hp: 9,   bite: 6, v: 6,  r: 1.1, from: 2, w: .8 },
    shield: { hp: 3,   bite: 2, v: 7,  r: .6,  from: 3, w: 2.5 },
    bomber: { hp: 1.6, bite: 5, v: 9,  r: .6,  from: 4, w: 1.4 },
    lobber: { hp: 3,   bite: 2, v: 8,  r: .6,  from: 5, w: 1 },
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
    { id: 'recruits', name: 'Recruits',    max: 12, cost: 30, text: l => `Start with ${4 + l} soldiers` },
    { id: 'damage',   name: 'Firepower',   max: 20, cost: 35, text: l => `+${l * 10}% damage` },
    { id: 'rate',     name: 'Quick hands', max: 12, cost: 45, text: l => `+${l * 6}% fire rate` },
    { id: 'gates',    name: 'Gate hacker', max: 8,  cost: 50, text: l => `Shot gates grow ${l * 12}% faster` },
    { id: 'medic',    name: 'Medic',       max: 8,  cost: 55, text: l => `${l * 5}% fewer losses` },
    { id: 'stock',    name: 'Stockpile',   max: 3,  cost: 90, text: l => `Start with ${1 + l} of each boost` },
    { id: 'armory',   name: 'Armory',      max: 4,  cost: 150, text: l => `Start with the ${GUNS[l].name}` },
  ];
  const techCost = (t, l) => Math.round(t.cost * 1.5 ** l / 5) * 5;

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
    const g = Math.round(2 + Math.min(45, E * .22)), side = R() < .5 ? -1 : 1, dps = E * GUNS[p.gun].dps, r = R();
    let best = 0;  // soldiers gained by taking (and shooting) the better gate
    const gate = (lane, op, val, grow = g) => {
      cue(s, t, { type: 'gate', lane, op, val, step: dps * 4 / grow, max: val + Math.round(grow) });
      best = Math.max(best, op === 'mul' ? E * (val - 1) : op === 'add' ? val + grow * .8 : 0);
    };
    if (i % 3 === 1) {
      const next = Math.max(p.gun, Math.min(GUNS.length - 1, p.gun + 1 + (R() < .3 ? 1 : 0), 1 + Math.ceil(L / 2) + Math.floor(i / 3))), up = next > p.gun;
      cue(s, t, { type: 'crate', lane: side, hp: dps * 1.9, gun: up ? next : -1, boost: up ? -1 : Math.floor(R() * 3) });
      gate(-side, 'add', Math.max(1, Math.round(g * .4)));
      p.gun = next;
    } else if (i === 0) {
      gate(side, 'add', 3); gate(-side, 'add', -4);
    } else if (r < .3 && p.mul < 2 && E < 160) {
      gate(side, 'mul', 2); gate(-side, 'add', Math.round(E * (.4 + R() * .9))); p.mul++;
    } else if (r < .5) {
      gate(side, 'add', -Math.round(g * .5), g * 2.2); gate(-side, 'add', Math.round(g * .5), g * .4);
    } else if (r < .72) {
      gate(side, pick(['dmg', 'rate']), 20); gate(-side, 'add', Math.round(g * .6));
    } else {
      gate(side, 'add', Math.round(g * .7)); gate(-side, 'add', -g);
    }
    p.E = E + best * .9; p.t += 3;

    const count = Math.min(54, Math.round(8 + L * 1.6 + i * 2.5));
    const pool = Object.keys(FOES).filter(k => FOES[k].from <= L), sum = pool.reduce((a, k) => a + FOES[k].w, 0);
    const wave = Array.from({ length: count }, () => { let q = R() * sum; return pool.find(k => (q -= FOES[k].w) < 0) || 'grunt'; });
    const budget = p.E * GUNS[p.gun].dps * 6.5 * press * (.75 + .5 * frac);
    const hp = budget / wave.reduce((a, k) => a + FOES[k].hp, 0), bite = Math.max(1, p.E * .035);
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
    s.par = Math.round(p.E); s.end = p.t + 1;
    cue(s, p.t + 1, { type: 'boss', kind, x: 0, hp: dps * 15 * press, minion: dps * .22, bite: Math.max(1, p.E * .04) });
    s.script.sort((a, b) => a.at - b.at);
  }
  function buildLevel(s) {
    const L = s.level, segs = Math.min(9, 4 + Math.ceil(L / 2)), press = .42 + .14 * L + .008 * L * L, cards = L === 1 ? [2] : [1, Math.floor(segs * .6)];
    for (let i = 0; i < segs; i++) {
      addSegment(s, i, i / segs, press, L);
      if (cards.includes(i)) cue(s, s.plan.t - .1, { type: 'card' });
    }
    addBoss(s, (L - 1) % BOSSES.length, press);
  }
  // Endless: three waves and a boss, a card, then the same again but meaner.
  function buildSector(s) {
    const k = s.sector, press = .5 * 1.33 ** (k - 1);
    s.script = []; s.next = 0; s.start = s.t;
    if (k > 1) s.plan = { ...s.plan, E: s.daily ? s.plan.E : Math.max(6, .4 * s.plan.E + .6 * s.n), t: s.t + 1, mul: 1 };
    for (let i = 0; i < 3; i++) addSegment(s, i + (k > 1 ? 1 : 0), i / 3, press, k);
    addBoss(s, (k - 1) % BOSSES.length, press);
  }

  function create(level, tech = {}, seed = level * 7919, mode = 'level') {
    const T = k => tech[k] || 0;
    const s = {
      level, seed, t: 0, x: 0, tx: 0, n: 4 + T('recruits'), gun: T('armory'), ents: [], shots: [], id: 1, cool: 0,
      dmg: 1 + .1 * T('damage'), rate: 1 + .06 * T('rate'), hack: 1 + .12 * T('gates'), medic: .05 * T('medic'),
      boosts: Array(3).fill(1 + T('stock')), freeze: 0, shield: 0, kills: 0, coins: 0, score: 0, peak: 0, over: 0, script: [], next: 0, fx: [],
      // Layout has its own dice, so how you shoot can't change what comes next. Daily maps also ignore squad size.
      map: { seed: seed ^ 0x5bd1e995 }, mode: mode === 'daily' ? 'endless' : mode, daily: mode === 'daily', sector: 1, start: 0, perks: {}, cards: null, od: 0, odT: 0, combo: 0, comboT: 0, best: 0, droneT: 0,
      plan: { E: 4, gun: 0, t: .5, mul: 0 },
    };
    if (s.mode === 'endless') buildSector(s); else buildLevel(s);
    s.peak = s.n;
    return s;
  }

  const radius = s => Math.min(2.3, .3 + .24 * Math.sqrt(s.n));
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
    if (e.type === 'gate') {
      if (e.op !== 'add' || e.val >= e.max) return;
      e.acc = (e.acc || 0) + d * s.hack;
      const up = Math.min(e.max - e.val, Math.floor(e.acc / e.step));
      if (up > 0) { e.val += up; e.acc -= up * e.step; e.hit = 1; }
      return;
    }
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
      if (has(s, 'recruit') && s.kills % Math.ceil(36 / has(s, 'recruit')) === 0) { s.n = Math.min(999, s.n + 1); s.fx.push({ k: 'join', x: s.x }); }
      if (e.kind === 'bomber') blast(s, e.x, e.z, 2.6, e.max * 2.5);
      else if (has(s, 'boom')) blast(s, e.x, e.z, 1.7, e.max * .3 * has(s, 'boom'));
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
      if (e.gun >= 0) { s.gun = Math.max(s.gun, e.gun); s.fx.push({ k: 'gun', x: e.x, z: e.z, text: GUNS[e.gun].name }); }
      else { s.boosts[e.boost]++; s.fx.push({ k: 'boost', x: e.x, z: e.z, text: '+1 boost' }); }
    }
  }

  function blast(s, x, z, r, d) {
    s.fx.push({ k: 'boom', x, z, r });
    for (const e of s.ents) if ((isFoe(e) || e.type === 'barrel') && !e.dead && Math.hypot(e.x - x, e.z - z) < r + (e.r || .5)) hurt(s, e, d);
  }

  function spawn(s, o) {
    const e = { ...o, id: s.id++, z: o.z ?? SPAWN };
    if (e.type === 'gate') e.x = e.lane * 2.5;
    if (e.type === 'crate') { e.x = e.lane * 2.5; e.r = 1.4; }
    if (e.type === 'barrel') e.r = .6;
    if (e.type === 'foe') e.r = FOES[e.kind].r;
    if (e.type === 'boss') { e.r = 2.4; e.cd = 2.5; e.cd2 = 4; e.z = 62; s.fx.push({ k: 'boss', text: BOSSES[e.kind] }); }
    if (e.hp) e.max = e.hp;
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
    if (e.op === 'mul') s.n *= e.val;
    if (e.op === 'dmg') s.dmg *= 1 + e.val / 100;
    if (e.op === 'rate') s.rate *= 1 + e.val / 100;
    s.n = Math.min(999, s.n);
    s.fx.push({ k: 'gate', good: s.n >= was, x: s.x, d: s.n - was, op: e.op });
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
    s.x += Math.max(-13 * DT, Math.min(13 * DT, s.tx - s.x));
    s.freeze = Math.max(0, s.freeze - DT); s.shield = Math.max(0, s.shield - DT);

    // One volley stands for the whole squad: a few visible shots share its damage.
    const g = GUNS[s.gun];
    s.cool -= DT * s.rate * (s.odT > 0 ? 2 : 1);
    while (s.cool <= 0) {
      s.cool += g.every;
      const k = Math.min(g.streams || 9, g.streams > 9 ? s.n * 3 : s.n), d = s.n * g.dps * g.every * s.dmg / k;
      const fire = (x, vx, d) => { const c = rnd(s) < .08 * has(s, 'crit'); s.shots.push({ x, z: .8 + rnd(s) * Math.min(9, g.every * 30), vx, d: c ? d * 3 : d, c: c ? 1 : 0, p: (g.pierce || 0) + has(s, 'pierce'), g: s.gun, hits: [] }); };
      for (let i = 0; i < k; i++) fire(s.x + (rnd(s) * 2 - 1) * rad * .9, (rnd(s) * 2 - 1) * g.spread, d);
      for (let i = 1; i <= has(s, 'wide'); i++) for (const sd of [-1, 1]) fire(s.x + sd * rad * .8, sd * 4.5 * i, s.n * g.dps * g.every * s.dmg * .1);
      s.fx.push({ k: 'shot', gun: s.gun });
    }

    if (has(s, 'drone') && (s.droneT -= DT) <= 0) {
      s.droneT = .3; const prey = s.ents.filter(e => isFoe(e) && !e.dead && e.z > 2 && e.z < 55).sort((a, b) => a.z - b.z);
      for (let i = 0; i < has(s, 'drone') && prey.length; i++) {
        const e = prey[i % prey.length], x = s.x + (i % 2 ? 1 : -1) * (rad + 1 + (i >> 1)), v = e.type === 'foe' ? FOES[e.kind].v : 1;
        s.shots.push({ x, z: .8, vx: (e.x - x) * (62 + v) / e.z, d: dpsOf(s) * .3 * .14 + 1, p: 0, g: 7, hits: [] });
      }
    }

    for (const e of s.ents) {
      if (e.dead) continue;
      e.hit = Math.max(0, (e.hit || 0) - DT * 8);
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
          e.cd = Math.max(1.9, 3.3 - s.level * .06);
          zone(s, s.x, 1.7, .22);
          if (e.kind === 3) e.echo = .45;
          if (e.kind === 1) zone(s, s.x + (s.x > 0 ? -3.6 : 3.6), 1.5, .22);
        }
        if (e.echo > 0 && (e.echo -= DT) <= 0) zone(s, s.x, 1.5, .2);
        if ((e.cd2 -= DT) <= 0) {
          e.cd2 = 4.5;
          if (e.kind === 0) for (let i = 0; i < 5; i++) spawn(s, { type: 'foe', kind: 'runner', x: e.x + (i - 2) * 1.2, z: e.z - 2, hp: e.minion * .6, bite: e.bite });
          if (e.kind === 2) e.lunge = .8;
        }
        if (e.z < 2) { e.z = 2; if ((e.chomp = (e.chomp || 0) - DT) <= 0) { e.chomp = .5; lose(s, 2 + s.n * .3, s.x); } }
      } else {
        const v = e.type === 'foe' ? FOES[e.kind].v : SCROLL;
        e.slow = Math.max(0, (e.slow || 0) - DT);
        if (!cold) e.z -= v * DT * (e.slow > 0 ? 1 - .15 * has(s, 'frost') : 1);
        if (e.type === 'foe' && !cold) {
          if (e.z < 32) e.x += Math.max(-2.4 * DT, Math.min(2.4 * DT, s.x - e.x));
          if (e.kind === 'lobber' && !e.lobbed && e.z < 26) { e.lobbed = 1; zone(s, s.x, 1.3, .1); s.fx.push({ k: 'lob' }); }
        }
        if (e.type === 'gate' && e.z <= 0) { e.dead = 1; if (Math.sign(s.x || 1) === e.lane) applyGate(s, e); }
        else if (e.type !== 'gate' && e.z < .9 && e.z > -1.5 && Math.abs(e.x - s.x) < rad + e.r * .8 + (e.type === 'pickup' ? 1 : 0)) {
          e.dead = 1;
          if (e.type === 'pickup') { s.boosts[e.boost]++; s.fx.push({ k: 'boost', x: e.x, z: 0, text: '+1 boost' }); }
          else if (e.type === 'foe') { lose(s, e.bite * Math.max(.35, e.hp / e.max), e.x); s.fx.push({ k: 'die', kind: e.kind, x: e.x, z: e.z }); }
          else if (e.type === 'crate') { lose(s, 1 + s.n * .25, e.x); s.fx.push({ k: 'boom', x: e.x, z: 0, r: 1.5, bad: 1 }); }
          else { lose(s, 1 + s.n * .15, e.x); s.fx.push({ k: 'boom', x: e.x, z: 0, r: 2, bad: 1 }); }
        }
        if (e.z < -7) e.dead = 1;
      }
      if (s.over) break;
    }

    const targets = s.ents.filter(e => !e.dead && e.type !== 'zone' && e.type !== 'pickup' && !(e.type === 'gate' && e.op !== 'add') && e.z > -.5);
    for (const b of s.shots) {
      const z0 = b.z; b.z += 62 * DT; b.x += b.vx * DT;
      let best = null;
      for (const e of targets) {
        if (e.dead || b.hits.includes(e.id)) continue;
        const h = e.type === 'gate' ? 2.3 : e.r + .15;
        if (e.z >= z0 - .8 && e.z <= b.z + .3 && Math.abs(e.x - b.x) < h && (!best || e.z < best.z)) best = e;
      }
      if (best) {
        const g = GUNS[b.g] || GUNS[0];
        hurt(s, best, b.d);
        if (isFoe(best)) {
          if (has(s, 'frost')) best.slow = 1.2;
          if (has(s, 'chain') && rnd(s) < .1 * has(s, 'chain')) {
            let from = best;
            for (const o of targets.filter(o => isFoe(o) && !o.dead && o !== best && Math.hypot(o.x - best.x, o.z - best.z) < 6).slice(0, 3)) { s.fx.push({ k: 'arc', x: from.x, z: from.z, x2: o.x, z2: o.z }); hurt(s, o, b.d * 1.5); from = o; }
          }
        }
        if (g.splash && best.type !== 'gate') { blast(s, b.x, best.z, g.splash, b.d * .45); }
        else s.fx.push({ k: 'spark', x: b.x, z: best.z, g: b.g, c: b.c });
        if (b.p-- > 0) b.hits.push(best.id); else b.dead = 1;
        if (s.over) break;
      }
      if (b.z > (GUNS[b.g]?.range || 60)) b.dead = 1;
    }
    s.shots = s.shots.filter(b => !b.dead);
    s.ents = s.ents.filter(e => !e.dead);
    s.peak = Math.max(s.peak, s.n);
  }

  // --- Bots ---------------------------------------------------------------
  const worth = (s, e) => e.type === 'crate' ? (e.gun > s.gun ? s.n * .6 : 1) : e.op === 'add' ? e.val : e.op === 'mul' ? s.n * (e.val - 1) : s.n * .2;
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
    } else s.tx = Math.sin(s.t * 1.7) * 3.8;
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

  return { DT, ROAD, GUNS, FOES, BOSSES, PERKS, OD_TIME, TECH, techCost, create, step, boost, choose, overdrive, mult, radius, dpsOf, smartBot, adGuy, run, progress };
})();
