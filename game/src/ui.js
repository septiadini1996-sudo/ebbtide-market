// EBBTIDE UI: DOM panels and dossier screens over the canvas world.
// The ledger and almanac are real views over the sim's books — every number
// on them comes out of the simulation, never out of a string typed here.
import {
  TIERS, TRADES, TRADE_BY_ID, GOODS, CREW, GOALS, PHASES,
  ELEV_NAMES, ELEV_HEIGHT, ampOfDay, tradePrices, KING_AMP,
} from './data.js';
const CREW_LIST = CREW;

export const fmt = (n) => Math.round(n).toLocaleString('en-US');
const el = (id) => document.getElementById(id);

export class UI {
  constructor(sim, hooks) {
    this.sim = sim;
    this.hooks = hooks; // { onAction(), newSeason(seed), continueGame() }
    this.panelKind = null;   // 'build' | 'building' | 'boat' | 'crew'
    this.panelPlot = -1;
    this.screen = null;      // 'title' | 'ledger' | 'almanac' | 'help' | 'end'
  }

  // ---- side panel -----------------------------------------------------------
  openPanel(kind, plot = -1) {
    this.panelKind = kind; this.panelPlot = plot;
    el('panel').classList.add('open');
    this.refreshPanel();
  }
  closePanel() { this.panelKind = null; el('panel').classList.remove('open'); }
  refreshPanel() {
    if (!this.panelKind) return;
    const s = this.sim;
    const box = el('panel');
    if (this.panelKind === 'build') box.innerHTML = this.buildPanelHTML();
    else if (this.panelKind === 'building') box.innerHTML = this.buildingPanelHTML();
    else if (this.panelKind === 'boat') box.innerHTML = this.boatPanelHTML();
    else if (this.panelKind === 'crew') box.innerHTML = this.crewPanelHTML();
    this.wirePanel(box);
  }

  floodRiskText(plot, tier) {
    const s = this.sim;
    const th = ELEV_HEIGHT[plot.elev] + TIERS[tier].floor;
    const days = [];
    for (let d = s.day; d <= 28; d++) if (ampOfDay(d) > th) days.push(d);
    if (!days.length) return 'Stays dry all season — even the King Tide.';
    if (days[0] === s.day && s.water > th) return 'UNDER WATER at this tide.';
    return `Floods on day ${days[0]}${days.length > 1 ? ` and ${days.length - 1} more day(s)` : ''} (peak ${ampOfDay(days[0]).toFixed(2)} > floor ${th.toFixed(2)}).`;
  }

  buildPanelHTML() {
    const s = this.sim;
    const plot = s.plots[this.panelPlot];
    let h = `<div class="p-head">PLOT ${this.panelPlot + 1} — ${ELEV_NAMES[plot.elev]} MUD
      <span class="p-sub">ground height ${ELEV_HEIGHT[plot.elev].toFixed(2)} · water now ${s.water.toFixed(2)}</span></div>`;
    h += `<div class="p-note">Pick a trade, then a floor height. Low floors earn fat and drown; towers earn thin and sleep dry.</div>`;
    for (const t of TRADES) {
      h += `<div class="p-trade"><div class="p-trade-name" style="border-color:${t.hue}">${t.name}<span>${t.blurb}</span></div>`;
      for (let tier = 0; tier < 3; tier++) {
        const cost = s.buildCost(t.id, tier);
        const afford = s.shells >= cost;
        h += `<button class="p-btn" data-build="${t.id}:${tier}" ${afford ? '' : 'disabled'}>
          ${TIERS[tier].name} · ${fmt(cost)} shells · floor ${TIERS[tier].floor.toFixed(2)} · cap ${t.capacity}</button>`;
      }
      h += `</div>`;
    }
    h += `<div class="p-risk">Risk on this plot (MUD floor): ${this.floodRiskText(plot, 0)}</div>`;
    h += `<button class="p-btn ghost" data-close="1">CLOSE (Esc)</button>`;
    return h;
  }

