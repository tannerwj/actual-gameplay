import '@fontsource/lilita-one';
import '@fontsource-variable/nunito';
import { Sim } from './sim.js';
import { ICON, BOOSTS } from './icons.js';
import { makeView, THEMES } from './gfx/view.js';
import { loadAssets } from './gfx/assets.js';
import { audio } from './audio.js';
import { league, today, resetsIn } from './league.js';
import { nameOf, randomName } from './names.js';

const $ = id => document.getElementById(id), KEY = 'actual-gameplay-v1';
const save = { level: 1, coins: 0, tech: {}, sound: false, best: 0, bestSector: 0, daily: {}, fails: 0, music: 70, sfx: 100, sense: 100, shake: true, buzz: true, gfx: 'auto', steer: 'both' };
try { // take only what makes sense, so a damaged save costs a field, never the game
  const old = JSON.parse(localStorage.getItem(KEY)) || {}, num = (v, lo, hi) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.floor(v))) : undefined;
  for (const [k, lo] of [['level', 1], ['coins', 0], ['best', 0], ['bestSector', 0], ['fails', 0]]) save[k] = num(old[k], lo, 1e12) ?? save[k];
  for (const t of Sim.TECH) { const l = num(old.tech?.[t.id], 0, t.max); if (l) save.tech[t.id] = l; }
  for (const k of ['shake', 'buzz']) if (typeof old[k] === 'boolean') save[k] = old[k];
  save.sound = old.unmuted === true; // muted unless this player turned it on
  save.music = num(old.music, 0, 100) ?? save.music; save.sfx = num(old.sfx, 0, 100) ?? save.sfx; save.sense = num(old.sense, 60, 200) ?? save.sense; if (['auto', '0', '1', '2'].includes(old.gfx)) save.gfx = old.gfx; if (['both', 'mouse', 'keys'].includes(old.steer)) save.steer = old.steer;
  if (old.daily && Number.isFinite(old.daily.score)) save.daily = { day: old.daily.day, score: old.daily.score };
  if (typeof old.key === 'string' && /^[0-9a-f-]{36}$/.test(old.key)) save.key = old.key; save.name = old.name; save.seen = old.seen && typeof old.seen === 'object' ? old.seen : {};
} catch { /* first visit, or storage blocked */ }
save.seen ??= {};
const store = () => { try { localStorage.setItem(KEY, JSON.stringify({ ...save, sound: undefined, unmuted: save.sound })); } catch { /* play on without saving */ } };
const soundUp = () => { audio.on = save.sound; audio.vol = { music: save.music / 100, sfx: save.sfx / 100 }; audio.level(); };
soundUp();
// Every loss on a level after the first adds 12% damage until it's beaten, up to 96%.
const underdog = () => Math.max(0, Math.min(8, (save.fails || 0) - 1));
const day = today, online = league(save, store); let run = null;

let view;
try {
  await Promise.race([document.fonts.load('20px "Lilita One"'), new Promise(r => setTimeout(r, 1500))]);  // signs are painted with it
  view = makeView($('view'), $('ink'), await loadAssets(f => { $('loadbar').style.width = f * 70 + '%'; }));
} catch (e) { $('load').lastElementChild.textContent = 'This game needs WebGL 2. Turn on hardware acceleration, or try another browser.'; throw e; }

let back = 'title', shownAt = 0, screen = 'title', s, wait = 0, keys = 0, acc = 0, mode = 'level', theme = 0;
const attract = () => { s = Sim.create(3, {}, Math.floor(Math.random() * 1e9)); theme = Math.floor((save.level - 1) / 2) % THEMES.length; wait = 0; view.reset(); };

