// EBBTIDE renderer: painted 2.5D isometric canvas. The tide line is the hero —
// plot elevation runs LOW front-left to HIGH back-right, so rising water takes
// the board diagonally and a still frame reads the whole game at a glance.
// Everything is drawn from sim state plus a visual clock; positions of crowd
// and sheen come from a fixed hash, so a staged frame is always the same.
import { TIERS, TRADE_BY_ID, ELEV_HEIGHT } from './data.js';

// Painted subjects (level-9 push, 4 Dec): the eight stalls are painted
// sprites now, keyed to transparency and drawn in place of the vector
// structures. The board, water, crowd, HUD and code effects stay
// procedural; if a sprite has not loaded yet, the vector stall draws
// instead, so the game never renders a hole.
const SPRITE_TRADES = ['pearl', 'fish', 'crab', 'spice', 'cloth', 'tea', 'salt', 'lantern'];
const SPRITES = {};
for (const t of [...SPRITE_TRADES, 'boat', 'lighthouse', 'cloud0', 'cloud1', 'cloud2', 'person0', 'person1', 'person2', 'person3', 'person4', 'person5']) {
  const img = new Image();
  img.src = `assets/${t}.png`;
  SPRITES[t] = img;
}
// target display height per trade (canvas px, tier 0), tuned so a stall
// fills its plot without swallowing its neighbours
const SPRITE_H = { pearl: 150, fish: 132, crab: 106, spice: 122, tea: 114, cloth: 116, salt: 92, lantern: 122 };
const SPRITE_TIER = [1, 1.08, 1.16];
// gate tune (v5.10): 0.92 — the painted stalls overlap the row ahead less,
// so each stall stays readable instead of the dense middle turning to mush
const SPRITE_SCALE = 0.92;

// The staged screenshots render exactly one frame at boot, so the boot
// waits on this: resolves when every sprite has loaded (or errored), or
// after 3 seconds — the vector fallback then draws instead of a hole.
export function whenSpritesReady() {
  const all = Promise.all(Object.keys(SPRITES).map((t) => new Promise((res) => {
    const img = SPRITES[t];
    if (img.complete) res();
    else { img.onload = res; img.onerror = res; }
  })));
  return Promise.race([all, new Promise((res) => setTimeout(res, 3000))]);
}

export const W = 1280, H = 800;
export const TW = 168, TH = 84;       // iso tile size
const OX = 556, OY = 208;             // grid origin (top corner of plot 0,0)
const NAVY = '#0A2E5C', DEEP = '#06254E', CYAN = '#12B5E5';
const GOLD = '#F5C61D', CREAM = '#FFF3D6', CARD = '#015590';
const ROAD = '#6486AC', ORANGE = '#F97A1E', INK = '#06254E';

export function plotXY(col, row) {
  return { x: OX + (col - row) * (TW / 2), y: OY + (col + row) * (TH / 2) };
}
export function hash2(a, b) {
  let x = (Math.imul(a + 1, 374761393) + Math.imul(b + 1, 668265263)) ^ 0x5bf03635;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
function diamond(ctx, cx, cy, w, h) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - h / 2); ctx.lineTo(cx + w / 2, cy); ctx.lineTo(cx, cy + h / 2); ctx.lineTo(cx - w / 2, cy);
  ctx.closePath();
}
function lerp(a, b, t) { return a + (b - a) * t; }
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * f)));
  return `rgb(${r},${g},${b})`;
}

// ---- scene ------------------------------------------------------------------
export function render(ctx, sim, opts = {}) {
  const mode = opts.mode || 'game';
  const vt = opts.visualT || 0;
  const water = mode === 'title' ? 0.10 : sim.water;
  const amp = Math.max(sim.amp, 0.001);
  drawSky(ctx, mode, vt);
  drawApron(ctx, sim, water, vt);
  // plots back-to-front
  const order = [...sim.plots].sort((a, b) => (a.row + a.col) - (b.row + b.col));
  for (const plot of order) drawPlot(ctx, sim, plot, water, vt, mode);
  if (mode === 'game') drawTideContours(ctx, sim);
  drawDepthHaze(ctx);
  drawBunting(ctx, sim, vt);
  drawPierAndBoat(ctx, sim, water, vt, mode);
  if (mode === 'game') {
    drawCrowd(ctx, sim, water, vt);
    drawFloaters(ctx, opts.floaters || [], vt);
    drawGrade(ctx, vt);
    drawForeground(ctx, vt);
    drawVictimCallout(ctx, sim, water);
    drawHUD(ctx, sim);
    drawEvidence(ctx, sim);
  } else {
    drawGrade(ctx, vt);
    drawForeground(ctx, vt);
  }
}