  buildingPanelHTML() {
    const s = this.sim;
    const plot = s.plots[this.panelPlot];
    const b = plot.building;
    const t = TRADE_BY_ID[b.trade];
    const prices = tradePrices(b.trade);
    const cap = t.capacity + (b.upgraded && t.upgrade.kind === 'capacity' ? t.upgrade.amount : 0);
    let h = `<div class="p-head">${t.name} — ${TIERS[b.tier].name}
      <span class="p-sub">plot ${this.panelPlot + 1} · ${ELEV_NAMES[plot.elev]} mud · floor ${TIERS[b.tier].floor.toFixed(2)}</span></div>`;
    h += `<div class="p-rows">
      <div><span>Stock</span><b>${b.stock} / ${cap}</b></div>
      <div><span>Sells at</span><b>${prices.sale.toFixed(1)} shells</b></div>
      <div><span>Income so far</span><b>+${fmt(b.income)}</b></div>
      <div><span>Costs so far</span><b>-${fmt(b.costs)}</b></div>
      <div><span>Flood loss here</span><b>${s.stats.plotFloodLoss[this.panelPlot]} units</b></div>
      <div><span>Status</span><b>${s.plotFlooded(plot) ? 'UNDER WATER' : 'DRY — TRADING'}</b></div></div>`;
    h += `<div class="p-risk">${this.floodRiskText(plot, b.tier)}</div>`;
    h += `<button class="p-btn" data-stock="10">BUY 10 STOCK — ${fmt(10 * s.stockPrice(plot))} shells${s.boatIn ? '' : ' (porter price)'}</button>`;
    h += `<button class="p-btn" data-stock="999">FILL STOCK — ${fmt(Math.max(0, (cap - b.stock)) * s.stockPrice(plot))} shells</button>`;
    if (!b.upgraded) h += `<button class="p-btn" data-upgrade="1">UPGRADE: ${t.upgrade.name} — ${fmt(t.upgrade.cost)} (${t.upgrade.text})</button>`;
    else h += `<div class="p-note">Upgraded: ${t.upgrade.name} (${t.upgrade.text}).</div>`;
    h += `<button class="p-btn danger" data-sell="1">SELL STALL — refund ${fmt(s.buildCost(b.trade, b.tier) * 0.5)}</button>`;
    h += `<button class="p-btn ghost" data-close="1">CLOSE (Esc)</button>`;
    return h;
  }

  boatPanelHTML() {
    const s = this.sim;
    let h = `<div class="p-head">THE BOAT ${s.boatIn ? '— DOCKED' : '— AT SEA'}
      <span class="p-sub">${s.boatIn ? 'Wholesale prices while she is tied up.' : 'She docks at every flood. At ebb, porters carry stock at +35%.'}</span></div>`;
    const owned = s.plots.map((p, i) => [p, i]).filter(([p]) => p.building);
    if (!owned.length) h += `<div class="p-note">No stalls yet. Click a mud plot to build.</div>`;
    for (const [plot, i] of owned) {
      const b = plot.building;
      const t = TRADE_BY_ID[b.trade];
      const cap = t.capacity + (b.upgraded && t.upgrade.kind === 'capacity' ? t.upgrade.amount : 0);
      h += `<button class="p-btn" data-stockfor="${i}">STOCK ${t.name} (plot ${i + 1}) — ${b.stock}/${cap} · ${fmt(s.stockPrice(plot))}/unit</button>`;
    }
    h += `<button class="p-btn ghost" data-close="1">CLOSE (Esc)</button>`;
    return h;
  }

  crewPanelHTML() {
    const s = this.sim;
    let h = `<div class="p-head">CREW<span class="p-sub">Wages are paid at each day's end.</span></div>`;
    for (const c of CREW_LIST) {
      const hired = s.crew.has(c.id);
      h += `<div class="p-crew"><div class="p-trade-name">${c.name}<span>${c.text}</span></div>
        <button class="p-btn" data-crew="${c.id}">${hired ? 'FIRE' : `HIRE — ${c.wage}/day`}</button></div>`;
    }
    h += `<button class="p-btn ghost" data-close="1">CLOSE (Esc)</button>`;
    return h;
  }