function show(name) {
  if (name === 'settings') back = screen === 'settings' ? back : screen; screen = name; shownAt = performance.now();
  for (const id of ['title', 'tech', 'result', 'paused', 'cards', 'board', 'settings']) $(id).hidden = id !== name;
  $('hud').hidden = !(['game', 'paused', 'cards'].includes(name) || (name === 'settings' && back === 'paused')); fit();
  // keyboard players land on the obvious button
  if (!matchMedia('(pointer:coarse)').matches) ({ paused: $('resume'), settings: $('done'), result: $('again'), title: $('continue').hidden ? $('play') : $('continue') })[name]?.focus({ preventScroll: true }); if (name === 'game') document.activeElement?.blur();
  $('play').textContent = `Play level ${save.level}`; $('soundnote').textContent = save.sound ? 'Sound on' : 'Sound off';
  $('best').textContent = save.best ? `Best ${save.best.toLocaleString()}` : 'How far can you get?';
  $('dayscore').textContent = save.daily.day === day() ? `Today ${save.daily.score.toLocaleString()}` : 'New map today';
  $('cancoins').textContent = `${save.coins.toLocaleString()} coins`;
  const k = name === 'title' && parked(); $('continue').hidden = !k; $('play').classList.toggle('big', !k); if (k) $('continue').textContent = `Continue ${k.s.mode === 'endless' ? `sector ${k.s.sector}` : `level ${k.s.level}`}`;
  if (name === 'tech') techList();
  if (name === 'title') labels(); if (name === 'board') openBoard(); if (name === 'paused') pauseMenu(); if (name === 'settings') options();
}

const fit = () => { view.floor = !$('hud').hidden && innerWidth < 900 && !(innerHeight <= 480 && innerWidth > innerHeight) ? $('boosts').getBoundingClientRect().top : 0; };

// A run survives a phone call, a closed tab or a dead battery: it is put aside whenever the page is left, and offered on the title.
const PARK = KEY + '-run';
function park() {
  if (!s?.mine || s.over || !(['game', 'paused', 'cards'].includes(screen) || (screen === 'settings' && back === 'paused'))) return;
  if (run) return; // the daily run is one sitting, so its recording and clock stay honest
  try { localStorage.setItem(PARK, JSON.stringify({ at: Date.now(), mode, s: { ...s, fx: [], shots: [] }, rules: Sim.RULES })); } catch { /* full or blocked */ }
}
const unpark = () => { try { localStorage.removeItem(PARK); } catch { /* fine */ } };
function parked() { try { const k = JSON.parse(localStorage.getItem(PARK)); return k && k.rules === Sim.RULES && Date.now() - k.at < 3 * 864e5 && k.s?.n > 0 && Array.isArray(k.s.ents) ? k : null; } catch { return null; } }
function resumeParked() { const k = parked(); if (!k) return; audio.wake(); view.reset(); acc = wait = 0; run = null; mode = k.mode; s = k.s; s.mine = true; trayKey = ''; power = 0; theme = mode === 'level' ? Math.floor((s.level - 1) / 2) % THEMES.length : 0; show('paused'); }

// First-run coaching: one line at a time, each shown until it's done once.
function tip() {
  if (screen !== 'game' || s.mode !== 'level' || s.level > 2 || s.over) return null; const seen = save.seen, done = k => { if (!seen[k]) { seen[k] = 1; store(); } };
  if (Math.abs(s.x) > 1.2) done('steer'); if (!seen.steer && s.t > .4) return { tip: matchMedia('(pointer:coarse)').matches ? 'Drag anywhere to steer' : save.steer === 'keys' ? 'Use the left and right arrows to steer' : 'Move the mouse to steer', swipe: 1 };
  const g = s.ents.find(e => e.type === 'gate' && e.z > 0), c = s.ents.find(e => e.type === 'crate' && e.z > 0 && e.gun >= 0);
  if (c && !seen.crate && c.z < 60) { if (c.z < 3) done('crate'); return { tip: 'Break the crate for a better gun,|or take the soldiers. Not both' }; }
  if (g && !seen.gate && g.z < 46) { if (g.z < 3) done('gate'); return { tip: 'Every shot adds 1 to a gate.|Then run through the better one' }; }
  if (s.od >= 1) { if (!seen.od) return { tip: matchMedia('(pointer:coarse)').matches ? 'Overdrive is full. Tap the flame|to shoot twice as fast' : 'Overdrive is full. Press space|to shoot twice as fast' }; } if (s.odT > 0) done('od');
  return null;
}

