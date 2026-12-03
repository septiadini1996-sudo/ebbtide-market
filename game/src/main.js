// EBBTIDE boot and input: owns the loop, the clock, the save game and the
// ?shot= staging hook. The sim decides, the renderer draws, the UI panels —
// this file only wires them together.
import { Sim } from './sim.js';
import { render, plotXY, W, H, TW, TH, whenSpritesReady } from './render.js';
import { UI } from './ui.js';
import { stageSeason, stageTitle, seedBestSeasons } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seedParam = Number(params.get('seed') || 42);

let sim = new Sim(seedParam);
let mode = 'title';            // 'title' | 'game'
let speed = 1;                 // 0 = paused, 1, 2
let visualT = 0;
let floaters = [];
let shotFloaters = null;
let started = false;           // a season is in progress
let endShown = false;
let saveTimer = 0;

const ui = new UI(sim, {
  onAction() { saveGame(); },
  newSeason(s) { startSeason(s); },
  continueGame() { continueGame(); },
  onDocClose() {
    if (sim.seasonOver && started) ui.showScreen('end');
    else if (mode === 'title') ui.showScreen('title');
    else ui.closeScreen();
  },
});

function setSim(next) {
  sim = next;
  ui.sim = next;
}

function startSeason(seed) {
  setSim(new Sim(seed));
  mode = 'game'; started = true; endShown = false;
  speed = 1;
  ui.closePanel();
  saveGame();
}

function continueGame() {
  const raw = localStorage.getItem('ebbtide-save');
  if (!raw) return;
  try {
    const next = new Sim(1);
    next.restore(JSON.parse(raw));
    setSim(next);
    mode = 'game'; started = true; endShown = sim.seasonOver;
    if (sim.seasonOver) ui.showScreen('end');
  } catch { /* a corrupt save starts nothing */ }
}

function saveGame() {
  if (!started || shot) return;
  try { localStorage.setItem('ebbtide-save', JSON.stringify(sim.snapshot())); } catch { /* storage full/blocked */ }
}

function recordBest() {
  const g = sim.grade();
  const rows = JSON.parse(localStorage.getItem('ebbtide-best') || '[]');
  rows.push({ net: sim.netLedger(), grade: g.letter, crowns: g.crowns });
  rows.sort((a, b) => b.net - a.net);
  localStorage.setItem('ebbtide-best', JSON.stringify(rows.slice(0, 5)));
}

// ---- floaters and toasts ------------------------------------------------------
function pushFloater(kind, x, y, text) {
  floaters.push({ kind, x, y, text, t0: visualT });
  if (floaters.length > 40) floaters.shift();
}
function toast(text) {
  const t = document.getElementById('toast');
  t.textContent = text;
  t.style.display = 'block';
  clearTimeout(toast._h);
  toast._h = setTimeout(() => { t.style.display = 'none'; }, 2600);
}
function drainEvents() {
  for (const ev of sim.events) {
    if (ev.kind === 'coin') {
      const plot = sim.plots[ev.plot];
      const { x, y } = plotXY(plot.col, plot.row);
      pushFloater('coin', x + 20, y - 118);
    } else if (ev.kind === 'loss') {
      const plot = sim.plots[ev.plot];
      const { x, y } = plotXY(plot.col, plot.row);
      pushFloater('loss', x, y - 96, `-${ev.amount} STOCK`);
    } else if (ev.kind === 'goal') {
      toast(`GOAL — ${ev.text}`);
    } else if (ev.kind === 'dock') {
      toast('⛵ THE BOAT IS IN — wholesale prices at the pier');
    }
  }
  sim.events.length = 0;
}