  wirePanel(box) {
    box.querySelectorAll('[data-build]').forEach((btn) => btn.addEventListener('click', () => {
      const [trade, tier] = btn.dataset.build.split(':');
      if (this.sim.build(this.panelPlot, trade, Number(tier))) { this.openPanel('building', this.panelPlot); this.hooks.onAction(); }
    }));
    box.querySelectorAll('[data-stock]').forEach((btn) => btn.addEventListener('click', () => {
      this.sim.buyStock(this.panelPlot, Number(btn.dataset.stock)); this.refreshPanel(); this.hooks.onAction();
    }));
    box.querySelectorAll('[data-stockfor]').forEach((btn) => btn.addEventListener('click', () => {
      const i = Number(btn.dataset.stockfor);
      const plot = this.sim.plots[i];
      const t = TRADE_BY_ID[plot.building.trade];
      const cap = t.capacity + (plot.building.upgraded && t.upgrade.kind === 'capacity' ? t.upgrade.amount : 0);
      this.sim.buyStock(i, cap); this.refreshPanel(); this.hooks.onAction();
    }));
    box.querySelectorAll('[data-upgrade]').forEach((btn) => btn.addEventListener('click', () => {
      this.sim.upgrade(this.panelPlot); this.refreshPanel(); this.hooks.onAction();
    }));
    box.querySelectorAll('[data-sell]').forEach((btn) => btn.addEventListener('click', () => {
      this.sim.sellBuilding(this.panelPlot); this.openPanel('build', this.panelPlot); this.hooks.onAction();
    }));
    box.querySelectorAll('[data-crew]').forEach((btn) => btn.addEventListener('click', () => {
      const id = btn.dataset.crew;
      if (this.sim.crew.has(id)) this.sim.fire(id); else this.sim.hire(id);
      this.refreshPanel(); this.hooks.onAction();
    }));
    box.querySelectorAll('[data-close]').forEach((btn) => btn.addEventListener('click', () => this.closePanel()));
  }

  // ---- full screens -----------------------------------------------------------
  showScreen(name) {
    this.screen = name;
    const ov = el('screen');
    ov.className = 'open' + (name === 'ledger' || name === 'almanac' || name === 'help' ? ' doc' : '');
    if (name === 'title') ov.innerHTML = this.titleHTML();
    else if (name === 'ledger') ov.innerHTML = this.ledgerHTML();
    else if (name === 'almanac') ov.innerHTML = this.almanacHTML();
    else if (name === 'help') ov.innerHTML = this.helpHTML();
    else if (name === 'end') ov.innerHTML = this.endHTML();
    this.wireScreen(ov);
  }
  closeScreen() { this.screen = null; el('screen').className = ''; }

  titleHTML() {
    const hasSave = !!localStorage.getItem('ebbtide-save');
    return `<div class="title-wrap">
      <div class="title-kicker">A TIDE TYCOON IN 28 DAYS</div>
      <h1 class="title-big">EBBTIDE</h1>
      <div class="title-sub">THE MARKET THE SEA TAKES BACK</div>
      <div class="title-menu">
        <button class="t-btn" data-menu="new">NEW SEASON</button>
        ${hasSave ? '<button class="t-btn" data-menu="continue">CONTINUE</button>' : ''}
        <button class="t-btn" data-menu="almanac">THE EBB ALMANAC</button>
        <button class="t-btn" data-menu="help">HOW TO PLAY</button>
      </div>
      <div class="title-foot">8 TRADES × 3 HEIGHTS · 18 GOODS · 56 TIDES · 1 KING TIDE</div>
    </div>`;
  }