function play(m = mode) {
  unpark();
  audio.wake(); view.reset(); acc = wait = 0; mode = m;
  // The daily run ignores tech so everyone plays the same game.
  s = m === 'level' ? Sim.create(save.level, { ...save.tech, underdog: underdog() }, save.level * 7919 + Math.floor(Math.random() * 1e6)) : m === 'daily' ? Sim.daily(day()) : Sim.create(1, save.tech, Math.floor(Math.random() * 1e9), 'endless');
  run = m === 'daily' ? online.begin() : null;
  trayKey = ''; power = 0; $('perks').replaceChildren(); s.mine = true; theme = m === 'level' ? Math.floor((save.level - 1) / 2) % THEMES.length : 0; show('game');
}

function techList() {
  $('bank').textContent = save.coins.toLocaleString(); $('techplay').textContent = `Play level ${save.level}`;
  $('techlist').innerHTML = Sim.TECH.map((t, i) => {
    if (t.after && (save.tech[t.after] || 0) < Sim.TECH.find(q => q.id === t.after).max) return '';
    const l = save.tech[t.id] || 0, full = l >= t.max, c = Sim.techCost(t, l);
    return `<li><strong>${t.name} ${l}/${t.max}</strong><span>${t.text(full ? l : l + 1)}</span><button data-buy="${i}" aria-label="${full ? `${t.name} is maxed` : `Buy ${t.name} for ${c} coins`}" ${full || c > save.coins ? 'disabled' : ''}>${full ? 'Max' : c.toLocaleString()}</button></li>`;
  }).join('');
}

// Names come from fixed lists and numbers from the server, but everything still goes in as text.
function ranks(el, b, most) {
  const item = r => { const li = document.createElement('li'); if (r.you) li.className = 'you'; for (const [c, t] of [['pos', r.rank], ['who', r.name + (r.you ? ' (you)' : '')], ['pts', r.score.toLocaleString()]]) { const x = document.createElement('span'); x.className = c; x.textContent = t; li.append(x); } return li; };
  const top = b.top.slice(0, most), rows = top.map(item); if (b.me && b.me.rank > top.length) rows.push(item({ ...b.me, you: true }));
  el.replaceChildren(...rows); if (!rows.length) el.textContent = 'Nobody has finished today’s map yet. First place is open.';
}
async function openBoard() {
  $('resets').textContent = resetsIn(); $('myname').textContent = nameOf(save.name); if (!$('ranks').children.length) $('ranks').textContent = 'Loading scores';
  try { ranks($('ranks'), await online.board(), 10); } catch (e) { $('ranks').textContent = `${e.message} You can still play.`; }
}

