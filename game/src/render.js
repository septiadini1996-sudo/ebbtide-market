// EBBTIDE renderer: painted 2.5D isometric canvas. The tide line is the hero —
// plot elevation runs LOW front-left to HIGH back-right, so rising water takes
// the board diagonally and a still frame reads the whole game at a glance.
// Everything is drawn from sim state plus a visual clock; positions of crowd
// and sheen come from a fixed hash, so a staged frame is always the same.
import { TIERS, TRADE_BY_ID, ELEV_HEIGHT } from './data.js';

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
  drawSky(ctx, mode);
  drawApron(ctx, sim, water, vt);
  // plots back-to-front
  const order = [...sim.plots].sort((a, b) => (a.row + a.col) - (b.row + b.col));
  for (const plot of order) drawPlot(ctx, sim, plot, water, vt, mode);
  drawPierAndBoat(ctx, sim, water, vt, mode);
  if (mode === 'game') {
    drawCrowd(ctx, sim, water, vt);
    drawFloaters(ctx, opts.floaters || [], vt);
    drawHUD(ctx, sim);
    drawEvidence(ctx, sim);
  }
}

function drawSky(ctx, mode) {
  const g = ctx.createLinearGradient(0, 0, 0, 430);
  if (mode === 'title') { g.addColorStop(0, '#2E8FE8'); g.addColorStop(0.78, '#9ADCFB'); g.addColorStop(1, '#f7d774'); }
  else { g.addColorStop(0, '#2E8FE8'); g.addColorStop(1, '#D9F2FB'); }
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, 432);
  // the sea the flat sits in: everything under the horizon is water
  const sea = ctx.createLinearGradient(0, 300, 0, H);
  if (mode === 'title') { sea.addColorStop(0, '#3d9bd6'); sea.addColorStop(0.25, '#2E8FE8'); sea.addColorStop(1, '#0d4d80'); }
  else { sea.addColorStop(0, '#57b6ec'); sea.addColorStop(0.3, '#2E8FE8'); sea.addColorStop(1, '#10619e'); }
  ctx.fillStyle = sea; ctx.fillRect(0, 300, W, H - 300);
  // calm distant hills — the background stays quiet on purpose
  ctx.fillStyle = 'rgba(1,85,144,0.35)';
  ctx.beginPath();
  ctx.moveTo(0, 268);
  for (let x = 0; x <= W; x += 80) ctx.lineTo(x, 268 - 26 * Math.sin(x * 0.006 + 1.2) - 10 * Math.sin(x * 0.017));
  ctx.lineTo(W, 430); ctx.lineTo(0, 430); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(217,242,251,0.5)';
  ctx.fillRect(0, 300, W, 3);
  // moon, small and calm
  ctx.fillStyle = CREAM;
  ctx.beginPath(); ctx.arc(1178, 78, 17, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(245,198,29,0.22)';
  ctx.beginPath(); ctx.arc(1178, 78, 27, 0, Math.PI * 2); ctx.fill();
}