  ledgerHTML() {
    const s = this.sim;
    const st = s.stats;
    const bars = st.cycleProfit.map((v, i) => {
      const max = Math.max(60, ...st.cycleProfit.map((x) => Math.abs(x)));
      const hgt = Math.max(2, Math.round((Math.abs(v) / max) * 52));
      const king = i === 55;
      const style = v >= 0
        ? `bottom:50%;height:${hgt}px;background:${king ? '#F97A1E' : '#F5C61D'}`
        : `top:50%;height:${hgt}px;background:#2E8FE8`;
      return `<div class="bar"><div class="bar-in" style="${style}" title="tide ${i + 1}: ${v}"></div></div>`;
    }).join('');
    const rows = s.plots.map((p, i) => {
      if (!p.building) return '';
      const b = p.building;
      const net = b.income - b.costs;
      return `<tr><td>${TRADE_BY_ID[b.trade].name} · ${TIERS[b.tier].short} · P${i + 1}</td><td class="r">+${fmt(b.income)}</td><td class="r">-${fmt(b.costs)}</td><td class="r ${net >= 0 ? 'pos' : 'neg'}">${net >= 0 ? '+' : ''}${fmt(net)}</td></tr>`;
    }).join('');
    const floods = st.plotFloodLoss.map((v, i) => [v, i]).filter(([v]) => v > 0).sort((a, b) => b[0] - a[0]).slice(0, 6)
      .map(([v, i]) => `<tr><td>PLOT ${i + 1} (${ELEV_NAMES[s.plots[i].elev]})</td><td class="r">${v} units</td></tr>`).join('') || '<tr><td>No flood losses yet</td><td></td></tr>';
    const wf = st.worstFloodCycle;
    let avoid = '<p class="dim">No flood has bitten yet. The sea is patient.</p>';
    if (wf) {
      const big = wf.biggest;
      const t = TRADE_BY_ID[big.trade];
      const save = big.neededTier >= 0
        ? `A ${TIERS[big.neededTier].name} floor (${TIERS[big.neededTier].floor.toFixed(2)}) on that plot would have kept every unit dry.`
        : 'No floor on that plot could have held — only a HIGH plot would have saved it.';
      avoid = `<p>Day ${wf.day}, tide ${(wf.cycle % 2) + 1}: the sea took <b>${wf.units} units (${fmt(wf.value)} shells)</b> across the market.
        The deepest bite was your <b>${t.name}</b> on plot ${big.plot + 1}, standing on a ${TIERS[big.tier].name} floor.</p><p>${save}</p>`;
    }
    const best = JSON.parse(localStorage.getItem('ebbtide-best') || '[]');
    const bestRows = best.slice(0, 3).map((r, i) => `<tr><td>#${i + 1}</td><td>${r.grade}</td><td class="r">${fmt(r.net)}</td><td class="r">${r.crowns} ♛</td></tr>`).join('') || '<tr><td colspan="4" class="dim">No finished seasons yet</td></tr>';
    const g = s.grade();
    return `<div class="doc-wrap">
      <div class="doc-head"><h2>THE TIDE LEDGER</h2><span>NET ${s.netLedger() >= 0 ? '+' : ''}${fmt(s.netLedger())} SHELLS · DAY ${s.day}/28 · ${st.cycleProfit.length} TIDES BANKED</span></div>
      <div class="doc-cols">
        <div class="doc-col">
          <h3>PROFIT PER TIDE</h3>
          <div class="chart"><div class="chart-line"></div>${bars}</div>
          <div class="chart-cap">gold up · blue down · orange = the King Tide</div>
          <h3>BEST SEASONS</h3>
          <table class="doc-table"><tr><th></th><th>GRADE</th><th class="r">NET</th><th class="r">CROWNS</th></tr>${bestRows}</table>
          <div class="grade-box">PROJECTED GRADE <b>${g.letter}</b> · TIDE CROWNS <b>${g.crowns}/12</b><span>goals ${s.goalsDone.size}/20 · bonus banked ${fmt(st.goalsPaid)}</span></div>
        </div>
        <div class="doc-col wide">
          <h3>INCOME & COSTS PER STALL</h3>
          <table class="doc-table"><tr><th>STALL</th><th class="r">INCOME</th><th class="r">COSTS</th><th class="r">NET</th></tr>${rows || '<tr><td colspan="4" class="dim">No stalls built yet</td></tr>'}</table>
          <h3>TOTALS</h3>
          <table class="doc-table">
            <tr><td>Gross income</td><td class="r">+${fmt(st.incomeTotal)}</td></tr>
            <tr><td>Total costs (build · stock · upkeep · wages)</td><td class="r">-${fmt(st.costTotal)}</td></tr>
            <tr><td>Stock on hand (valued at cost)</td><td class="r">+${fmt(s.stockValue())}</td></tr>
            <tr><td>Sold / customers served</td><td class="r">${fmt(st.soldTotal)} / ${fmt(st.customersTotal)}</td></tr>
            <tr><td>Best single tide (gross)</td><td class="r">${fmt(st.bestCycleGross)}</td></tr>
          </table>
        </div>
        <div class="doc-col">
          <h3>FLOOD LOSSES PER PLOT</h3>
          <table class="doc-table">${floods}</table>
          <div class="avoid-box"><h3>THE FLOOD YOU COULD HAVE AVOIDED</h3>${avoid}</div>
          <p class="dim">Total lost to the sea: ${fmt(st.floodLossTotal)} units (${fmt(st.floodLossValue)} shells).</p>
        </div>
      </div>
      <button class="t-btn small" data-menu="close-doc">BACK TO THE MARKET (Esc)</button>
    </div>`;
  }