// --- Pause and settings ---
const bank = () => { if (s?.mine && !s.over) { save.coins += Math.round(s.coins); s.coins = 0; store(); } };
const leave = () => show(back === 'game' ? 'paused' : back);
function mute() { save.sound = !save.sound; if (save.sound && !save.music && !save.sfx) { save.music = 70; save.sfx = 100; } store(); soundUp(); audio.wake(); if (save.sound) setTimeout(() => audio.play([{ k: 'boost' }]), 80); labels(); if (screen === 'settings') options(); }
function labels() { document.querySelectorAll('.sound').forEach(b => { if (b.id === 'speaker') { b.innerHTML = save.sound ? ICON.sound : ICON.muted; b.setAttribute('aria-label', save.sound ? 'Mute sound' : 'Turn sound on'); } else b.textContent = save.sound ? 'Sound on' : 'Sound off'; b.classList.toggle('off', !save.sound); }); $('soundnote').textContent = save.sound ? 'Sound on' : 'Sound off'; }
function pauseMenu() {
  labels(); $('where').textContent = s.mode === 'endless' ? `${s.daily ? 'Daily run, sector' : 'Sector'} ${s.sector}, ${s.score.toLocaleString()} points` : `Level ${s.level}, ${Math.round(Sim.progress(s) * 100)}% done`;
  $('mine').innerHTML = `<li>${ICON.gun}<span>${Sim.GUNS[s.gun].name}</span></li>` + Object.entries(s.perks).map(([id, l]) => `<li class="${perk(id).rarity}">${ICON[id]}<span>${perk(id).name}${perk(id).max > 1 ? ' ' + l : ''}<small>${perk(id).text(l)}</small></span></li>`).join('');
}
function options() {
  labels(); $('vmusic').value = save.music; $('vsfx').value = save.sfx; $('sense').value = save.sense;
  for (const k of ['shake', 'buzz']) { $(k).textContent = save[k] ? 'On' : 'Off'; $(k).setAttribute('aria-checked', save[k]); } $('buzzrow').hidden = !navigator.vibrate || !matchMedia('(pointer:coarse)').matches;
  document.querySelectorAll('[data-steer]').forEach(b => b.setAttribute('aria-pressed', b.dataset.steer === save.steer));
  document.querySelectorAll('[data-gfx]').forEach(b => b.setAttribute('aria-pressed', b.dataset.gfx === save.gfx));
}
const applyView = () => { view.shake = save.shake && !matchMedia('(prefers-reduced-motion:reduce)').matches; view.fixed = save.gfx === 'auto' ? null : +save.gfx; };
const flip = k => { save[k] = !save[k]; store(); applyView(); options(); };
let blip = 0;
for (const [id, k] of [['vmusic', 'music'], ['vsfx', 'sfx'], ['sense', 'sense']]) $(id).addEventListener('input', e => { save[k] = +e.target.value; if (k !== 'sense' && !save.sound) { save.sound = true; labels(); } store(); soundUp(); audio.wake(); if (k === 'sfx' && performance.now() - blip > 130) { blip = performance.now(); audio.play([{ k: 'tick', n: 1 }, { k: 'shot', gun: 3 }]); } });

const perk = id => Sim.PERKS.find(p => p.id === id);
function deal() {
  $('deal').innerHTML = s.cards.map((id, i) => { const p = perk(id), l = (s.perks[id] || 0) + 1; return `<button class="${p.rarity}" data-card="${i}" style="animation-delay:${i * .08}s">${ICON[id]}<strong>${p.name}</strong><span>${p.text(l)}</span><em>${p.rarity[0].toUpperCase() + p.rarity.slice(1)}${p.max > 1 ? `, level ${l} of ${p.max}` : ''}</em></button>`; }).join('');
  $('owned').innerHTML = Object.entries(s.perks).map(([id, l]) => `<span>${perk(id).name} ${l}</span>`).join('');
  show('cards');
}

