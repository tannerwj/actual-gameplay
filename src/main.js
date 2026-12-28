import '@fontsource/lilita-one';
import '@fontsource-variable/nunito';
import { Sim } from './sim.js';
import { ICON, BOOSTS } from './icons.js';
import { makeView, THEMES } from './gfx/view.js';
import { loadAssets } from './gfx/assets.js';
import { audio } from './audio.js';

const $ = id => document.getElementById(id), KEY = 'actual-gameplay-v1';
const save = { level: 1, coins: 0, tech: {}, sound: true, best: 0, bestSector: 0, daily: {} };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY))); } catch { /* first visit, or storage blocked */ }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* play on without saving */ } };
audio.on = save.sound;
const day = () => { const d = new Date(); return d.getFullYear() * 1e4 + (d.getMonth() + 1) * 100 + d.getDate(); };

let view;
try {
  await Promise.race([document.fonts.load('20px "Lilita One"'), new Promise(r => setTimeout(r, 1500))]);  // signs are painted with it
  view = makeView($('view'), $('ink'), await loadAssets(f => { $('loadbar').style.width = f * 100 + '%'; }));
} catch (e) { $('load').lastElementChild.textContent = 'This game needs WebGL 2. Turn on hardware acceleration, or try another browser.'; throw e; }

let screen = 'title', s, wait = 0, keys = 0, acc = 0, mode = 'level', theme = 0;
const attract = () => { s = Sim.create(3, {}, Math.floor(Math.random() * 1e9)); theme = Math.floor((save.level - 1) / 2) % THEMES.length; wait = 0; view.reset(); };

function show(name) {
  screen = name;
  for (const id of ['title', 'tech', 'result', 'paused', 'cards']) $(id).hidden = id !== name;
  $('hud').hidden = !['game', 'paused', 'cards'].includes(name);
  $('play').textContent = `Play level ${save.level}`; $('sound').textContent = save.sound ? 'Sound on' : 'Sound off';
  $('best').textContent = save.best ? `Best ${save.best.toLocaleString()}` : 'How far can you get?';
  $('dayscore').textContent = save.daily.day === day() ? `Today ${save.daily.score.toLocaleString()}` : 'New map today';
  $('cancoins').textContent = `${save.coins} coins`;
  if (name === 'tech') techList();
}

function play(m = mode) {
  audio.start(); view.reset(); acc = wait = 0; mode = m;
  // The daily run ignores tech so everyone plays the same game.
  s = m === 'level' ? Sim.create(save.level, save.tech, save.level * 7919 + Math.floor(Math.random() * 1e6)) : m === 'daily' ? Sim.create(1, { recruits: 8, damage: 5, rate: 3 }, day(), 'daily') : Sim.create(1, save.tech, Math.floor(Math.random() * 1e9), 'endless');
  s.mine = true; theme = m === 'level' ? Math.floor((save.level - 1) / 2) % THEMES.length : 0; show('game');
}

function techList() {
  $('bank').textContent = save.coins; $('techplay').textContent = `Play level ${save.level}`;
  $('techlist').innerHTML = Sim.TECH.map((t, i) => {
    const l = save.tech[t.id] || 0, full = l >= t.max, c = Sim.techCost(t, l);
    return `<li><strong>${t.name} ${l}/${t.max}</strong><span>${t.text(full ? l : l + 1)}</span><button data-buy="${i}" aria-label="${full ? `${t.name} is maxed` : `Buy ${t.name} for ${c} coins`}" ${full || c > save.coins ? 'disabled' : ''}>${full ? 'Max' : c}</button></li>`;
  }).join('');
}

const perk = id => Sim.PERKS.find(p => p.id === id);
function deal() {
  $('deal').innerHTML = s.cards.map((id, i) => { const p = perk(id), l = (s.perks[id] || 0) + 1; return `<button class="${p.rarity}" data-card="${i}" style="animation-delay:${i * .08}s">${ICON[id]}<strong>${p.name}</strong><span>${p.text(l)}</span><em>${p.rarity[0].toUpperCase() + p.rarity.slice(1)}${p.max > 1 ? `, level ${l} of ${p.max}` : ''}</em></button>`; }).join('');
  $('owned').innerHTML = Object.entries(s.perks).map(([id, l]) => `<span>${perk(id).name} ${l}</span>`).join('');
  show('cards');
}