  almanacHTML() {
    const s = this.sim;
    const buildRows = TRADES.map((t) => {
      const cells = TIERS.map((tier) => `<td class="r">${fmt(Math.round(t.baseCost * tier.costMul))}</td>`).join('');
      return `<tr><td><b>${t.name}</b></td>${cells}<td class="r">${t.capacity}</td><td class="r">${t.upkeep}/d</td><td class="r">${t.sales}</td><td>${t.upgrade.name}: ${t.upgrade.text.replace('capacity', 'cap')} — ${fmt(t.upgrade.cost)}</td></tr>`;
    }).join('');
    const SHORT = { fish: 'FISH', crab: 'CRAB', pearl: 'PEARL', spice: 'SPICE', cloth: 'CLOTH', tea: 'TEA', salt: 'SALT', lantern: 'LANTERN' };
    const goodHalf = (list) => `<table class="doc-table"><tr><th>GOOD</th><th class="r">BUY</th><th class="r">SELL</th><th class="r">SPOIL</th></tr>${list.map((g) => `<tr><td style="white-space:nowrap">${g.name} <span class="dim">${SHORT[g.trade]}</span></td><td class="r">${g.wholesale}</td><td class="r">${g.sale}</td><td class="r">${Math.round(g.spoil * 100)}%</td></tr>`).join('')}</table>`;
    const goodsRows = `<div style="display:flex;gap:14px"><div style="flex:1;min-width:0">${goodHalf(GOODS.slice(0, 9))}</div><div style="flex:1;min-width:0">${goodHalf(GOODS.slice(9))}</div></div>`;
    const crewRows = CREW_LIST.map((c) => `<tr><td><b>${c.name}</b>${s.crew.has(c.id) ? ' · HIRED' : ''}</td><td class="r">${c.wage}/day</td><td>${c.text}</td></tr>`).join('');
    const moonRows = PHASES.map((ph, i) => {
      const need = (elev) => {
        const idx = TIERS.findIndex((t) => ELEV_HEIGHT[elev] + t.floor > ph.amp);
        return idx === -1 ? 'nothing holds' : TIERS[idx].name;
      };
      const needK = (elev) => {
        const idx = TIERS.findIndex((t) => ELEV_HEIGHT[elev] + t.floor > KING_AMP);
        return idx === -1 ? 'nothing holds' : TIERS[idx].name;
      };
      const kingRow = i === 7 ? `<tr class="king-row"><td><b>DAY 28 — KING TIDE</b></td><td class="r">${KING_AMP.toFixed(2)}</td><td>${needK(0)}</td><td>${needK(1)}</td><td>${needK(2)}</td><td class="r">—</td></tr>` : '';
      return `<tr><td>${ph.glyph} <b>${ph.name}</b> · days ${Math.ceil(i * 3.5) + 1}–${i === 7 ? 28 : Math.ceil((i + 1) * 3.5)}</td><td class="r">${ph.amp.toFixed(2)}</td><td>${need(0)}</td><td>${need(1)}</td><td>${need(2)}</td><td class="r">×${ph.demand.toFixed(2)}</td></tr>${kingRow}`;
    }).join('');
    const goalRows = GOALS.map((g) => {
      const done = s.goalsDone.has(g.id);
      let v = 0;
      try { v = g.metric(s); } catch { v = 0; }
      const frac = g.id === 'dryseason' ? `${Math.max(0, 150 - s.stats.floodLossTotal)}/150 left` : `${Math.min(g.target, Math.floor(v))}/${g.target}`;
      return `<div class="goal ${done ? 'done' : ''}"><span class="goal-box">${done ? '✓' : '·'}</span><span class="goal-text">${g.text}</span><span class="goal-frac">${done ? `+${g.bonus}` : frac}</span></div>`;
    }).join('');
    return `<div class="doc-wrap dense">
      <div class="doc-head"><h2>THE EBB ALMANAC</h2><span>8 TRADES × 3 HEIGHTS · 18 GOODS · 6 CREW · 8 MOONS · 20 GOALS</span></div>
      <div class="doc-cols">
        <div class="doc-col wide">
          <h3>STALLS — COST BY FLOOR (MUD 0.70 · STILT 1.40 · TOWER 2.10)</h3>
          <table class="doc-table"><tr><th>TRADE</th><th class="r">MUD</th><th class="r">STILT</th><th class="r">TOWER</th><th class="r">CAP</th><th class="r">UPKEEP</th><th class="r">SALES/TIDE</th><th>UPGRADE</th></tr>${buildRows}</table>
          <h3>GOODS — WHOLESALE AT THE BOAT · SALE AT EBB · SPOILAGE / NIGHT</h3>
          ${goodsRows}
        </div>
        <div class="doc-col" style="flex:1.18 1 0">
          <h3>MOON CALENDAR — THE FORECAST, IN THE OPEN</h3>
          <table class="doc-table"><tr><th>PHASE</th><th class="r">PEAK</th><th>LOW NEEDS</th><th>MID NEEDS</th><th>HIGH NEEDS</th><th class="r">DEMAND</th></tr>${moonRows}</table>
          <h3>BOATS & CREW</h3>
          <table class="doc-table"><tr><th>ROLE</th><th class="r">WAGE</th><th>EFFECT</th></tr>${crewRows}</table>
          <p class="dim">Boats dock on every flood tide and sell at wholesale. At ebb the same stock costs +35% from porters.</p>
        </div>
        <div class="doc-col" style="flex:0.82 1 0">
          <h3>SEASON GOALS — ${s.goalsDone.size}/20</h3>
          <div class="goals">${goalRows}</div>
        </div>
      </div>
      <button class="t-btn small" data-menu="close-doc">BACK TO THE MARKET (Esc)</button>
    </div>`;
  }