function finish() {
  const won = s.over > 0, reach = Sim.progress(s), endless = s.mode === 'endless', coins = Math.round(s.coins), lvl = s.level, rec = endless && s.score > (mode === 'daily' ? (save.daily.day === day() ? save.daily.score : 0) : save.best);
  unpark(); save.coins += coins; if (won) save.level = Math.max(save.level, lvl + 1); if (!endless) save.fails = won ? 0 : (save.fails || 0) + 1;
  if (rec && mode === 'daily') save.daily = { day: day(), score: s.score };
  if (rec && mode === 'endless') { save.best = s.score; save.bestSector = s.sector; }
  store();
  $('rtitle').textContent = won ? `Level ${lvl} cleared` : endless ? (rec ? 'New best' : `Fell in sector ${s.sector}`) : 'Squad wiped out';
  $('rtext').textContent = won ? `${s.n} soldiers made it home.` : endless ? `${s.score.toLocaleString()} points. ${mode === 'daily' ? `New map in ${resetsIn()}.` : `Best ${save.best.toLocaleString()}.`}` : `You got ${Math.round(reach * 100)}% of the way. ${underdog() ? `Underdog bonus: +${underdog() * 12}% damage next try.` : 'Coins carry over, so upgrade and go again.'}`;
  $('stats').innerHTML = [['Kills', s.kills], ['Best combo', s.best], ['Biggest squad', s.peak]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  $('rcoins').textContent = `+${coins.toLocaleString()} coins`; $('again').textContent = won ? `Play level ${save.level}` : 'Go again';
  const row = (name, f, c) => `<label class="${c}">${name}: ${f >= 1 ? 'cleared it' : Math.round(f * 100) + '%'}<div><i style="width:${Math.max(3, f * 100)}%"></i></div></label>`;
  $('race').innerHTML = endless ? '' : row('You', reach, '');
  show('result');
  // Ad Guy really plays the same level, with your tech.
  if (mode === 'daily' && run) {
    const el = $('race'), mine = run; el.textContent = 'Checking your run with the server'; run = null;
    online.finish(mine, s.score).then(r => { if (screen !== 'result') return; const ol = document.createElement('ol'); ol.className = 'ranks'; ranks(ol, r.board, 5); el.replaceChildren(ol); $('rtitle').textContent = `#${r.board.me.rank} of ${r.board.players} today`; }).catch(e => { if (screen === 'result') el.textContent = e.name === 'TimeoutError' || e instanceof TypeError ? 'The leaderboard could not be reached, so this run was not ranked.' : e.message; });
  }
  if (!endless) setTimeout(() => { $('race').innerHTML += row('Ad Guy, same level and tech', Sim.progress(Sim.run(lvl, save.tech, Sim.adGuy, lvl * 7919)), 'ad'); }, 60);
}

const boostBtn = i => `<button data-boost="${i}" aria-label="${BOOSTS[i]}, key ${i + 1}">${ICON[i]}${BOOSTS[i]}<kbd>${i + 1}</kbd><b></b></button>`;
$('boosts').innerHTML = boostBtn(0) + boostBtn(1) + `<button class="od" id="od" aria-label="Overdrive, space bar">${ICON.od}Overdrive<kbd>Space</kbd></button>` + boostBtn(2);
const boostBtns = [...document.querySelectorAll('[data-boost]')];
const set = (el, k, v) => { if (el[k] !== v) el[k] = v; };
let lastCombo = 0;

// --- Rewards: say what you got, show where it went, and light it up whenever it does something ---
const pulse = (el, k = 1.35, ms = 240) => el?.animate([{ transform: `scale(${k})`, filter: 'brightness(1.9)' }, { transform: 'scale(1)', filter: 'none' }], { duration: ms, easing: 'cubic-bezier(.2,1.6,.4,1)' });
function toast(icon, title, sub, kind = '') {
  const t = $('toast'); t.className = kind; t.innerHTML = `${icon}<div><strong></strong><span></span></div>`; t.querySelector('strong').textContent = title; t.querySelector('span').textContent = sub;
  t.getAnimations().forEach(a => a.cancel()); t.animate([{ opacity: 0, transform: 'translateY(-26px) scale(.7)' }, { opacity: 1, transform: 'translateY(0) scale(1.08)', offset: .09 }, { opacity: 1, transform: 'scale(1)', offset: .16 }, { opacity: 1, transform: 'scale(1)', offset: .86 }, { opacity: 0, transform: 'translateY(-14px) scale(.94)' }], { duration: innerWidth < 900 ? 1500 : 2300, easing: 'ease-out' });
}
function fly(icon, x, y, to, color) {
  const r = to.getBoundingClientRect(), e = document.createElement('div'), at = (a, b, k) => `translate(${a - 27}px,${b - 27}px) scale(${k})`; e.className = 'fly'; e.style.color = color; e.innerHTML = icon; document.body.append(e);
  e.animate([{ transform: at(x, y, .4) }, { transform: at(x, y - 50, 1.35), offset: .3 }, { transform: at(r.left + r.width / 2, r.top + r.height / 2, .6) }], { duration: 620, easing: 'cubic-bezier(.5,0,.6,1)' }).onfinish = () => { e.remove(); pulse(to, 1.4, 320); };
}
let trayKey = '', power = 0;
const short = v => v >= 1e6 ? (v / 1e6).toFixed(1) + 'm' : v >= 1e4 ? Math.round(v / 1e3) + 'k' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'k' : String(Math.round(v));
const chips = {}, lit = {};
function tray() { // total firepower (squad, gun, damage and fire rate together), then every perk
  const own = Object.entries(s.perks).filter(([id]) => id !== 'dmg' && id !== 'rate'), key = own.join();
  if (key !== trayKey || !chips.power) {
    const grown = own.find(([id, l]) => chips[id]?.dataset.l !== String(l))?.[0], first = !chips.power; trayKey = key;
    $('perks').innerHTML = `<div class="stat" data-chip="power" title="Firepower: damage a second">${ICON.gun}<span></span></div>` + own.map(([id, l]) => `<div class="${perk(id).rarity}" data-chip="${id}" data-l="${l}" title="${perk(id).name}: ${perk(id).text(l)}">${ICON[id]}${perk(id).max > 1 ? `<b>${l}</b>` : ''}</div>`).join('');
    for (const k in chips) delete chips[k]; for (const e of $('perks').children) chips[e.dataset.chip] = e; if (grown && !first) pulse(chips[grown], 1.7, 460);
  }
  const now = Sim.dpsOf(s) * (s.odT > 0 ? 2 : 1), t = short(now); set(chips.power.lastChild, 'textContent', t);
  if (power && now > power * 1.03) pulse(chips.power, 1.4, 380); chips.power.classList.toggle('down', now < power * .97); if (Math.abs(now / (power || 1) - 1) > .03) power = now;
}
const buzz = p => { try { if (save.buzz) navigator.vibrate?.(p); } catch { /* not a phone */ } };
function rewards(list) {
  for (const f of list) {
    if (f.k === 'proc') { const now = performance.now(); if (now - (lit[f.id] || 0) > 160) { lit[f.id] = now; pulse(chips[f.id], 1.28, 200); } }
    if (f.k === 'perk') { const p = perk(f.id); toast(ICON[f.id], p.name, p.text(s.perks[f.id]), p.rarity); buzz(30); }
    if (f.k === 'gun') { const a = Sim.GUNS[s.was ?? 0], b = Sim.GUNS[s.gun]; toast(ICON.gun, b.name, b.dps > a.dps ? `+${f.gain}% damage per soldier` : `Tuned: +${f.gain}% damage`, 'gun');  buzz([20, 30, 40]); }
    if (f.k === 'gate') { if (f.op === 'dmg' || f.op === 'rate') toast(ICON[f.op], `+${f.val}% ${f.op === 'dmg' ? 'damage' : 'fire rate'}`, f.op === 'dmg' ? 'Every shot hits harder' : 'Everyone shoots faster', 'gun'); buzz(f.good ? 35 : [60, 40, 60]); }
    if (f.k === 'boost') { const [x, y] = view.project(f.x, 1.5, -(f.z || 0)); fly(ICON[f.i], x, y, boostBtns.find(b => +b.dataset.boost === f.i), ['#e2481a', '#0d86cc', '#3459e0'][f.i]); }
    if (f.k === 'revive') toast(ICON.last, 'Trial extended', '10 soldiers came back', 'epic');
    if (f.k === 'bossdie') buzz([80, 40, 160]);
  }
}
function hud() {
  set($('lvl'), 'textContent', s.mode === 'endless' ? `Sector ${s.sector}` : `Level ${s.level}`); set($('gun'), 'textContent', s.mode === 'endless' ? s.score.toLocaleString() : Sim.GUNS[s.gun].name);
  set($('coins'), 'textContent', String(Math.round(s.coins))); $('bar').firstChild.style.width = Sim.progress(s) * 100 + '%';
  boostBtns.forEach(b => { const n = s.boosts[b.dataset.boost]; set(b.lastChild, 'textContent', String(n)); set(b, 'disabled', !n); });
  $('od').style.setProperty('--f', s.odT > 0 ? s.odT / Sim.OD_TIME : s.od); $('od').classList.toggle('full', s.od >= 1);
  const c = $('combo'); set(c, 'hidden', s.combo < 8); if (s.combo !== lastCombo) { set(c.firstChild, 'textContent', String(s.combo)); set(c.lastChild, 'textContent', Sim.mult(s) > 1 ? `kills, ×${Sim.mult(s)}` : 'kills'); if (s.combo > lastCombo && !c.hidden) c.animate([{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], 120); lastCombo = s.combo; }
  tray();
  const boss = s.ents.find(e => e.type === 'boss'); set($('bosshp'), 'hidden', !boss); $('hud').classList.toggle('bossy', !!boss);
  if (boss) { set($('bosshp').firstElementChild, 'textContent', Sim.BOSSES[boss.kind]); $('bosshp').querySelector('i').style.width = 100 * Math.max(0, boss.hp / boss.max) + '%'; }
}

let then = performance.now(), faults = 0;
// Ask for the next frame first, and never let a drawing fault end a run: the rules carry on, so the score still counts.
function frame(now) { requestAnimationFrame(frame); try { tick(now); } catch (e) { s.fx.length = 0; if (faults++ < 5) console.error(e); if (s.over && screen === 'game' && (wait += .016) > 1.7) finish(); } }
function tick(now) {
  const dt = Math.min(.1, (now - then) / 1000); then = now;
  const ad = screen === 'title' || screen === 'tech' || screen === 'board' || (screen === 'settings' && back !== 'paused'), live = ad || screen === 'game' || screen === 'result', still = !live;
  if (ad && s.mine) attract();
  if (live) {
    acc += dt * view.timeScale();
    while (acc >= Sim.DT) {
      acc -= Sim.DT;
      if (ad) Sim.adGuy(s); else if (keys) s.tx = Math.max(-5, Math.min(5, s.x + keys * 1.2));
      if (run && screen === 'game' && !s.over) Sim.record(s, run.rec); else Sim.step(s);
      if (s.cards && !ad) { acc = 0; break; }
    }
    if (s.over && (wait += dt) > (ad ? 2.2 : s.over > 0 ? 3 : 1.7)) { if (ad) attract(); else if (screen === 'game') finish(); }
  }
  if (s.mode === 'endless') theme = (s.sector - 1) % THEMES.length;
  if (!ad) rewards(s.fx); view.effects(s.fx, s); if (!ad) audio.play(s.fx); s.fx.length = 0;
  if (s.cards && screen === 'game') deal();
  audio.music(screen === 'game' ? (s.over ? -1 : s.odT > 0 || s.ents.some(e => e.type === 'boss') ? 2 : 1) : 0);
  view.draw(s, still ? 0 : dt, { attract: ad, theme, quiet: screen === 'result', alpha: still ? view.alpha : Math.min(1, acc / Sim.DT), ...tip() });
  if (screen === 'game') hud();
}

// Mouse steers directly; touch drags relative to where the finger landed.
let drag = null, byKeys = false; // steering with keys parks the mouse, so it can go and press buttons; click the road to take it back
const cv = $('view');
cv.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && save.steer !== 'keys') { byKeys = false; if (screen === 'game') s.tx = Math.max(-5, Math.min(5, view.toRoad(e.clientX))); } cv.setPointerCapture(e.pointerId); drag = { id: e.pointerId, px: e.clientX, x: s.tx }; });
cv.addEventListener('pointermove', e => {
  if (screen !== 'game') return;
  if (e.pointerType === 'mouse') { if (save.steer !== 'keys' && !byKeys) s.tx = Math.max(-5, Math.min(5, view.toRoad(e.clientX))); }
  else if (drag?.id === e.pointerId) { s.tx = drag.x + (e.clientX - drag.px) / view.scale * 1.2 * save.sense / 100; if (Math.abs(s.tx) > 5) { s.tx = Math.sign(s.tx) * 5; drag.x = s.tx; drag.px = e.clientX; } }
});
for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, () => { drag = null; });
const DIR = { ArrowLeft: -1, a: -1, A: -1, ArrowRight: 1, d: 1, D: 1 };
// Steer with one hand, use abilities with the other, whichever way round.
const ABILITY = { 1: 0, 2: 1, 3: 2, q: 0, w: 1, e: 2 };
const pause = () => { if (screen === 'game' && !s.over) { keys = 0; show('paused'); } };
// Everything the player does goes through here, so a daily run's recording misses nothing.
const act = (code, f) => { if (s.over) return; if (run) Sim.note(run.rec, code); f(); };
const boost = i => act(2000 + i, () => Sim.boost(s, i)), overdrive = () => act(2100, () => Sim.overdrive(s));
const pick = i => { if (!s.cards?.[i] || (screen === 'cards' && performance.now() - shownAt < 380)) return; // a thumb already on its way down isn't a choice
  const c = document.querySelector(`[data-card="${i}"]`), at = c?.getBoundingClientRect(), id = s.cards[i]; act(2200 + i, () => Sim.choose(s, i)); show('game'); if (at) { tray(); const to = chips[id]; if (to) fly(ICON[id], at.left + at.width / 2, at.top + at.height / 2, to, { common: '#1e5fc4', rare: '#6d35cc', epic: '#ee7a1c' }[perk(id).rarity]); } };