function drawForeground(ctx, vt) {
  // a lantern hanging into the top-left of the frame on its rope — a near
  // layer between the viewer and the market, so the scene has depth to
  // fall into instead of sitting flat on the card
  const sway = Math.sin(vt * 0.9) * 4;
  const lx = 118 + sway, ly = 96;
  ctx.strokeStyle = 'rgba(6,37,78,0.85)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(112, -4); ctx.quadraticCurveTo(114, 44, lx, ly - 26); ctx.stroke();
  const g = ctx.createRadialGradient(lx, ly, 4, lx, ly, 62);
  g.addColorStop(0, 'rgba(249,122,30,0.30)');
  g.addColorStop(1, 'rgba(249,122,30,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(lx, ly, 62, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = ORANGE; ctx.strokeStyle = INK; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.ellipse(lx, ly, 15, 19, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.ellipse(lx, ly, 8.5, 12, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = GOLD; ctx.strokeStyle = INK; ctx.lineWidth = 2;
  ctx.fillRect(lx - 8, ly - 24, 16, 6); ctx.strokeRect(lx - 8, ly - 24, 16, 6);
  ctx.fillRect(lx - 6, ly + 18, 12, 5); ctx.strokeRect(lx - 6, ly + 18, 12, 5);
  // light motes drifting in the dawn air over the market
  for (let i = 0; i < 26; i++) {
    const mx = 200 + hash2(i, 337) * 880, my = 170 + hash2(i, 347) * 380;
    const tw = 0.5 + 0.5 * Math.sin(vt * 1.7 + i * 2.3);
    ctx.globalAlpha = 0.10 + 0.30 * tw * hash2(i, 349);
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(mx, my, 1 + hash2(i, 353) * 1.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // foreground shore rocks at the frame's lower corners — a near, dark
  // silhouette layer that brackets the market like a diorama window,
  // foam worrying at their crowns and kelp standing off the left rock
  for (const [rx, ry, rw, rh] of [[24, 758, 44, 17], [84, 770, 30, 12], [1256, 762, 48, 19], [1198, 774, 32, 13]]) {
    ctx.fillStyle = 'rgba(6,37,78,0.88)';
    ctx.beginPath(); ctx.ellipse(rx, ry, rw, rh, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,243,214,0.75)';
    for (let d = 0; d < 4; d++) {
      ctx.beginPath();
      ctx.arc(rx - rw * 0.5 + d * rw * 0.32 + hash2(d, 557) * 5, ry - rh * 0.72, 1.6 + hash2(d, 563) * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.strokeStyle = 'rgba(31,106,66,0.85)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  for (let k = 0; k < 5; k++) {
    const kx = 104 + k * 7;
    ctx.beginPath(); ctx.moveTo(kx, 782);
    ctx.quadraticCurveTo(kx - 4 + hash2(k, 569) * 8, 762, kx - 7 + hash2(k, 571) * 14, 744 - hash2(k, 577) * 10);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

function drawDepthHaze(ctx) {
  // aerial perspective: the back of the board sits farther away, so it
  // breathes a little sky; the high ground also catches the dawn first
  const g = ctx.createLinearGradient(0, 150, 0, 390);
  g.addColorStop(0, 'rgba(217,242,251,0.15)');
  g.addColorStop(1, 'rgba(217,242,251,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 150, W, 240);
  const glow = ctx.createRadialGradient(905, 285, 20, 905, 285, 330);
  glow.addColorStop(0, 'rgba(255,205,96,0.10)');
  glow.addColorStop(1, 'rgba(255,205,96,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
}

function drawGrade(ctx, vt = 0) {
  // cloud shadows drifting over the market — the world breathes; the board
  // is a place under a sky, not objects on a card
  for (let i = 0; i < 3; i++) {
    const cx = ((hash2(i, 251) * 1500 + vt * (10 + i * 5)) % 1500) - 110;
    const cy = 240 + hash2(i, 257) * 320;
    const r = 190 + hash2(i, 263) * 150;
    const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, r);
    g.addColorStop(0, 'rgba(6,37,78,0.10)');
    g.addColorStop(1, 'rgba(6,37,78,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(cx, cy, r, r * 0.42, 0, 0, Math.PI * 2); ctx.fill();
  }
  // light shafts leaning in from the upper right — dawn through thin cloud
  ctx.save();
  ctx.translate(1080, -60); ctx.rotate(0.42);
  for (let i = 0; i < 2; i++) {
    const gx = -260 + i * 300;
    const g = ctx.createLinearGradient(gx, 0, gx + 130, 0);
    g.addColorStop(0, 'rgba(255,240,190,0)');
    g.addColorStop(0.5, 'rgba(255,240,190,0.055)');
    g.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = g; ctx.fillRect(gx, 0, 130, 900);
  }
  ctx.restore();
  // a breath of warm light from the top of the frame and a gentle
  // darkening toward the corners
  const warm = ctx.createLinearGradient(0, 0, 0, 430);
  warm.addColorStop(0, 'rgba(247,215,116,0.10)');
  warm.addColorStop(1, 'rgba(247,215,116,0)');
  ctx.fillStyle = warm; ctx.fillRect(0, 0, W, 430);
  // the market sits in a pool of its own warm light at the frame's heart
  const heart = ctx.createRadialGradient(640, 372, 40, 640, 372, 430);
  heart.addColorStop(0, 'rgba(255,205,96,0.13)');
  heart.addColorStop(1, 'rgba(255,205,96,0)');
  ctx.fillStyle = heart; ctx.fillRect(0, 0, W, H);
  // the dusk itself: low golden light raking in from the sun at the
  // right horizon, warming every right-facing surface in the frame
  const dusk = ctx.createRadialGradient(1120, 320, 30, 1120, 320, 640);
  dusk.addColorStop(0, 'rgba(255,178,84,0.13)');
  dusk.addColorStop(0.55, 'rgba(255,178,84,0.05)');
  dusk.addColorStop(1, 'rgba(255,178,84,0)');
  ctx.fillStyle = dusk; ctx.fillRect(0, 0, W, H);
  // the counter-shade: cold sea-blue breathing in from the lower left, so
  // the warm heart has something to fight — contrast is what reads as light
  const cold = ctx.createRadialGradient(120, 760, 60, 120, 760, 620);
  cold.addColorStop(0, 'rgba(18,90,180,0.10)');
  cold.addColorStop(1, 'rgba(18,90,180,0)');
  ctx.fillStyle = cold; ctx.fillRect(0, 0, W, H);
  const v = ctx.createRadialGradient(640, 320, 340, 640, 320, 940);
  v.addColorStop(0, 'rgba(6,37,78,0)');
  v.addColorStop(1, 'rgba(6,37,78,0.185)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
}

function drawSky(ctx, mode, vt = 0) {
  const g = ctx.createLinearGradient(0, 0, 0, 430);
  if (mode === 'title') { g.addColorStop(0, '#1d6fc4'); g.addColorStop(0.55, '#2E8FE8'); g.addColorStop(0.78, '#9ADCFB'); g.addColorStop(1, '#f7d774'); }
  else { g.addColorStop(0, '#1d6fc4'); g.addColorStop(0.45, '#2E8FE8'); g.addColorStop(1, '#D9F2FB'); }
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, 432);
  // the sea the flat sits in: everything under the horizon is water
  const sea = ctx.createLinearGradient(0, 300, 0, H);
  if (mode === 'title') { sea.addColorStop(0, '#3d9bd6'); sea.addColorStop(0.25, '#2E8FE8'); sea.addColorStop(1, '#0d4d80'); }
  else { sea.addColorStop(0, '#57b6ec'); sea.addColorStop(0.3, '#2E8FE8'); sea.addColorStop(1, '#10619e'); }
  ctx.fillStyle = sea; ctx.fillRect(0, 300, W, H - 300);
  // depth bands in the open water and a deepening toward the frame's foot
  for (let i = 0; i < 3; i++) {
    const by = 486 + i * 96;
    const bg = ctx.createRadialGradient(640, by, 20, 640, by, 760);
    bg.addColorStop(0, 'rgba(217,242,251,0.07)');
    bg.addColorStop(1, 'rgba(217,242,251,0)');
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.ellipse(640, by, 760, 30, 0, 0, Math.PI * 2); ctx.fill();
  }
  const deep = ctx.createLinearGradient(0, 640, 0, H);
  deep.addColorStop(0, 'rgba(6,37,78,0)');
  deep.addColorStop(1, 'rgba(6,37,78,0.20)');
  ctx.fillStyle = deep; ctx.fillRect(0, 640, W, H - 640);
  // golden-hour breath on the horizon — a wide, soft band of dawn gold
  // where sky meets sea, the light the whole scene is lit by
  const hg = ctx.createRadialGradient(640, 302, 30, 640, 302, 720);
  hg.addColorStop(0, 'rgba(247,215,116,0.20)');
  hg.addColorStop(0.6, 'rgba(247,215,116,0.07)');
  hg.addColorStop(1, 'rgba(247,215,116,0)');
  ctx.fillStyle = hg;
  ctx.beginPath(); ctx.ellipse(640, 302, 720, 130, 0, 0, Math.PI * 2); ctx.fill();
  // calm distant hills — the background stays quiet on purpose
  ctx.fillStyle = 'rgba(1,85,144,0.35)';
  ctx.beginPath();
  ctx.moveTo(0, 268);
  for (let x = 0; x <= W; x += 80) ctx.lineTo(x, 268 - 26 * Math.sin(x * 0.006 + 1.2) - 10 * Math.sin(x * 0.017));
  ctx.lineTo(W, 430); ctx.lineTo(0, 430); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(217,242,251,0.5)';
  ctx.fillRect(0, 300, W, 3);
  // distant headlands at the frame edges — low, blue, quiet silhouettes
  // that give the horizon somewhere to rest besides open water
  ctx.fillStyle = 'rgba(6,37,78,0.20)';
  ctx.beginPath(); ctx.ellipse(54, 302, 150, 24, 0, Math.PI, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(1218, 300, 170, 28, 0, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(217,242,251,0.16)';
  ctx.beginPath(); ctx.ellipse(54, 291, 92, 12, 0, Math.PI, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(1218, 288, 104, 13, 0, Math.PI, Math.PI * 2); ctx.fill();
  // two distant sails on the horizon — the world continues past the frame
  ctx.fillStyle = 'rgba(255,243,214,0.55)';
  for (const [sx, ss] of [[286, 1], [992, 0.7]]) {
    ctx.beginPath();
    ctx.moveTo(sx, 299); ctx.lineTo(sx, 299 - 17 * ss); ctx.lineTo(sx + 13 * ss, 299);
    ctx.closePath(); ctx.fill();
  }
  // the low sun itself, off the right headland — the source of the
  // golden hour that lights every roof and wave in the frame
  const sun = ctx.createRadialGradient(1085, 300, 6, 1085, 300, 330);
  sun.addColorStop(0, 'rgba(255,224,138,0.34)');
  sun.addColorStop(0.35, 'rgba(247,215,116,0.14)');
  sun.addColorStop(1, 'rgba(247,215,116,0)');
  ctx.fillStyle = sun;
  ctx.beginPath(); ctx.ellipse(1085, 300, 330, 120, 0, 0, Math.PI * 2); ctx.fill();
  // the lighthouse islet, far left on the horizon — a painted sentinel
  // with its lamp lit, riding its own rock in the open water
  const lh = SPRITES.lighthouse;
  if (lh && lh.complete && lh.naturalWidth) {
    ctx.fillStyle = 'rgba(217,242,251,0.20)';
    ctx.beginPath(); ctx.ellipse(118, 318, 86, 7, 0, 0, Math.PI * 2); ctx.fill();
    const lw = 182, lhgt = lw * lh.naturalHeight / lh.naturalWidth;
    ctx.drawImage(lh, 106 - lw / 2, 318 - lhgt, lw, lhgt);
  }
  // moon, small and calm
  ctx.fillStyle = CREAM;
  ctx.beginPath(); ctx.arc(1178, 78, 17, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(245,198,29,0.22)';
  ctx.beginPath(); ctx.arc(1178, 78, 27, 0, Math.PI * 2); ctx.fill();
  // soft dawn clouds — long, low, quiet; they dress the sky without ever
  // competing with the market below (hash-placed, identical every frame)
  for (let i = 0; i < 4; i++) {
    const cx = 140 + hash2(i, 131) * 820, cy = 52 + hash2(i, 137) * 108;
    const len = 120 + hash2(i, 139) * 150;
    for (let k = 0; k < 3; k++) {
      const ex = cx + (k - 1) * len * 0.30, ey = cy + (hash2(i, 140 + k) - 0.5) * 9;
      const g = ctx.createRadialGradient(ex, ey, 2, ex, ey, len * 0.34);
      g.addColorStop(0, 'rgba(255,251,238,0.20)');
      g.addColorStop(1, 'rgba(255,251,238,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(ex, ey, len * 0.34, len * 0.075, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  // painted cumulus overhead — real cloud volume with golden rims,
  // riding above the soft vector puffs
  const cloudSpots = [['cloud0', 300, 72, 330], ['cloud1', 700, 54, 392], ['cloud2', 1046, 78, 292]];
  for (const [name, ccx, ccy, cw] of cloudSpots) {
    const im = SPRITES[name];
    if (im && im.complete && im.naturalWidth) {
      const ch = cw * im.naturalHeight / im.naturalWidth;
      ctx.globalAlpha = 0.96;
      ctx.drawImage(im, ccx - cw / 2, ccy - ch / 2, cw, ch);
      ctx.globalAlpha = 1;
    }
  }
  // open-sea light: long wave streaks below the horizon and a broken
  // shimmer column under the moon — drawn under the island, so only the
  // visible water carries them
  ctx.strokeStyle = 'rgba(217,242,251,0.30)'; ctx.lineCap = 'round';
  for (let i = 0; i < 30; i++) {
    const sx = 30 + hash2(i, 149) * 1220, sy = 448 + hash2(i, 151) * 330;
    const len = 22 + hash2(i, 157) * 56;
    ctx.globalAlpha = 0.05 + hash2(i, 163) * 0.13;
    ctx.lineWidth = 2 + hash2(i, 167) * 1.6;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + len, sy - len * 0.06); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 6; i++) {
    const sy = 442 + i * 11 + hash2(i, 173) * 5;
    const len = 16 + hash2(i, 179) * 30;
    ctx.globalAlpha = 0.16 - i * 0.018;
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(1178 - len / 2 + (hash2(i, 181) - 0.5) * 14, sy); ctx.lineTo(1178 + len / 2 + (hash2(i, 191) - 0.5) * 14, sy); ctx.stroke();
  }
  // the glitter path climbs all the way to the horizon under the moon
  for (let i = 0; i < 5; i++) {
    const sy = 322 + i * 22 + hash2(i, 193) * 6;
    const len = 10 + hash2(i, 197) * 22;
    ctx.globalAlpha = 0.10 - i * 0.012;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(1178 - len / 2 + (hash2(i, 199) - 0.5) * 10, sy); ctx.lineTo(1178 + len / 2 + (hash2(i, 211) - 0.5) * 10, sy); ctx.stroke();
  }
  ctx.globalAlpha = 1; ctx.lineCap = 'butt';
  // sparkle field: tiny sun-glints scattered on the open water
  ctx.fillStyle = 'rgba(255,246,220,0.9)';
  for (let i = 0; i < 42; i++) {
    const sx = 20 + hash2(i, 283) * 1240, sy = 452 + hash2(i, 293) * 320;
    const tw = 0.5 + hash2(i, 307) * 0.5;
    ctx.globalAlpha = 0.10 + hash2(i, 311) * 0.30 * tw;
    ctx.beginPath(); ctx.ellipse(sx, sy, 2.6 + hash2(i, 313) * 3.4, 0.9, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // gulls — three quiet strokes of life in the upper sky
  ctx.strokeStyle = 'rgba(6,37,78,0.55)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const gx = 180 + hash2(i, 211) * 620, gy = 66 + hash2(i, 223) * 90;
    const s = 7 + hash2(i, 227) * 5, flap = Math.sin(vt * 2.2 + i * 2.4) * 2.2;
    ctx.beginPath();
    ctx.moveTo(gx - s, gy + flap); ctx.quadraticCurveTo(gx - s * 0.4, gy - 3.4, gx, gy);
    ctx.quadraticCurveTo(gx + s * 0.4, gy - 3.4, gx + s, gy + flap);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

function foamEdge(ctx, x1, y1, x2, y2, n, r, seed) {
  // a broken lip of foam dots along a waterline edge
  ctx.fillStyle = 'rgba(255,243,214,0.85)';
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    ctx.beginPath();
    ctx.arc(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, r * (0.65 + hash2(i, seed) * 0.7), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawApron(ctx, sim, water, vt) {
  // the mudflat island, sized to hug the grid — no dead apron. A dark wet
  // rim where the island meets the sea, a foam lip along the front edges,
  // and broad specular patches so the mud reads wet, never grey-cardboard.
  const cx = 640, cy = 384;
  // the island's soft reflection in the sea below its front face — the
  // water carries a dim copy of the place, broken by the deep gradient
  const refl = ctx.createRadialGradient(cx, cy + 238, 30, cx, cy + 238, 560);
  refl.addColorStop(0, 'rgba(6,37,78,0.20)');
  refl.addColorStop(0.55, 'rgba(6,37,78,0.08)');
  refl.addColorStop(1, 'rgba(6,37,78,0)');
  ctx.fillStyle = refl;
  ctx.beginPath(); ctx.ellipse(cx, cy + 238, 560, 118, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(6,37,78,0.35)';
  diamond(ctx, cx + 12, cy + 20, 1090, 528); ctx.fill();
  ctx.fillStyle = shade(ROAD, 0.52);
  diamond(ctx, cx, cy, 1090, 528); ctx.fill();
  ctx.fillStyle = '#57769c';
  diamond(ctx, cx, cy - 4, 1046, 506); ctx.fill();
  ctx.fillStyle = 'rgba(217,242,251,0.10)';
  diamond(ctx, cx, cy - 10, 1046, 506); ctx.fill();
  // specular sheen: broad soft patches of sky light on the wet mud
  for (let i = 0; i < 7; i++) {
    const sx = 240 + hash2(i, 7) * 800, sy = 300 + hash2(i, 13) * 300;
    const rx = 90 + hash2(i, 3) * 110;
    const g = ctx.createRadialGradient(sx, sy, 4, sx, sy, rx);
    g.addColorStop(0, 'rgba(217,242,251,0.13)');
    g.addColorStop(1, 'rgba(217,242,251,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(sx, sy, rx, rx * 0.36, 0, 0, Math.PI * 2); ctx.fill();
  }
  // rolling open water around the island — broad wave shading and lit
  // crests in the sea the island does not cover, so the ocean swells
  // instead of lying flat
  for (let i = 0; i < 30; i++) {
    const side = hash2(i, 571) > 0.5;
    const wx = side ? 972 + hash2(i, 577) * 268 : 24 + hash2(i, 577) * 262;
    const wy = 462 + hash2(i, 587) * 300;
    const wl = 44 + hash2(i, 593) * 74;
    ctx.strokeStyle = i % 2 ? 'rgba(6,37,78,0.10)' : 'rgba(217,242,251,0.13)';
    ctx.lineWidth = 3 + hash2(i, 599) * 3.4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(wx, wy);
    ctx.quadraticCurveTo(wx + wl * 0.5, wy - 5 - hash2(i, 601) * 5, wx + wl, wy);
    ctx.stroke();
  }
  for (let i = 0; i < 16; i++) {
    const wx = 30 + hash2(i, 607) * 1200, wy = 692 + hash2(i, 613) * 84;
    const wl = 40 + hash2(i, 617) * 66;
    ctx.strokeStyle = i % 2 ? 'rgba(6,37,78,0.09)' : 'rgba(217,242,251,0.11)';
    ctx.lineWidth = 3 + hash2(i, 619) * 3;
    ctx.beginPath();
    ctx.moveTo(wx, wy);
    ctx.quadraticCurveTo(wx + wl * 0.5, wy - 5, wx + wl, wy);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  // tonal patchwork — the mudflat is ground that has lived, in broad
  // uneven washes of its own colour, never one flat fill
  for (let i = 0; i < 9; i++) {
    const px = 190 + hash2(i, 449) * 900, py = 250 + hash2(i, 457) * 330;
    const rx = 90 + hash2(i, 461) * 170;
    ctx.fillStyle = `rgba(${i % 2 ? '38,74,116' : '146,172,200'},0.10)`;
    ctx.beginPath(); ctx.ellipse(px, py, rx, rx * 0.34, hash2(i, 463) * 0.6 - 0.3, 0, Math.PI * 2); ctx.fill();
  }
  // pebbles and shell grit scattered on the flat
  for (let i = 0; i < 70; i++) {
    const px = 150 + hash2(i, 467) * 980, py = 240 + hash2(i, 479) * 380;
    ctx.globalAlpha = 0.05 + hash2(i, 487) * 0.13;
    ctx.fillStyle = hash2(i, 491) > 0.5 ? '#FFF3D6' : '#06254E';
    ctx.beginPath(); ctx.arc(px, py, 0.8 + hash2(i, 499) * 1.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // sea-grass tufts gripping the island's front-left edge
  ctx.strokeStyle = 'rgba(47,138,84,0.75)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const t = hash2(i, 503);
    const gx = 95 + t * 545 + 16 + hash2(i, 509) * 22, gy = 384 + t * 264 - 4 + hash2(i, 511) * 10;
    for (let b = -1; b <= 1; b++) {
      ctx.beginPath(); ctx.moveTo(gx, gy);
      ctx.quadraticCurveTo(gx + b * 3, gy - 6, gx + b * 5, gy - 9 - hash2(i, 521 + b + 1) * 5);
      ctx.stroke();
    }
  }
  ctx.lineCap = 'butt';
  // wet sheen streaks on the mud
  ctx.strokeStyle = 'rgba(217,242,251,0.20)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  for (let i = 0; i < 11; i++) {
    const sx = 200 + hash2(i, 17) * 840, sy = 330 + hash2(i, 23) * 280;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 52 + hash2(i, 3) * 60, sy - 14); ctx.stroke();
  }
  ctx.lineCap = 'butt';
  // foam lip where the island meets the sea (the two front edges)
  foamEdge(ctx, cx - 545, cy, cx, cy + 264, 18, 3.8, 3);
  foamEdge(ctx, cx, cy + 264, cx + 545, cy, 18, 3.8, 5);
  // gentle ripple arcs in the sea in front of the island
  ctx.strokeStyle = 'rgba(217,242,251,0.35)'; ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    const rx0 = 600 + i * 46 + Math.sin(vt * 0.7 + i) * 3;
    ctx.globalAlpha = 0.16 - i * 0.03;
    ctx.beginPath(); ctx.ellipse(cx, cy + 26, rx0, rx0 * 0.485, 0, 0.12 * Math.PI, 0.88 * Math.PI); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // the market's lantern light, spilled on the sea in front of the island:
  // a warm pool with broken reflection dashes — the water remembers the fair
  const rg = ctx.createRadialGradient(756, 692, 8, 756, 692, 200);
  rg.addColorStop(0, 'rgba(249,150,40,0.13)');
  rg.addColorStop(1, 'rgba(249,150,40,0)');
  ctx.fillStyle = rg;
  ctx.beginPath(); ctx.ellipse(756, 692, 200, 36, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,96,0.8)'; ctx.lineCap = 'round';
  for (let i = 0; i < 14; i++) {
    const sx = 620 + hash2(i, 367) * 270, sy = 672 + hash2(i, 373) * 44;
    const len = 10 + hash2(i, 379) * 26;
    ctx.globalAlpha = 0.05 + hash2(i, 383) * 0.16;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + len, sy); ctx.stroke();
  }
  ctx.globalAlpha = 1; ctx.lineCap = 'butt';
}

function debris(ctx, idx, x, y, vt) {
  // flotsam adrift on a flooded plot: a crate, a barrel, a loose plank —
  // hash-chosen, bobbing, so a drowned plot reads as water with a past
  for (let k = 0; k < 2; k++) {
    const dx = (hash2(idx, 61 + k) - 0.5) * (TW - 58);
    const dy = (hash2(idx, 67 + k) - 0.5) * (TH - 28) + 2;
    const bob = Math.sin(vt * 2 + idx * 1.3 + k * 2.1) * 1.8;
    const kind = Math.floor(hash2(idx, 71 + k) * 3);
    ctx.save();
    ctx.translate(x + dx, y + dy + bob);
    ctx.rotate((hash2(idx, 73 + k) - 0.5) * 0.24);
    ctx.strokeStyle = INK; ctx.lineWidth = 1.3;
    if (kind === 0) {
      ctx.fillStyle = '#8a6b45';
      ctx.fillRect(-8, -5, 16, 10); ctx.strokeRect(-8, -5, 16, 10);
      ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.stroke();
    } else if (kind === 1) {
      ctx.fillStyle = '#7d6242';
      ctx.beginPath(); ctx.ellipse(0, 0, 6, 7.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-6, -2.5); ctx.lineTo(6, -2.5); ctx.moveTo(-6, 2.5); ctx.lineTo(6, 2.5); ctx.stroke();
    } else {
      ctx.fillStyle = '#a08456';
      ctx.fillRect(-13, -3, 26, 6); ctx.strokeRect(-13, -3, 26, 6);
    }
    ctx.restore();
  }
}

function drawTideContours(ctx, sim) {
  // the tide system drawn ON the board, the way a surveyor would chalk it:
  // dashed lines where the ground steps up, labelled with the height a
  // stall must beat — the front-left floods first because the ground says so
  const at = new Map(sim.plots.map((p) => [`${p.col},${p.row}`, p]));
  ctx.save();
  ctx.strokeStyle = 'rgba(255,243,214,0.55)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([6, 5]);
  const labelAt = {};
  const edge = (x1, y1, x2, y2, hi) => {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    if (!labelAt[hi]) labelAt[hi] = [(x1 + x2) / 2, (y1 + y2) / 2];
  };
  for (const p of sim.plots) {
    const { x, y } = plotXY(p.col, p.row);
    const r = at.get(`${p.col + 1},${p.row}`);
    if (r && r.elev > p.elev) edge(x + TW / 2, y, x, y + TH / 2, r.elev);
    const d = at.get(`${p.col},${p.row + 1}`);
    if (d && d.elev > p.elev) edge(x - TW / 2, y, x, y + TH / 2, d.elev);
  }
  ctx.setLineDash([]);
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const hi of [1, 2]) {
    const pt = labelAt[hi];
    if (!pt) continue;
    const txt = hi === 1 ? 'TIDE LINE · GROUND 0.45' : 'HIGH GROUND · 0.90';
    const w = ctx.measureText(txt).width + 12;
    ctx.fillStyle = 'rgba(6,37,78,0.82)';
    ctx.beginPath(); ctx.roundRect(pt[0] - w / 2, pt[1] - 24, w, 15, 4); ctx.fill();
    ctx.fillStyle = '#FFF3D6';
    ctx.fillText(txt, pt[0], pt[1] - 13);
  }
  ctx.restore();
}

function drawVictimCallout(ctx, sim, water) {
  // the frame's one story, told in a box: the front-most flooded stall,
  // what the water is doing to it, and the move that saves it — the same
  // storytelling slot EMBERFLOE's "TOO THIN" warning fills
  let victim = null;
  for (const p of sim.plots) {
    if (p.building && water > sim.threshold(p)) {
      if (!victim || (p.row + p.col) > (victim.row + victim.col)) victim = p;
    }
  }
  if (!victim) return;
  const b = victim.building;
  const trade = TRADE_BY_ID[b.trade];
  const { x, y } = plotXY(victim.col, victim.row);
  const lines = [
    `${trade.name} — FLOODED`,
    `WATER OVER ITS ${TIERS[b.tier].name}`,
    'RAISE IT BEFORE THE KING TIDE',
  ];
  ctx.save();
  ctx.font = '800 12px system-ui, sans-serif';
  const w = Math.max(...lines.map((s) => ctx.measureText(s).width)) + 22;
  const cx0 = 54, cy0 = 196, h = 62;
  ctx.strokeStyle = 'rgba(245,198,29,0.75)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(cx0 + w, cy0 + h - 8); ctx.lineTo(x - 30, y - 96); ctx.stroke();
  ctx.beginPath(); ctx.arc(x - 30, y - 96, 3, 0, Math.PI * 2); ctx.fillStyle = '#F5C61D'; ctx.fill();
  ctx.fillStyle = 'rgba(6,37,78,0.93)';
  ctx.beginPath(); ctx.roundRect(cx0, cy0, w, h, 6); ctx.fill();
  ctx.strokeStyle = '#F5C61D'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(cx0, cy0, w, h, 6); ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FF7A6B';
  ctx.fillText(lines[0], cx0 + 11, cy0 + 20);
  ctx.font = '700 10.5px system-ui, sans-serif';
  ctx.fillStyle = '#FFF3D6';
  ctx.fillText(lines[1], cx0 + 11, cy0 + 38);
  ctx.fillText(lines[2], cx0 + 11, cy0 + 53);
  ctx.restore();
}

function drawPlot(ctx, sim, plot, water, vt, mode) {
  const { x, y } = plotXY(plot.col, plot.row);
  const idx = plot.row * 6 + plot.col;
  const elevH = ELEV_HEIGHT[plot.elev];
  const flooded = mode === 'title' ? false : water > elevH + (plot.building ? TIERS[plot.building.tier].floor : 0.75);
  // how close the water stands to this plot's floor — drives the wet look
  const margin = (plot.building ? sim.threshold(plot) : elevH + 0.75) - water;
  // boardwalk underlay: a wood rim around every plot top — the plank lanes
  // between stalls that the crowd walks
  ctx.fillStyle = '#6e5638';
  diamond(ctx, x, y + 1, TW + 3, TH + 3); ctx.fill();
  // side skirt
  ctx.fillStyle = shade(ROAD, 0.62);
  ctx.beginPath();
  ctx.moveTo(x - TW / 2, y); ctx.lineTo(x, y + TH / 2); ctx.lineTo(x, y + TH / 2 + 12); ctx.lineTo(x - TW / 2, y + 12);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = shade(ROAD, 0.5);
  ctx.beginPath();
  ctx.moveTo(x + TW / 2, y); ctx.lineTo(x, y + TH / 2); ctx.lineTo(x, y + TH / 2 + 12); ctx.lineTo(x + TW / 2, y + 12);
  ctx.closePath(); ctx.fill();
  // mud top: tone by elevation (LOW = darker, wetter)
  const tone = [0.78, 0.92, 1.06][plot.elev];
  ctx.fillStyle = shade(ROAD, tone);
  diamond(ctx, x, y, TW - 4, TH - 3); ctx.fill();
  // bevelled plot edges: a lit rim where dawn catches the top faces and a
  // shaded rim where the board turns away — every tile gains a cut edge
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,243,214,0.26)';
  ctx.beginPath();
  ctx.moveTo(x - (TW - 4) / 2, y); ctx.lineTo(x, y - (TH - 3) / 2); ctx.lineTo(x + (TW - 4) / 2, y);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(6,37,78,0.20)';
  ctx.beginPath();
  ctx.moveTo(x - (TW - 4) / 2, y); ctx.lineTo(x, y + (TH - 3) / 2); ctx.lineTo(x + (TW - 4) / 2, y);
  ctx.stroke();
  if (!flooded && plot.building) {
    // worn traffic lanes polished into the mud by a season of feet —
    // two soft diagonal sheens crossing each worked plot
    ctx.strokeStyle = 'rgba(255,243,214,0.10)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - 56, y + 7); ctx.lineTo(x + 48, y - 12); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,243,214,0.07)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x - 38, y + 21); ctx.lineTo(x + 56, y + 1); ctx.stroke();
    ctx.lineCap = 'butt';
  }
  if (!flooded) {
    // wetness gradient: mud near the waterline darkens and shines
    if (mode === 'game' && margin < 0.6) {
      ctx.fillStyle = `rgba(6,37,78,${((0.6 - Math.max(0, margin)) / 0.6 * 0.22).toFixed(3)})`;
      diamond(ctx, x, y, TW - 4, TH - 3); ctx.fill();
    }
    // puddles: still sky-water pooled on the mud
    for (let k = 0; k < 2; k++) {
      const px = x + (hash2(idx, 31 + k) - 0.5) * (TW - 74);
      const py = y + (hash2(idx, 37 + k) - 0.5) * (TH - 36);
      const rx = 12 + hash2(idx, 41 + k) * 15, ry = rx * 0.3;
      const g = ctx.createRadialGradient(px, py, 1, px, py, rx);
      g.addColorStop(0, 'rgba(217,242,251,0.50)');
      g.addColorStop(0.75, 'rgba(154,220,251,0.28)');
      g.addColorStop(1, 'rgba(154,220,251,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  // sheen
  ctx.strokeStyle = 'rgba(217,242,251,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath();
  const s1 = hash2(idx, 21) * 30 - 15;
  ctx.moveTo(x - 30 + s1, y + 4); ctx.lineTo(x - 4 + s1, y - 6);
  ctx.moveTo(x + 8 - s1, y + 10); ctx.lineTo(x + 30 - s1, y + 2);
  ctx.stroke();
  // wet-sand glints: pinpoints of sky light caught in the mud grain
  if (!flooded) {
    ctx.fillStyle = 'rgba(255,246,220,0.55)';
    for (let k = 0; k < 5; k++) {
      ctx.globalAlpha = 0.05 + hash2(idx, 401 + k) * 0.10;
      ctx.beginPath();
      ctx.arc(x + (hash2(idx, 409 + k) - 0.5) * (TW - 60), y + (hash2(idx, 419 + k) - 0.5) * (TH - 30), 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // elevation pips
  for (let p = 0; p <= plot.elev; p++) {
    ctx.fillStyle = p === 0 ? 'rgba(6,37,78,0.55)' : GOLD;
    ctx.beginPath(); ctx.arc(x - TW / 2 + 14 + p * 9, y + TH / 2 - 8, 2.6, 0, Math.PI * 2); ctx.fill();
  }
  if (plot.building && !flooded) {
    // the long dawn shadow the structure throws across its own plot
    ctx.fillStyle = 'rgba(6,37,78,0.16)';
    ctx.beginPath(); ctx.ellipse(x + 20, y + 15, 62, 12, 0.12, 0, Math.PI * 2); ctx.fill();
  }
  if (plot.building) drawBuilding(ctx, plot, x, y, flooded, vt, mode);
  if (flooded) {
    // translucent water sheet: the drowned mud and boardwalk rim show
    // through at the edges, so the plot reads as flooded ground, not a tile
    const g = ctx.createLinearGradient(x, y - TH / 2, x, y + TH / 2);
    g.addColorStop(0, 'rgba(46,143,232,0.72)'); g.addColorStop(1, 'rgba(11,95,165,0.93)');
    ctx.fillStyle = g;
    diamond(ctx, x, y + 2, TW - 2, TH - 1); ctx.fill();
    // caustic light squiggles dancing on the flood sheet
    ctx.strokeStyle = 'rgba(217,242,251,0.30)'; ctx.lineWidth = 1.4;
    for (let k = 0; k < 3; k++) {
      const cy2 = y - 12 + k * 13 + (hash2(idx, 541 + k) - 0.5) * 5;
      ctx.beginPath();
      for (let s = 0; s <= 6; s++) {
        const px = x - 52 + s * 17, py = cy2 + Math.sin(s * 1.7 + idx + vt * 1.3 + k) * 2.2;
        if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    // ripple rings spreading on the sheet
    ctx.strokeStyle = 'rgba(255,243,214,0.5)';
    for (let k = 0; k < 2; k++) {
      const ph = (vt * 0.35 + hash2(idx, 51 + k) + k * 0.5) % 1;
      ctx.globalAlpha = (1 - ph) * 0.45;
      ctx.lineWidth = 1.6;
      const rr = 6 + ph * 26;
      ctx.beginPath();
      ctx.ellipse(x + (hash2(idx, 53 + k) - 0.5) * 60, y + 4 + (hash2(idx, 57 + k) - 0.5) * 16, rr, rr * 0.32, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (plot.building) {
      // the drowned stall reflected in its own flood: a soft light smear
      // and broken dashes under its base, trembling on the sheet
      const rg2 = ctx.createRadialGradient(x, y + 14, 2, x, y + 14, 46);
      rg2.addColorStop(0, 'rgba(255,243,214,0.17)');
      rg2.addColorStop(1, 'rgba(255,243,214,0)');
      ctx.fillStyle = rg2;
      ctx.beginPath(); ctx.ellipse(x, y + 14, 46, 14, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,243,214,0.55)'; ctx.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        const len = 20 + hash2(idx, 431 + k) * 22;
        ctx.globalAlpha = 0.22 - k * 0.06;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(x - len / 2 + (hash2(idx, 439 + k) - 0.5) * 8, y + 9 + k * 6);
        ctx.lineTo(x + len / 2 + (hash2(idx, 443 + k) - 0.5) * 8, y + 9 + k * 6);
        ctx.stroke();
      }
      ctx.globalAlpha = 1; ctx.lineCap = 'butt';
    }
    // foam outline on all four edges — the waterline itself
    ctx.strokeStyle = 'rgba(255,243,214,0.8)'; ctx.lineWidth = 2;
    diamond(ctx, x, y + 2, TW - 2, TH - 1); ctx.stroke();
    foamEdge(ctx, x - TW / 2 + 3, y + 2, x, y + TH / 2 + 1, 5, 3.4, idx + 7);
    foamEdge(ctx, x, y + TH / 2 + 1, x + TW / 2 - 3, y + 2, 5, 3.4, idx + 11);
    debris(ctx, idx, x, y, vt);
    if (plot.building) {
      // the water worries at the drowned stall's feet: a breathing ripple
      // ring around its base, so the building stands IN the flood
      const ph = (vt * 0.4 + hash2(idx, 269)) % 1;
      ctx.strokeStyle = 'rgba(255,243,214,0.75)'; ctx.lineWidth = 2;
      ctx.globalAlpha = (1 - ph) * 0.55;
      ctx.beginPath();
      ctx.ellipse(x, y + 8, 30 + ph * 30, (30 + ph * 30) * 0.30, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      // floating crate beside a flooded stall
      const bob = Math.sin(vt * 2 + idx) * 2;
      ctx.fillStyle = '#8a6b45'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
      ctx.fillRect(x + 26, y + 2 + bob, 15, 11); ctx.strokeRect(x + 26, y + 2 + bob, 15, 11);
    }
  }
  // the tide at the doorstep: a dry stall whose floor the water is about to
  // take — water creeps over the front of its plot, foam licks the floor
  // edge, one crate has already floated free of the deck
  if (!flooded && plot.building && mode === 'game' && margin >= 0 && margin < 0.30) {
    const g = ctx.createLinearGradient(x, y - 6, x, y + TH / 2);
    g.addColorStop(0, 'rgba(18,181,229,0)');
    g.addColorStop(1, 'rgba(18,181,229,0.62)');
    ctx.fillStyle = g;
    diamond(ctx, x, y + 3, TW - 6, TH - 4); ctx.fill();
    ctx.strokeStyle = 'rgba(255,243,214,0.95)'; ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x - TW / 2 + 6, y + 3); ctx.lineTo(x, y + TH / 2 + 2); ctx.lineTo(x + TW / 2 - 6, y + 3);
    ctx.stroke();
    foamEdge(ctx, x - TW / 2 + 6, y + 3, x, y + TH / 2 + 2, 4, 3.2, idx + 21);
    foamEdge(ctx, x, y + TH / 2 + 2, x + TW / 2 - 6, y + 3, 4, 3.2, idx + 23);
    const bob = Math.sin(vt * 2 + idx) * 1.8;
    ctx.fillStyle = '#8a6b45'; ctx.strokeStyle = INK; ctx.lineWidth = 1.4;
    ctx.fillRect(x - 54, y + 22 + bob, 14, 10); ctx.strokeRect(x - 54, y + 22 + bob, 14, 10);
    ctx.fillRect(x + 42, y + 26 - bob, 13, 9); ctx.strokeRect(x + 42, y + 26 - bob, 13, 9);
  }
  // selection / hover ring is drawn by main via overlay call
}

function legs(ctx, x, y, hPx, wHalf) {
  ctx.strokeStyle = '#5b4028'; ctx.lineWidth = 4;
  for (const dx of [-wHalf + 6, wHalf - 6]) {
    ctx.beginPath(); ctx.moveTo(x + dx, y - hPx + 8); ctx.lineTo(x + dx * 1.08, y + 8); ctx.stroke();
  }
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(x - wHalf + 6, y - hPx / 2); ctx.lineTo(x + wHalf - 6, y - hPx / 2 + 4); ctx.stroke();
}

function drawDeckProps(ctx, plot, x, py) {
  // the stall's working clutter — crate stacks, barrels, sacks — hash-placed
  // at the deck edges so every stall fills its plot and silhouettes differ
  const idx = plot.row * 6 + plot.col;
  const slots = [[-64, 12], [62, 10], [-44, 24], [46, 24]];
  const start = Math.floor(hash2(idx, 83) * slots.length);
  const n = 3 + Math.floor(hash2(idx, 87) * 2); // 3–4 props — a worked stall is a cluttered stall
  for (let k = 0; k < n; k++) {
    const [dx, dy] = slots[(start + k) % slots.length];
    const px = x + dx + (hash2(idx, 97 + k) - 0.5) * 8;
    const py2 = py + dy;
    const kind = Math.floor(hash2(idx, 101 + k) * 3);
    ctx.strokeStyle = INK; ctx.lineWidth = 1.3;
    if (kind === 0) { // crate stack
      ctx.fillStyle = '#8a6b45';
      ctx.fillRect(px - 8, py2 - 9, 16, 11); ctx.strokeRect(px - 8, py2 - 9, 16, 11);
      ctx.fillRect(px - 6, py2 - 18, 12, 9); ctx.strokeRect(px - 6, py2 - 18, 12, 9);
    } else if (kind === 1) { // barrel
      ctx.fillStyle = '#7d6242';
      ctx.beginPath(); ctx.ellipse(px, py2 - 6, 7.5, 10, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px - 7.5, py2 - 10); ctx.lineTo(px + 7.5, py2 - 10);
      ctx.moveTo(px - 7.5, py2 - 2); ctx.lineTo(px + 7.5, py2 - 2);
      ctx.stroke();
    } else { // sacks
      ctx.fillStyle = '#b0894f';
      ctx.beginPath(); ctx.ellipse(px - 5, py2 - 4, 8, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(px + 6, py2 - 3, 7, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#c9a86a';
      ctx.beginPath(); ctx.ellipse(px, py2 - 10, 6.5, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }
}

function drawSpriteFX(ctx, trade, bx, by, bw, bh, vt) {
  // lamp light: the lantern shop's string of lamps breathes warm light
  // onto the stall around it, on top of the painted glow
  if (trade === 'lantern') {
    const g = ctx.createRadialGradient(bx + bw * 0.5, by + bh * 0.44, 2, bx + bw * 0.5, by + bh * 0.44, bw * 0.46);
    g.addColorStop(0, 'rgba(249,122,30,0.22)');
    g.addColorStop(1, 'rgba(249,122,30,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(bx + bw * 0.5, by + bh * 0.44, bw * 0.46, 0, Math.PI * 2); ctx.fill();
  }
  // chimney smoke: soft grey puffs that rise, swell and fade, breathing
  // on the visual clock — the still frames catch them mid-rise
  const smokeAt = trade === 'tea' ? [0.72, 0.13] : trade === 'spice' ? [0.78, 0.05] : null;
  if (smokeAt) {
    const cx = bx + bw * smokeAt[0], cy = by + bh * smokeAt[1];
    for (let k = 0; k < 5; k++) {
      const ph = (vt * 0.10 + k / 5) % 1;
      const px = cx + Math.sin(vt * 0.8 + k * 2.2) * 3 + ph * 12;
      const py = cy - ph * 46;
      const r = 4 + ph * 12;
      const g = ctx.createRadialGradient(px, py, 1, px, py, r);
      g.addColorStop(0, `rgba(230,235,240,${(0.34 * (1 - ph)).toFixed(3)})`);
      g.addColorStop(1, 'rgba(230,235,240,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawBuilding(ctx, plot, x, y, flooded, vt, mode) {
  const b = plot.building;
  const trade = TRADE_BY_ID[b.trade];
  const tier = b.tier;
  const lift = [20, 50, 82][tier];
  const py = y - lift;                 // platform top centre
  const wHalf = 58;
  if (tier > 0) legs(ctx, x, y, lift, wHalf);
  if (tier === 2) { // tower stairs down the front
    ctx.strokeStyle = '#5b4028'; ctx.lineWidth = 3;
    ctx.beginPath();
    for (let s = 0; s < 5; s++) { const sx = x + 30 - s * 3, sy = py + 10 + s * 9; ctx.moveTo(sx, sy); ctx.lineTo(sx + 14, sy); }
    ctx.stroke();
  }
  // platform deck
  ctx.fillStyle = '#7d6242';
  diamond(ctx, x, py + 6, TW - 14, TH - 8); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 1.6;
  diamond(ctx, x, py + 6, TW - 14, TH - 8); ctx.stroke();
  // plank seams across the deck — worked timber, not a brown card
  ctx.strokeStyle = 'rgba(6,37,78,0.20)'; ctx.lineWidth = 1;
  for (let s = -1; s <= 1; s++) {
    ctx.beginPath();
    ctx.moveTo(x - 52 + s * 8, py + 6 + s * 9 - 4);
    ctx.lineTo(x + 52 + s * 8, py + 6 + s * 9 - 16);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,243,214,0.13)';
  ctx.beginPath(); ctx.moveTo(x - 58, py + 2); ctx.lineTo(x, py + 6 + (TH - 8) / 2 - 2); ctx.stroke();
  // soft shadow the structure throws on its own deck
  ctx.fillStyle = 'rgba(6,37,78,0.20)';
  ctx.beginPath(); ctx.ellipse(x, py + 12, 56, 12, 0, 0, Math.PI * 2); ctx.fill();
  if (b.trade === 'lantern') {
    // warm light pooled around the lantern shop — the hero tower blooms,
    // with a tight bright core inside the wide halo
    const hero = tier === 2;
    const r = hero ? 148 : (mode === 'title' ? 108 : 86);
    const a = hero ? 0.26 : (mode === 'title' ? 0.20 : 0.15);
    const g = ctx.createRadialGradient(x, py - 26, 4, x, py - 26, r);
    g.addColorStop(0, `rgba(249,122,30,${a})`);
    g.addColorStop(1, 'rgba(249,122,30,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, py - 26, r, 0, Math.PI * 2); ctx.fill();
    const core = ctx.createRadialGradient(x, py - 30, 2, x, py - 30, r * 0.38);
    core.addColorStop(0, 'rgba(255,214,120,0.34)');
    core.addColorStop(1, 'rgba(255,214,120,0)');
    ctx.fillStyle = core;
    ctx.beginPath(); ctx.arc(x, py - 30, r * 0.38, 0, Math.PI * 2); ctx.fill();
  }
  const top = py - 2;                  // structure base line
  const spr = SPRITES[b.trade];
  const spriteReady = spr && spr.complete && spr.naturalWidth > 0;
  if (spriteReady) {
    // the painted stall, feet on its deck — the sprite carries its own
    // clutter, so no vector props or crates are drawn over it
    const th2 = SPRITE_H[b.trade] * SPRITE_TIER[tier] * SPRITE_SCALE;
    const tw2 = th2 * (spr.naturalWidth / spr.naturalHeight);
    const bx = x - tw2 / 2, by = top + 8 - th2;
    ctx.drawImage(spr, bx, by, tw2, th2);
    drawSpriteFX(ctx, b.trade, bx, by, tw2, th2, vt);
  } else {
  ctx.save();
  ctx.translate(x, top);
  ctx.scale(1.56, 1.56);
  ctx.lineWidth = 2; ctx.strokeStyle = INK;
  const C = trade.hue;
  // one light for every structure: warm from the upper left, shade falling
  // to the lower right — clipped into each shape so flat fills gain a face
  const lightWash = (x0, y0, w, h) => {
    ctx.save(); ctx.clip();
    const g = ctx.createLinearGradient(x0, y0, x0 + w, y0 + h);
    g.addColorStop(0, 'rgba(255,246,220,0.14)');
    g.addColorStop(0.55, 'rgba(255,246,220,0)');
    g.addColorStop(1, 'rgba(6,37,78,0.16)');
    ctx.fillStyle = g; ctx.fillRect(x0, y0, w, h);
    ctx.restore();
  };
  const DX = 9, DY = 5; // the iso depth every structure now carries
  const body = (w, h, col) => {
    // side face first — the wall has thickness, the stall is a structure
    ctx.fillStyle = shade(col, 0.60);
    ctx.beginPath();
    ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2 + DX, DY); ctx.lineTo(w / 2 + DX, -h + DY); ctx.lineTo(w / 2, -h); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(-w / 2, 0); ctx.lineTo(-w / 2, -h); ctx.lineTo(w / 2, -h); ctx.lineTo(w / 2, 0); ctx.closePath();
    ctx.fill(); lightWash(-w / 2, -h, w, h); ctx.stroke();
    // dawn catching the wall's top edge — a hairline of light on every stall
    ctx.strokeStyle = 'rgba(255,246,220,0.45)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-w / 2, -h); ctx.lineTo(w / 2, -h); ctx.stroke();
    ctx.strokeStyle = INK; ctx.lineWidth = 2;
  };
  const roofTrap = (wTop, wBot, h, col) => {
    // the roof's shaded right slope — volume, not a paper cutout
    ctx.fillStyle = shade(col, 0.58);
    ctx.beginPath();
    ctx.moveTo(wBot / 2, 0); ctx.lineTo(wBot / 2 + DX, DY); ctx.lineTo(wTop / 2 + DX, -h + DY); ctx.lineTo(wTop / 2, -h); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(-wBot / 2, 0); ctx.lineTo(-wTop / 2, -h); ctx.lineTo(wTop / 2, -h); ctx.lineTo(wBot / 2, 0); ctx.closePath();
    ctx.fill(); lightWash(-wBot / 2, -h, wBot, h); ctx.stroke();
    // a thread of gold along the ridge — the trim of a prosperous stall
    ctx.strokeStyle = 'rgba(245,198,29,0.75)'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(-wTop / 2, -h); ctx.lineTo(wTop / 2, -h); ctx.stroke();
    ctx.strokeStyle = INK; ctx.lineWidth = 2;
  };
  switch (b.trade) {
    case 'fish': {
      body(56, 20, '#9ADCFB');
      ctx.fillStyle = shade(C, 0.85);
      ctx.beginPath(); ctx.moveTo(-36, -18); ctx.lineTo(0, -44); ctx.lineTo(36, -18); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(245,198,29,0.55)'; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(-36, -18); ctx.lineTo(0, -44); ctx.lineTo(36, -18); ctx.stroke();
      ctx.strokeStyle = INK; ctx.lineWidth = 2;
      // the A-frame's shadow flank
      ctx.fillStyle = shade(C, 0.68);
      ctx.beginPath(); ctx.moveTo(0, -44); ctx.lineTo(36, -18); ctx.lineTo(17, -18); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(6,37,78,0.65)'; ctx.lineWidth = 1;
      for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 11, -16); ctx.lineTo(i * 7, -2); ctx.stroke(); }
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-24, -5 - i * 4); ctx.lineTo(24, -5 - i * 4); ctx.stroke(); }
      // the morning's catch, hung silver along the front of the A-frame
      ctx.fillStyle = '#d7eefb'; ctx.lineWidth = 1;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath(); ctx.ellipse(i * 16, -11 + Math.abs(i) * 2, 3.1, 6.4, i * 0.18, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      break;
    }
    case 'crab': {
      ctx.strokeStyle = '#5b4028'; ctx.lineWidth = 3;
      for (const dx of [-30, 30]) { ctx.beginPath(); ctx.moveTo(dx, 0); ctx.lineTo(dx, -26); ctx.stroke(); }
      ctx.lineWidth = 2; ctx.strokeStyle = INK;
      roofTrap(64, 84, 13, ORANGE);
      ctx.fillStyle = '#8a6b45';
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath(); ctx.arc(i * 15, -6 + (Math.abs(i) % 2) * 3, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      break;
    }
    case 'pearl': {
      body(44, 16, '#e8f6fd');
      // the dome's shaded twin behind it — a shell with a lit side and a
      // shadow side, not a flat semicircle
      ctx.fillStyle = shade(CREAM, 0.72);
      ctx.beginPath(); ctx.arc(6, -13, 24, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = CREAM;
      ctx.beginPath(); ctx.arc(0, -16, 24, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(6,37,78,0.10)';
      ctx.beginPath(); ctx.arc(0, -16, 24, Math.PI * 0.55, Math.PI * 0.98); ctx.lineTo(0, -16); ctx.closePath(); ctx.fill();
      ctx.fillStyle = GOLD;
      ctx.beginPath(); ctx.arc(0, -44, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = shade(C, 0.8);
      ctx.fillRect(-13, -13, 26, 10); ctx.strokeRect(-13, -13, 26, 10);
      break;
    }
    case 'spice': {
      body(54, 17, '#d9c9a8');
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 ? CREAM : '#E5484D';
        ctx.beginPath();
        ctx.moveTo(-38 + i * 4, -17); ctx.lineTo(-30 + i * 9, -31); ctx.lineTo(-21 + i * 9, -31); ctx.lineTo(-26 + (i + 1) * 4, -17);
        ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = INK; ctx.beginPath(); ctx.moveTo(-40, -17); ctx.lineTo(-32, -32); ctx.lineTo(32, -32); ctx.lineTo(40, -17); ctx.stroke();
      ctx.fillStyle = '#b0894f';
      for (const dx of [-18, 0, 18]) { ctx.beginPath(); ctx.ellipse(dx, -3, 8, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      break;
    }
    case 'cloth': {
      body(50, 22, '#cbbcf2');
      roofTrap(30, 56, 10, '#5b48a3');
      ctx.lineWidth = 2.4; ctx.strokeStyle = '#5b4028';
      for (const dx of [-33, 33]) { ctx.beginPath(); ctx.moveTo(dx, 2); ctx.lineTo(dx, -46); ctx.stroke(); }
      ctx.lineWidth = 2; ctx.strokeStyle = INK;
      for (const dx of [-33, 33]) {
        ctx.fillStyle = '#7C5CD6';
        ctx.fillRect(dx - 6, -46, 12, 30); ctx.strokeRect(dx - 6, -46, 12, 30);
        ctx.fillStyle = GOLD; ctx.fillRect(dx - 6, -46, 12, 5);
      }
      break;
    }
    case 'tea': {
      body(52, 18, '#bfe3cd');
      roofTrap(40, 62, 11, '#2c7a4b');
      ctx.translate(0, -11); roofTrap(26, 44, 10, '#35945e'); ctx.translate(0, 11);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      for (let i = 0; i < 3; i++) {
        const sx = -12 + i * 12, sy = -46 - ((vt * 9 + i * 14) % 18);
        ctx.beginPath(); ctx.arc(sx, sy, 4.5 + i, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'salt': {
      for (const [dx, w, h] of [[-20, 30, 22], [4, 36, 28], [24, 24, 16]]) {
        // shadow face on the pile's right flank
        ctx.fillStyle = '#c3d9e8';
        ctx.beginPath(); ctx.moveTo(dx, -h); ctx.lineTo(dx + w / 2, 0); ctx.lineTo(dx + w / 4, 0); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#f4fbfe';
        ctx.beginPath(); ctx.moveTo(dx - w / 2, 0); ctx.lineTo(dx, -h); ctx.lineTo(dx + w / 2, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(245,198,29,0.8)';
      for (let i = 0; i < 4; i++) { const sx = -22 + hash2(i, plot.col * 9 + plot.row) * 48; ctx.fillRect(sx, -8 - hash2(i, 4) * 16, 2, 2); }
      break;
    }
    case 'lantern': {
      const hero = tier === 2;
      body(50, 19, '#123f74');
      roofTrap(38, 62, 12, NAVY);
      ctx.translate(0, -12); roofTrap(24, 42, 10, '#0d3260'); ctx.translate(0, 12);
      // string of lanterns across the front — the hero glows
      ctx.strokeStyle = 'rgba(6,37,78,0.8)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-34, -20); ctx.quadraticCurveTo(0, -12, 34, -20); ctx.stroke();
      const n = hero ? 6 : 4;
      for (let i = 0; i < n; i++) {
        const lx = -30 + (60 / (n - 1)) * i;
        const ly = -17 + Math.sin((i / (n - 1)) * Math.PI) * 4 + Math.sin(vt * 2 + i) * 0.8;
        if (hero || mode === 'title') {
          ctx.fillStyle = 'rgba(249,122,30,0.30)';
          ctx.beginPath(); ctx.arc(lx, ly, 10, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = ORANGE;
        ctx.beginPath(); ctx.ellipse(lx, ly, 4.6, 5.8, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = GOLD; ctx.fillRect(lx - 2.5, ly - 7.5, 5, 2.4);
      }
      break;
    }
  }
  // lamplit windows on the walled stalls — the market is awake and warm
  if (['fish', 'cloth', 'tea', 'lantern'].includes(b.trade)) {
    ctx.fillStyle = 'rgba(255,205,96,0.26)';
    for (const wx of [-13, 9]) { ctx.beginPath(); ctx.arc(wx + 2.5, -10, 6.5, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#ffd98a'; ctx.strokeStyle = 'rgba(6,37,78,0.7)'; ctx.lineWidth = 1;
    for (const wx of [-13, 9]) { ctx.fillRect(wx, -13.5, 5, 7); ctx.strokeRect(wx, -13.5, 5, 7); }
  }
  // a hanging trade sign over the front of every built stall — a small
  // navy plaque with a gold initial, the mark of a named shop, not a prop
  if (b.trade !== 'salt') {
    ctx.strokeStyle = 'rgba(6,37,78,0.70)'; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-7, -2); ctx.lineTo(-6, 3);
    ctx.moveTo(7, -2); ctx.lineTo(6, 3);
    ctx.stroke();
    ctx.fillStyle = '#7d6242';
    ctx.strokeStyle = INK; ctx.lineWidth = 1;
    ctx.fillRect(-10.5, 3, 21, 11); ctx.strokeRect(-10.5, 3, 21, 11);
    ctx.fillStyle = CREAM;
    ctx.font = 'bold 8px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(trade.name.trim()[0], 0, 8.8);
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();
  } // end vector fallback — painted stalls skip props and crates
  if (!spriteReady) drawDeckProps(ctx, plot, x, py);
  // stock crates on the platform edge
  if (!spriteReady && b.stock > 0) {
    const n = Math.min(4, 1 + Math.floor(b.stock / 12));
    ctx.fillStyle = '#8a6b45'; ctx.strokeStyle = INK; ctx.lineWidth = 1.2;
    for (let i = 0; i < n; i++) { ctx.fillRect(x - 56 + i * 12, py - 5, 11, 9); ctx.strokeRect(x - 56 + i * 12, py - 5, 11, 9); }
  }
  // name tag under hero-tier buildings keeps the board readable
  if (tier === 2) {
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(6,37,78,0.85)';
    const label = trade.name;
    const wpx = ctx.measureText(label).width + 10;
    ctx.fillRect(x - wpx / 2, y + TH / 2 + 14, wpx, 14);
    ctx.fillStyle = CREAM;
    ctx.fillText(label, x, y + TH / 2 + 24.5);
  }
}

const PENNANTS = ['#F5C61D', '#F97A1E', '#FFF3D6', '#12B5E5', '#E5484D'];
function drawBunting(ctx, sim, vt) {
  // festival pennant strings between neighbouring stall roofs — the market
  // is dressed for the fair, not a row of objects on a board. Anchored to
  // each stall's real platform height; sway comes from the visual clock.
  const byKey = new Map(sim.plots.map((p) => [`${p.col},${p.row}`, p]));
  for (const p of sim.plots) {
    if (!p.building) continue;
    const q = byKey.get(`${p.col + 1},${p.row}`);
    if (!q || !q.building) continue;
    const a = plotXY(p.col, p.row), b = plotXY(q.col, q.row);
    const ay = a.y - [20, 50, 82][p.building.tier] - 52;
    const by = b.y - [20, 50, 82][q.building.tier] - 52;
    const idx = p.row * 6 + p.col;
    const sag = 13 + hash2(idx, 233) * 6;
    const sway = Math.sin(vt * 1.6 + idx) * 1.6;
    const mx = (a.x + b.x) / 2, my = (ay + by) / 2 + sag + sway;
    ctx.strokeStyle = 'rgba(6,37,78,0.65)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(a.x + 26, ay); ctx.quadraticCurveTo(mx, my, b.x - 26, by); ctx.stroke();
    const n = 6;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const px = (1 - t) * (1 - t) * (a.x + 26) + 2 * (1 - t) * t * mx + t * t * (b.x - 26);
      const py = (1 - t) * (1 - t) * ay + 2 * (1 - t) * t * my + t * t * by;
      const flutter = Math.sin(vt * 3 + idx * 2 + i * 1.3) * 1.3;
      ctx.fillStyle = PENNANTS[Math.floor(hash2(idx, 239 + i) * PENNANTS.length)];
      ctx.strokeStyle = 'rgba(6,37,78,0.55)'; ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(px - 5, py); ctx.lineTo(px + 5, py); ctx.lineTo(px + flutter, py + 11);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }
}

function drawPierAndBoat(ctx, sim, water, vt, mode) {
  // pier off the right edge, joined to the island by a plank gangway; the
  // boat floats with the tide or rides at anchor off the pier
  const pierY = 512;
  ctx.fillStyle = '#7d6242'; ctx.strokeStyle = INK; ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(934, 492); ctx.lineTo(1006, 504); ctx.lineTo(1006, 519); ctx.lineTo(934, 509);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#7d6242'; ctx.lineWidth = 1.6;
  ctx.fillRect(1002, pierY, 238, 15); ctx.strokeRect(1002, pierY, 238, 15);
  ctx.strokeStyle = '#5b4028'; ctx.lineWidth = 4;
  for (const dx of [1022, 1096, 1170, 1224]) { ctx.beginPath(); ctx.moveTo(dx, pierY + 13); ctx.lineTo(dx, pierY + 42); ctx.stroke(); }
  // cargo waiting on the pier: crates, a barrel, a coil of rope
  ctx.fillStyle = '#8a6b45'; ctx.strokeStyle = INK; ctx.lineWidth = 1.3;
  ctx.fillRect(1030, pierY - 13, 17, 13); ctx.strokeRect(1030, pierY - 13, 17, 13);
  ctx.fillRect(1034, pierY - 24, 13, 11); ctx.strokeRect(1034, pierY - 24, 13, 11);
  ctx.fillStyle = '#7d6242';
  ctx.beginPath(); ctx.ellipse(1072, pierY - 7, 8, 10, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#a08456'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(1206, pierY + 6, 9, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(1206, pierY + 6, 5, 0, Math.PI * 2); ctx.stroke();
  const inPort = mode === 'title' ? false : sim.boatIn;
  const bx = 1124, by = inPort ? pierY - 18 - water * 7 : pierY + 64;
  ctx.save();
  ctx.translate(bx, by + Math.sin(vt * 1.3) * 1.6);
  if (!inPort) ctx.rotate(-0.045);
  if (inPort) { // wake
    ctx.strokeStyle = 'rgba(255,243,214,0.75)'; ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.arc(-84 - i * 16, 18 + Math.sin(vt * 2 + i) * 1.5, 10 + i * 8, 0.3, Math.PI - 0.6); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,243,214,0.5)';
    ctx.beginPath(); ctx.moveTo(-88, 22); ctx.lineTo(-152, 33 + Math.sin(vt * 1.6) * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-84, 27); ctx.lineTo(-134, 42 + Math.cos(vt * 1.4) * 2); ctx.stroke();
  } else {
    // foam worrying at the hull where she rides
    ctx.strokeStyle = 'rgba(255,243,214,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 20, 94, 8, 0, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,243,214,0.35)';
    ctx.beginPath(); ctx.ellipse(0, 24, 116, 10, 0, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
  }
  // the painted boat herself — planked hull, cream sail, cargo aboard
  const boat = SPRITES.boat;
  if (boat && boat.complete && boat.naturalWidth) {
    const bw = 198, bh = bw * boat.naturalHeight / boat.naturalWidth;
    ctx.drawImage(boat, -bw / 2, 16 - bh * 0.86, bw, bh);
  } else {
    ctx.fillStyle = '#5b4028'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-62, 0); ctx.lineTo(58, 0); ctx.lineTo(42, 20); ctx.lineTo(-44, 20); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = NAVY; ctx.fillRect(-62, -7, 120, 8); ctx.strokeRect(-62, -7, 120, 8);
    ctx.strokeStyle = '#5b4028'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(4, -7); ctx.lineTo(4, -58); ctx.stroke();
    ctx.fillStyle = CREAM; ctx.strokeStyle = INK; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(8, -56); ctx.lineTo(8, -12); ctx.lineTo(38, -12); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
  if (inPort) {
    ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = GOLD;
    ctx.fillText('BOAT IN — BUY STOCK', bx, pierY - 100);
  }
}

const FIGURE_COLS = ['#E5484D', '#F5C61D', '#3FA46A', '#FFF3D6', '#F97A1E', '#7C5CD6', '#12B5E5', '#e8a2b4'];
const PERSON_HF = [1, 1, 0.98, 0.97, 0.7, 1.02];
function figure(ctx, x, y, s, variant, bob) {
  // a soft contact shadow grounds every figure on the deck
  ctx.fillStyle = 'rgba(6,37,78,0.20)';
  ctx.beginPath(); ctx.ellipse(x, y + 2.5, 5.4 * s, 2 * s, 0, 0, Math.PI * 2); ctx.fill();
  // painted market folk — six neighbours with faces, clothes and cargo
  const img = SPRITES['person' + (variant % 6)];
  if (img && img.complete && img.naturalWidth) {
    const h = 26.5 * s * (PERSON_HF[variant % 6] || 1);
    const w = h * img.naturalWidth / img.naturalHeight;
    ctx.drawImage(img, x - w / 2, y - h + bob, w, h);
    return;
  }
  ctx.fillStyle = FIGURE_COLS[variant % FIGURE_COLS.length];
  ctx.strokeStyle = INK; ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(x, y - 7 * s + bob, 3.6 * s, 5.4 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#eec39a';
  ctx.beginPath(); ctx.arc(x, y - 14.6 * s + bob, 2.9 * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
}

function drawCrowd(ctx, sim, water, vt) {
  const total = sim.crowdNow();
  const dryOwned = sim.plots.filter((p) => p.building && !sim.plotFlooded(p));
  if (dryOwned.length && total > 0) {
    const per = Math.max(2, Math.min(12, Math.round(total / dryOwned.length)));
    for (const plot of dryOwned) {
      const { x, y } = plotXY(plot.col, plot.row);
      const idx = plot.row * 6 + plot.col;
      for (let i = 0; i < per; i++) {
        const fx = x + (hash2(idx, i * 3 + 1) - 0.5) * 124;
        const fy = y + 16 + hash2(idx, i * 5 + 2) * 30;
        const bob = Math.sin(vt * 3 + i * 1.7 + idx) * 1.1;
        figure(ctx, fx, fy, 1.35, Math.floor(hash2(idx, i + 40) * 6), bob);
        // every fifth shopper carries a hand-lantern through the fair
        if (i % 5 === 2) {
          ctx.fillStyle = 'rgba(249,150,40,0.30)';
          ctx.beginPath(); ctx.arc(fx + 6, fy - 9 + bob, 7, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ffd98a'; ctx.strokeStyle = 'rgba(6,37,78,0.7)'; ctx.lineWidth = 0.8;
          ctx.beginPath(); ctx.arc(fx + 6, fy - 9 + bob, 2.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
      }
    }
  }
  // the porter at work: mid-rescue on a drowned stall, or — when the tide
  // is only licking a doorstep — carrying that stall's stock up to the pile
  // he is building on high ground beside it
  if (sim.crew.has('porter')) {
    let target = sim.plots.filter((p) => p.building && sim.plotFlooded(p))[0];
    if (!target) {
      target = sim.plots
        .filter((p) => p.building && !sim.plotFlooded(p) && sim.threshold(p) - sim.water >= 0 && sim.threshold(p) - sim.water < 0.30)
        .sort((a, z) => sim.threshold(a) - sim.threshold(z))[0];
    }
    if (target) {
      const { x, y } = plotXY(target.col, target.row);
      figure(ctx, x + 34, y + 24, 1.55, 2, Math.sin(vt * 4) * 1.4);
      ctx.fillStyle = '#8a6b45'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
      ctx.fillRect(x + 43, y + 6, 16, 12); ctx.strokeRect(x + 43, y + 6, 16, 12);
      // the rescued pile, stacked on the dry side
      ctx.fillRect(x + 62, y + 26, 17, 12); ctx.strokeRect(x + 62, y + 26, 17, 12);
      ctx.fillRect(x + 64, y + 14, 15, 12); ctx.strokeRect(x + 64, y + 14, 15, 12);
      ctx.fillRect(x + 82, y + 27, 15, 11); ctx.strokeRect(x + 82, y + 27, 15, 11);
    }
  }
}

function drawFloaters(ctx, floaters, vt) {
  ctx.textAlign = 'center';
  for (const f of floaters) {
    const age = vt - f.t0;
    if (age < 0 || age > 1.15) continue;
    const rise = age * 26, alpha = 1 - age / 1.15;
    ctx.globalAlpha = alpha;
    if (f.kind === 'coin') {
      ctx.fillStyle = 'rgba(245,198,29,0.30)';
      ctx.beginPath(); ctx.arc(f.x, f.y - rise, 11.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = GOLD; ctx.strokeStyle = INK; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(f.x, f.y - rise, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#b8860b';
      ctx.beginPath(); ctx.arc(f.x, f.y - rise, 4.6, 0.6, 4.4); ctx.stroke();
    } else {
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillStyle = f.kind === 'loss' ? '#ff9d8a' : GOLD;
      ctx.strokeStyle = 'rgba(6,37,78,0.9)'; ctx.lineWidth = 3;
      ctx.strokeText(f.text, f.x, f.y - rise);
      ctx.fillText(f.text, f.x, f.y - rise);
    }
    ctx.globalAlpha = 1;
  }
}

function shellIcon(ctx, x, y, s) {
  ctx.fillStyle = GOLD; ctx.strokeStyle = INK; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(x, y, 7 * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#b8860b'; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.arc(x, y, 4 * s, 0.7, 4.6); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, 1.8 * s, 0.7, 4.6); ctx.stroke();
}

export function fmtClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function drawHUD(ctx, sim) {
  ctx.fillStyle = DEEP;
  ctx.fillRect(0, 0, W, 54);
  ctx.fillStyle = GOLD; ctx.fillRect(0, 54, W, 2);
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  shellIcon(ctx, 30, 27, 1.15);
  ctx.font = 'bold 22px system-ui, sans-serif'; ctx.fillStyle = GOLD;
  ctx.fillText(`${Math.floor(sim.shells).toLocaleString('en-US')}`, 46, 28);
  ctx.font = 'bold 17px system-ui, sans-serif'; ctx.fillStyle = CREAM;
  ctx.fillText(`DAY ${sim.day}/28`, 190, 28);
  const pct = Math.round((sim.water / sim.amp) * 100);
  ctx.fillText(`TIDE ${sim.rising ? '▸ RISING' : '▾ FALLING'} ${pct}%`, 320, 28);
  // tide gauge
  ctx.fillStyle = 'rgba(255,243,214,0.25)'; ctx.fillRect(560, 18, 130, 18);
  ctx.fillStyle = CYAN; ctx.fillRect(560, 18, 130 * (sim.water / 2.35), 18);
  ctx.strokeStyle = CREAM; ctx.lineWidth = 1; ctx.strokeRect(560, 18, 130, 18);
  const toPeak = sim.rising ? (0.5 - sim.cycleP) * 45 : (1 - sim.cycleP) * 45;
  ctx.fillStyle = CREAM;
  ctx.fillText(sim.rising ? `FLOOD IN ${fmtClock(toPeak)}` : `EBB IN ${fmtClock(toPeak)}`, 712, 28);
  ctx.fillText(`MOON ${sim.phase.glyph} ${sim.phase.name}`, 880, 28);
  ctx.fillStyle = sim.reputation >= 60 ? '#7be2a0' : '#ff9d8a';
  ctx.fillText(`REP ${Math.floor(sim.reputation)}`, 1152, 28);
  ctx.textBaseline = 'alphabetic';
}

function drawEvidence(ctx, sim) {
  ctx.fillStyle = DEEP;
  ctx.fillRect(0, H - 36, W, 36);
  ctx.fillStyle = GOLD; ctx.fillRect(0, H - 38, W, 2);
  const flooded = 24 - sim.dryCount;
  const net = Math.round(sim.netLedger());
  const thisTide = Math.round(sim.shells - sim.cycleStartShells);
  ctx.font = 'bold 16px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = CREAM;
  ctx.fillText(`DRY ${sim.dryCount} · FLOODED ${flooded} · STOCK ${sim.totalStock} · CROWD ${sim.crowdNow()} · THIS TIDE ${thisTide >= 0 ? '+' : ''}${thisTide.toLocaleString('en-US')} · NET LEDGER ${net >= 0 ? '+' : ''}${net.toLocaleString('en-US')} · GOALS ${sim.goalsDone.size}/20`, 18, H - 18);
  ctx.textBaseline = 'alphabetic';
}