function finish() {
  const won = s.over > 0, reach = Sim.progress(s), endless = s.mode === 'endless', coins = Math.round(s.coins), lvl = s.level, rec = endless && s.score > (mode === 'daily' ? (save.daily.day === day() ? save.daily.score : 0) : save.best);
  save.coins += coins; if (won) save.level = Math.max(save.level, lvl + 1);
  if (rec && mode === 'daily') save.daily = { day: day(), score: s.score };
  if (rec && mode === 'endless') { save.best = s.score; save.bestSector = s.sector; }
  store();
  $('rtitle').textContent = won ? `Level ${lvl} cleared` : endless ? (rec ? 'New best' : `Fell in sector ${s.sector}`) : 'Squad wiped out';
  $('rtext').textContent = won ? `${s.n} soldiers made it home.` : endless ? `${s.score.toLocaleString()} points. ${mode === 'daily' ? 'Same map until midnight.' : `Best ${save.best.toLocaleString()}.`}` : `You got ${Math.round(reach * 100)}% of the way. Coins carry over, so upgrade and go again.`;
  $('stats').innerHTML = [['Kills', s.kills], ['Best combo', s.best], ['Biggest squad', s.peak]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  $('rcoins').textContent = `+${coins} coins`; $('again').textContent = won ? `Play level ${save.level}` : 'Go again';
  const row = (name, f, c) => `<label class="${c}">${name}: ${f >= 1 ? 'cleared it' : Math.round(f * 100) + '%'}<div><i style="width:${Math.max(3, f * 100)}%"></i></div></label>`;
  $('race').innerHTML = endless ? '' : row('You', reach, '');
  show('result');
  // Ad Guy really plays the same level, with your tech.
  if (!endless) setTimeout(() => { $('race').innerHTML += row('Ad Guy, same level and tech', Sim.progress(Sim.run(lvl, save.tech, Sim.adGuy, lvl * 7919)), 'ad'); }, 60);
}

const boostBtn = i => `<button data-boost="${i}" aria-label="${BOOSTS[i]}, key ${i + 1}">${ICON[i]}${BOOSTS[i]}<b></b></button>`;
$('boosts').innerHTML = boostBtn(0) + boostBtn(1) + `<button class="od" id="od" aria-label="Overdrive, space bar">${ICON.od}Overdrive</button>` + boostBtn(2);
const boostBtns = [...document.querySelectorAll('[data-boost]')];
const set = (el, k, v) => { if (el[k] !== v) el[k] = v; };
let lastCombo = 0;
function hud() {
  set($('lvl'), 'textContent', s.mode === 'endless' ? `Sector ${s.sector}` : `Level ${s.level}`); set($('gun'), 'textContent', s.mode === 'endless' ? s.score.toLocaleString() : Sim.GUNS[s.gun].name);
  set($('coins'), 'textContent', String(Math.round(s.coins))); $('bar').firstChild.style.width = Sim.progress(s) * 100 + '%';
  boostBtns.forEach(b => { const n = s.boosts[b.dataset.boost]; set(b.lastChild, 'textContent', String(n)); set(b, 'disabled', !n); });
  $('od').style.setProperty('--f', s.odT > 0 ? s.odT / Sim.OD_TIME : s.od); $('od').classList.toggle('full', s.od >= 1);
  const c = $('combo'); set(c, 'hidden', s.combo < 8); if (s.combo !== lastCombo) { set(c.firstChild, 'textContent', String(s.combo)); set(c.lastChild, 'textContent', Sim.mult(s) > 1 ? `kills, ×${Sim.mult(s)}` : 'kills'); if (s.combo > lastCombo && !c.hidden) c.animate([{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], 120); lastCombo = s.combo; }
  const boss = s.ents.find(e => e.type === 'boss'); set($('bosshp'), 'hidden', !boss);
  if (boss) { set($('bosshp').firstElementChild, 'textContent', Sim.BOSSES[boss.kind]); $('bosshp').querySelector('i').style.width = 100 * Math.max(0, boss.hp / boss.max) + '%'; }
}

let then = performance.now();
function frame(now) {
  const dt = Math.min(.1, (now - then) / 1000); then = now;
  const ad = screen === 'title' || screen === 'tech', live = ad || screen === 'game' || screen === 'result', still = screen === 'paused' || screen === 'cards';
  if (ad && s.mine) attract();
  if (live) {
    acc += dt * view.timeScale();
    while (acc >= Sim.DT) {
      acc -= Sim.DT;
      if (ad) Sim.adGuy(s); else if (keys) s.tx = Math.max(-5, Math.min(5, s.x + keys * 1.2));
      Sim.step(s);
      if (s.cards && !ad) { acc = 0; break; }
    }
    if (s.over && (wait += dt) > (ad ? 2.2 : s.over > 0 ? 3 : 1.7)) { if (ad) attract(); else if (screen === 'game') finish(); }
  }
  if (s.mode === 'endless') theme = (s.sector - 1) % THEMES.length;
  view.effects(s.fx, s); if (!ad) audio.play(s.fx); s.fx.length = 0;
  if (s.cards && screen === 'game') deal();
  audio.music(screen === 'game' ? (s.over ? -1 : s.odT > 0 || s.ents.some(e => e.type === 'boss') ? 2 : 1) : 0);
  view.draw(s, still ? 0 : dt, { attract: ad, theme, quiet: screen === 'result', alpha: still ? view.alpha : Math.min(1, acc / Sim.DT) });
  if (screen === 'game') hud();
  requestAnimationFrame(frame);
}

// Mouse steers directly; touch drags relative to where the finger landed.
let drag = null;
const cv = $('view');
cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); drag = { id: e.pointerId, px: e.clientX, x: s.tx }; });
cv.addEventListener('pointermove', e => {
  if (screen !== 'game') return;
  if (e.pointerType === 'mouse') s.tx = Math.max(-5, Math.min(5, view.toRoad(e.clientX)));
  else if (drag?.id === e.pointerId) { s.tx = drag.x + (e.clientX - drag.px) / view.scale * 1.2; if (Math.abs(s.tx) > 5) { s.tx = Math.sign(s.tx) * 5; drag.x = s.tx; drag.px = e.clientX; } }
});
for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, () => { drag = null; });
const DIR = { ArrowLeft: -1, a: -1, A: -1, ArrowRight: 1, d: 1, D: 1 };
const pause = () => { if (screen === 'game' && !s.over) { keys = 0; show('paused'); } };
const pick = i => { if (!s.cards?.[i]) return; Sim.choose(s, i); show('game'); };
addEventListener('keydown', e => {
  if (DIR[e.key]) keys = DIR[e.key];
  else if (screen === 'cards' && '123'.includes(e.key)) pick(e.key - 1);
  else if (screen === 'game' && '123'.includes(e.key)) Sim.boost(s, e.key - 1);
  else if (screen === 'game' && e.key === ' ') { e.preventDefault(); Sim.overdrive(s); }
  else if (e.key === 'Escape' || e.key === 'p') screen === 'paused' ? show('game') : pause();
});
addEventListener('keyup', e => { if (DIR[e.key] === keys) { keys = 0; s.tx = s.x; } });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('blur', pause);

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.go) show(b.dataset.go);
  if (b.dataset.card) pick(+b.dataset.card);
  if (b.dataset.boost) { Sim.boost(s, +b.dataset.boost); b.blur(); }
  if (b.dataset.buy) { const t = Sim.TECH[b.dataset.buy], l = save.tech[t.id] || 0, c = Sim.techCost(t, l); if (l < t.max && c <= save.coins) { save.coins -= c; save.tech[t.id] = l + 1; store(); audio.start(); audio.play([{ k: 'boost' }]); techList(); } }
  const act = { play: () => play('level'), techplay: () => play('level'), endless: () => play('endless'), daily: () => play('daily'), again: () => play(), pause, resume: () => show('game'), quit: () => { attract(); show('title'); },
    od: () => { Sim.overdrive(s); b.blur(); }, sound: () => { save.sound = audio.on = !save.sound; store(); show('title'); } }[b.id];
  act?.();
});

attract(); show('title'); view.warm(); requestAnimationFrame(t => { frame(t); $('load').classList.add('gone'); });
if (import.meta.env.DEV) window.game = { audio, get s() { return s; }, set s(v) { s = v; }, Sim, save, show, play, view, get screen() { return screen; } };