addEventListener('keydown', e => {
  if (e.target.matches?.('input')) { if (e.key === 'Escape') leave(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase();
  if (DIR[e.key]) { if (save.steer !== 'mouse') { keys = DIR[e.key]; byKeys = true; } }
  else if (e.key === 'm' || e.key === 'M') mute();
  else if (screen === 'cards' && '123'.includes(e.key)) pick(e.key - 1);
  else if (screen === 'game' && k in ABILITY) { if (!e.repeat) boost(ABILITY[k]); }
  else if (screen === 'game' && (k === ' ' || k === 'r')) { e.preventDefault(); if (!e.repeat) overdrive(); }
  else if (e.key === 'Escape' && screen === 'settings') leave();
  else if (e.key === 'Escape' || e.key === 'p') screen === 'paused' ? show('game') : pause();
});
addEventListener('keyup', e => { if (DIR[e.key] === keys) { keys = 0; s.tx = s.x; } });
document.addEventListener('visibilitychange', () => { if (document.hidden) { park(); pause(); audio.sleep(); } });
// If sound is on, a tap brings it back after the page was put away.
for (const t of ['touchend', 'click', 'keydown']) addEventListener(t, () => audio.wake(), { capture: true, passive: true });
addEventListener('pagehide', park);
view.onSize = () => fit();
addEventListener('blur', pause);

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.ask && !b.dataset.sure) { const was = b.textContent; b.dataset.sure = 1; b.textContent = b.dataset.ask; setTimeout(() => { delete b.dataset.sure; b.textContent = was; }, 2500); return; } // a deep run shouldn't end on one stray tap
  if (b.classList.contains('sound')) return mute();
  if (b.dataset.steer) { save.steer = b.dataset.steer; byKeys = save.steer === 'keys'; keys = 0; store(); options(); return; }
  if (b.dataset.gfx) { save.gfx = b.dataset.gfx; store(); applyView(); options(); return; }
  if (b.dataset.go) show(b.dataset.go);
  if (b.dataset.card) pick(+b.dataset.card);
  if (b.dataset.boost) { boost(+b.dataset.boost); b.blur(); }
  if (b.dataset.buy) { const t = Sim.TECH[b.dataset.buy], l = save.tech[t.id] || 0, c = Sim.techCost(t, l); if (l < t.max && c <= save.coins) { save.coins -= c; save.tech[t.id] = l + 1; store(); audio.play([{ k: 'boost' }]); techList(); } }
  const go = { continue: resumeParked, play: () => play('level'), techplay: () => play('level'), endless: () => play('endless'), daily: () => play('daily'), again: () => play(), pause, resume: () => show('game'), quit: () => { bank(); unpark(); run = null; attract(); show('title'); },
    od: () => { overdrive(); b.blur(); }, rename: () => { save.name = randomName(); store(); $('myname').textContent = nameOf(save.name); }, restart: () => { bank(); play(); }, done: () => leave(), shake: () => flip('shake'), buzz: () => { flip('buzz'); buzz(40); } }[b.id];
  go?.();
});

applyView();
await view.warm(f => { $('loadbar').style.width = 70 + f * 30 + '%'; });
attract(); show('title'); then = performance.now(); requestAnimationFrame(t => { frame(t); $('load').classList.add('gone'); window.started = true; try { sessionStorage.removeItem('agRetry'); } catch { /* fine */ } });
if (import.meta.env.DEV) window.game = { audio, boost, overdrive, pick, get run() { return run; }, get s() { return s; }, set s(v) { s = v; }, Sim, save, show, play, view, get screen() { return screen; } };