// ---- input ----------------------------------------------------------------------
function canvasPos(evt) {
  const r = canvas.getBoundingClientRect();
  return { x: (evt.clientX - r.left) * (W / r.width), y: (evt.clientY - r.top) * (H / r.height) };
}
canvas.addEventListener('click', (evt) => {
  if (mode !== 'game' || ui.screen) return;
  const { x, y } = canvasPos(evt);
  // the pier and boat
  if (x > 990 && x < 1256 && y > 440 && y < 600) { ui.openPanel('boat'); return; }
  // inverse iso: find the plot whose diamond holds the point
  let best = -1, bestD = 1.15;
  for (let i = 0; i < 24; i++) {
    const plot = sim.plots[i];
    const c = plotXY(plot.col, plot.row);
    const d = Math.abs(x - c.x) / (TW / 2) + Math.abs(y - (c.y + 8)) / (TH / 2);
    if (d < bestD) { bestD = d; best = i; }
  }
  if (best >= 0) {
    if (sim.plots[best].building) ui.openPanel('building', best);
    else ui.openPanel('build', best);
  }
});
document.addEventListener('keydown', (evt) => {
  if (evt.key === 'Escape') {
    if (ui.screen === 'ledger' || ui.screen === 'almanac' || ui.screen === 'help') ui.hooks.onDocClose();
    else ui.closePanel();
    return;
  }
  if (mode !== 'game') return;
  if (evt.key === ' ') { evt.preventDefault(); togglePause(); }
  else if (evt.key === '1') setSpeed(1);
  else if (evt.key === '2') setSpeed(2);
  else if (evt.key === 'l' || evt.key === 'L') ui.showScreen('ledger');
  else if (evt.key === 'a' || evt.key === 'A') ui.showScreen('almanac');
  else if (evt.key === 'c' || evt.key === 'C') ui.openPanel('crew');
});
function togglePause() {
  speed = speed === 0 ? 1 : 0;
  document.getElementById('tb-pause').textContent = speed === 0 ? '▶ PLAY' : '❚❚ PAUSE';
}
function setSpeed(s) {
  speed = s;
  document.getElementById('tb-speed').textContent = `SPEED ${s}×`;
  document.getElementById('tb-pause').textContent = '❚❚ PAUSE';
}
document.getElementById('tb-pause').addEventListener('click', togglePause);
document.getElementById('tb-speed').addEventListener('click', () => setSpeed(speed === 2 ? 1 : 2));
document.getElementById('tb-boat').addEventListener('click', () => ui.openPanel('boat'));
document.getElementById('tb-crew').addEventListener('click', () => ui.openPanel('crew'));
document.getElementById('tb-ledger').addEventListener('click', () => ui.showScreen('ledger'));
document.getElementById('tb-almanac').addEventListener('click', () => ui.showScreen('almanac'));
document.getElementById('tb-help').addEventListener('click', () => ui.showScreen('help'));
document.getElementById('tb-title').addEventListener('click', () => { mode = 'title'; ui.closePanel(); ui.showScreen('title'); });

// ---- fit the stage to the window (screenshots bypass this via body.shot) -------
function fit() {
  const stage = document.getElementById('stage');
  const s = Math.min(innerWidth / W, innerHeight / H);
  stage.style.transform = `scale(${s})`;
}
addEventListener('resize', fit);

// ---- the loop ---------------------------------------------------------------------
let lastTs = 0;
function frame(ts) {
  const dtReal = Math.min(0.05, (ts - lastTs) / 1000 || 0);
  lastTs = ts;
  visualT += dtReal;
  if (mode === 'game' && speed > 0 && !ui.screen) {
    let dt = dtReal * speed;
    while (dt > 0) {
      const stepDt = Math.min(0.1, dt);
      sim.step(stepDt);
      dt -= stepDt;
    }
    drainEvents();
    if (sim.seasonOver && !endShown) {
      endShown = true;
      recordBest();
      saveGame();
      ui.showScreen('end');
    }
    saveTimer += dtReal;
    if (saveTimer > 5) { saveTimer = 0; saveGame(); if (ui.panelKind) ui.refreshPanel(); }
  }
  floaters = floaters.filter((f) => visualT - f.t0 < 1.2);
  const active = shotFloaters || floaters;
  render(ctx, sim, { mode: mode === 'title' ? 'title' : 'game', visualT, floaters: active });
  if (!shot) requestAnimationFrame(frame);
}

// ---- boot ---------------------------------------------------------------------------
if (shot) {
  document.body.classList.add('shot');
  seedBestSeasons();
  const n = Number(shot);
  if (n === 2) {
    setSim(stageTitle(seedParam));
    mode = 'title';
    ui.showScreen('title');
  } else {
    const staged = stageSeason(seedParam);
    setSim(staged.sim);
    shotFloaters = staged.floaters;
    mode = 'game'; started = true;
    if (n === 3) ui.showScreen('ledger');
    if (n === 4) ui.showScreen('almanac');
  }
  // the one staged frame waits for the painted sprites — otherwise it
  // would catch them mid-load and fall back to the vector stalls
  whenSpritesReady().then(() => {
    render(ctx, sim, { mode: n === 2 ? 'title' : 'game', visualT: 0, floaters: shotFloaters || [] });
    window.__shotReady = true;
  });
} else {
  fit();
  setSim(stageTitle(seedParam));
  mode = 'title';
  ui.showScreen('title');
  requestAnimationFrame(frame);
}

// A small handle for headless playtests and curious players.
window.EBBTIDE = {
  get sim() { return sim; },
  ui,
  startSeason,
  setSpeed,
  plotXY,
};