function drawApron(ctx, sim, water, vt) {
  // the mudflat apron: one big diamond under the grid. The tide line itself
  // is drawn plot by plot (flooded tops) — the apron only grounds the flat.
  const cx = 648, cy = 436;
  ctx.fillStyle = 'rgba(6,37,78,0.35)';
  diamond(ctx, cx + 12, cy + 18, 1340, 620); ctx.fill();
  ctx.fillStyle = '#57769c';
  diamond(ctx, cx, cy, 1340, 620); ctx.fill();
  ctx.fillStyle = 'rgba(217,242,251,0.10)';
  diamond(ctx, cx, cy - 8, 1340, 620); ctx.fill();
  // wet sheen streaks on the mud
  ctx.strokeStyle = 'rgba(217,242,251,0.20)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const sx = 180 + hash2(i, 7) * 880, sy = 480 + hash2(i, 13) * 220;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 52 + hash2(i, 3) * 60, sy - 14); ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

function drawPlot(ctx, sim, plot, water, vt, mode) {
  const { x, y } = plotXY(plot.col, plot.row);
  const idx = plot.row * 6 + plot.col;
  const elevH = ELEV_HEIGHT[plot.elev];
  const flooded = mode === 'title' ? false : water > elevH + (plot.building ? TIERS[plot.building.tier].floor : 0.75);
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
  // sheen
  ctx.strokeStyle = 'rgba(217,242,251,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath();
  const s1 = hash2(idx, 21) * 30 - 15;
  ctx.moveTo(x - 30 + s1, y + 4); ctx.lineTo(x - 4 + s1, y - 6);
  ctx.moveTo(x + 8 - s1, y + 10); ctx.lineTo(x + 30 - s1, y + 2);
  ctx.stroke();
  // elevation pips
  for (let p = 0; p <= plot.elev; p++) {
    ctx.fillStyle = p === 0 ? 'rgba(6,37,78,0.55)' : GOLD;
    ctx.beginPath(); ctx.arc(x - TW / 2 + 14 + p * 9, y + TH / 2 - 8, 2.6, 0, Math.PI * 2); ctx.fill();
  }
  if (plot.building) drawBuilding(ctx, plot, x, y, flooded, vt, mode);
  if (flooded) {
    // water sheet over the plot, foam at the front edges
    const g = ctx.createLinearGradient(x, y - TH / 2, x, y + TH / 2);
    g.addColorStop(0, 'rgba(46,143,232,0.88)'); g.addColorStop(1, 'rgba(18,181,229,0.94)');
    ctx.fillStyle = g;
    diamond(ctx, x, y + 2, TW - 2, TH - 1); ctx.fill();
    ctx.strokeStyle = 'rgba(255,243,214,0.9)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - TW / 2 + 3, y + 2); ctx.lineTo(x, y + TH / 2 + 1); ctx.lineTo(x + TW / 2 - 3, y + 2);
    ctx.stroke();
    if (plot.building) {
      // floating crate beside a flooded stall
      const bob = Math.sin(vt * 2 + idx) * 2;
      ctx.fillStyle = '#8a6b45'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
      ctx.fillRect(x + 26, y + 2 + bob, 15, 11); ctx.strokeRect(x + 26, y + 2 + bob, 15, 11);
    }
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

function drawBuilding(ctx, plot, x, y, flooded, vt, mode) {
  const b = plot.building;
  const trade = TRADE_BY_ID[b.trade];
  const tier = b.tier;
  const lift = [18, 44, 72][tier];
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
  const top = py - 2;                  // structure base line
  ctx.save();
  ctx.translate(x, top);
  ctx.scale(1.38, 1.38);
  ctx.lineWidth = 2; ctx.strokeStyle = INK;
  const C = trade.hue;
  const body = (w, h, col) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(-w / 2, 0); ctx.lineTo(-w / 2, -h); ctx.lineTo(w / 2, -h); ctx.lineTo(w / 2, 0); ctx.closePath();
    ctx.fill(); ctx.stroke();
  };
  const roofTrap = (wTop, wBot, h, col) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(-wBot / 2, 0); ctx.lineTo(-wTop / 2, -h); ctx.lineTo(wTop / 2, -h); ctx.lineTo(wBot / 2, 0); ctx.closePath();
    ctx.fill(); ctx.stroke();
  };
  switch (b.trade) {
    case 'fish': {
      body(56, 20, '#9ADCFB');
      ctx.fillStyle = shade(C, 0.85);
      ctx.beginPath(); ctx.moveTo(-36, -18); ctx.lineTo(0, -44); ctx.lineTo(36, -18); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(6,37,78,0.65)'; ctx.lineWidth = 1;
      for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 11, -16); ctx.lineTo(i * 7, -2); ctx.stroke(); }
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-24, -5 - i * 4); ctx.lineTo(24, -5 - i * 4); ctx.stroke(); }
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
      ctx.fillStyle = CREAM;
      ctx.beginPath(); ctx.arc(0, -16, 24, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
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
      ctx.fillStyle = '#f4fbfe';
      for (const [dx, w, h] of [[-20, 30, 22], [4, 36, 28], [24, 24, 16]]) {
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
  ctx.restore();
  // stock crates on the platform edge
  if (b.stock > 0) {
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

function drawPierAndBoat(ctx, sim, water, vt, mode) {
  // pier off the right edge; the boat floats with the tide or grounds at ebb
  const pierY = 512;
  ctx.fillStyle = '#7d6242'; ctx.strokeStyle = INK; ctx.lineWidth = 1.6;
  ctx.fillRect(1002, pierY, 238, 15); ctx.strokeRect(1002, pierY, 238, 15);
  ctx.strokeStyle = '#5b4028'; ctx.lineWidth = 4;
  for (const dx of [1022, 1096, 1170, 1224]) { ctx.beginPath(); ctx.moveTo(dx, pierY + 13); ctx.lineTo(dx, pierY + 42); ctx.stroke(); }
  const inPort = mode === 'title' ? false : sim.boatIn;
  const bx = 1124, by = inPort ? pierY - 18 - water * 7 : pierY + 64;
  ctx.save();
  ctx.translate(bx, by);
  if (!inPort) ctx.rotate(-0.045);
  if (inPort) { // wake
    ctx.strokeStyle = 'rgba(255,243,214,0.75)'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.arc(-58 - i * 13, 16 + Math.sin(vt * 2 + i) * 1.5, 9 + i * 6, 0.3, Math.PI - 0.6); ctx.stroke();
    }
  }
  ctx.fillStyle = '#5b4028'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-62, 0); ctx.lineTo(58, 0); ctx.lineTo(42, 20); ctx.lineTo(-44, 20); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = NAVY; ctx.fillRect(-62, -7, 120, 8); ctx.strokeRect(-62, -7, 120, 8);
  ctx.strokeStyle = '#5b4028'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(4, -7); ctx.lineTo(4, -58); ctx.stroke();
  ctx.fillStyle = CREAM; ctx.strokeStyle = INK; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(8, -56); ctx.lineTo(8, -12); ctx.lineTo(38, -12); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#8a6b45';
  for (const dx of [-38, -24]) { ctx.fillRect(dx, -16, 12, 9); ctx.strokeRect(dx, -16, 12, 9); }
  ctx.restore();
  if (inPort) {
    ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = GOLD;
    ctx.fillText('BOAT IN — BUY STOCK', bx, pierY - 100);
  }
}

const FIGURE_COLS = ['#E5484D', '#F5C61D', '#3FA46A', '#FFF3D6', '#F97A1E', '#7C5CD6', '#12B5E5', '#e8a2b4'];
function figure(ctx, x, y, s, col, bob) {
  ctx.fillStyle = col;
  ctx.strokeStyle = INK; ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(x, y - 7 * s + bob, 3.6 * s, 5.4 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#eec39a';
  ctx.beginPath(); ctx.arc(x, y - 14.6 * s + bob, 2.9 * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
}

function drawCrowd(ctx, sim, water, vt) {
  const total = sim.crowdNow();
  const dryOwned = sim.plots.filter((p) => p.building && !sim.plotFlooded(p));
  if (!dryOwned.length || total <= 0) return;
  const per = Math.max(2, Math.min(9, Math.round(total / dryOwned.length)));
  for (const plot of dryOwned) {
    const { x, y } = plotXY(plot.col, plot.row);
    const idx = plot.row * 6 + plot.col;
    for (let i = 0; i < per; i++) {
      const fx = x + (hash2(idx, i * 3 + 1) - 0.5) * 116;
      const fy = y + 18 + hash2(idx, i * 5 + 2) * 28;
      const bob = Math.sin(vt * 3 + i * 1.7 + idx) * 1.1;
      figure(ctx, fx, fy, 1.35, FIGURE_COLS[Math.floor(hash2(idx, i + 40) * FIGURE_COLS.length)], bob);
    }
  }
  // the porter, mid-rescue on the worst flooded stall
  if (sim.crew.has('porter')) {
    const floodedOwned = sim.plots.filter((p) => p.building && sim.plotFlooded(p));
    if (floodedOwned.length) {
      const p0 = floodedOwned[0];
      const { x, y } = plotXY(p0.col, p0.row);
      figure(ctx, x - 18, y + 16, 1.2, GOLD, Math.sin(vt * 4) * 1.4);
      ctx.fillStyle = '#8a6b45'; ctx.strokeStyle = INK; ctx.lineWidth = 1.4;
      ctx.fillRect(x - 12, y + 2, 13, 10); ctx.strokeRect(x - 12, y + 2, 13, 10);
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
      ctx.fillStyle = GOLD; ctx.strokeStyle = INK; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(f.x, f.y - rise, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#b8860b';
      ctx.beginPath(); ctx.arc(f.x, f.y - rise, 3.4, 0.6, 4.4); ctx.stroke();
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