  helpHTML() {
    return `<div class="doc-wrap narrow">
      <div class="doc-head"><h2>HOW TO PLAY</h2><span>ONE SEASON · 28 DAYS · TWO TIDES A DAY</span></div>
      <div class="help-lines">
        <p><b>🌊 The tide is the whole game.</b> At ebb the crowd walks the mud and buys. At flood the boats dock — and any stall whose floor sits under the waterline loses its stock to the sea.</p>
        <p><b>🔨 Build.</b> Click a mud plot. Cheap MUD floors earn fat margins and drown; TOWER floors cost triple and sleep through all but the King Tide. Every plot's mud height is printed in its panel — and the moon calendar in the Almanac (A) tells you exactly how high the water will get.</p>
        <p><b>⛵ Stock.</b> Click the boat when she docks (or any stall) to buy stock at wholesale. At ebb, porters charge +35%.</p>
        <p><b>👥 Crew.</b> The CREW button hires six roles — a PORTER halves flood losses, a WATCHMAN saves your lowest stall, a CLERK trims every upkeep.</p>
        <p><b>📖 Keep books.</b> L opens the Tide Ledger: profit per tide, losses per plot, and the flood you could have avoided.</p>
        <p><b>👑 Day 28 is the King Tide</b> — the highest water of the season. Finish with the market standing and the ledger green for the best grade and up to 12 Tide Crowns.</p>
        <p><b>Keys:</b> SPACE pause · 1/2 speed · L ledger · A almanac · C crew · Esc close.</p>
      </div>
      <button class="t-btn small" data-menu="close-doc">BACK (Esc)</button>
    </div>`;
  }

  endHTML() {
    const s = this.sim;
    const g = s.grade();
    const crowns = '♛'.repeat(g.crowns) + '·'.repeat(12 - g.crowns);
    return `<div class="title-wrap">
      <div class="title-kicker">THE KING TIDE HAS PASSED</div>
      <h1 class="end-grade">${g.letter}</h1>
      <div class="end-crowns">${crowns}</div>
      <div class="end-stats">NET LEDGER ${s.netLedger() >= 0 ? '+' : ''}${fmt(s.netLedger())} SHELLS · GOALS ${s.goalsDone.size}/20 · STALLS STANDING ${s.standingAtEnd}/${s.ownedCount}
      <br>SOLD ${fmt(s.stats.soldTotal)} GOODS · LOST ${fmt(s.stats.floodLossTotal)} TO THE SEA · FINAL BANK ${fmt(s.shells)}</div>
      <div class="title-menu">
        <button class="t-btn" data-menu="new">NEW SEASON</button>
        <button class="t-btn" data-menu="ledger">THE TIDE LEDGER</button>
        <button class="t-btn" data-menu="title">TITLE</button>
      </div>
    </div>`;
  }

  wireScreen(ov) {
    ov.querySelectorAll('[data-menu]').forEach((btn) => btn.addEventListener('click', () => {
      const m = btn.dataset.menu;
      if (m === 'new') { this.closeScreen(); this.hooks.newSeason((Math.random() * 1e9) | 0); }
      else if (m === 'continue') { this.closeScreen(); this.hooks.continueGame(); }
      else if (m === 'almanac') this.showScreen('almanac');
      else if (m === 'help') this.showScreen('help');
      else if (m === 'ledger') this.showScreen('ledger');
      else if (m === 'title') this.showScreen('title');
      else if (m === 'close-doc') { this.closeScreen(); if (this.hooks.onDocClose) this.hooks.onDocClose(); }
    }));
  }
}
