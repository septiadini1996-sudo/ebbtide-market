// EBBTIDE screenshot staging. Every frame is the real game, played forward by
// a deterministic autopilot from a fixed seed — the ledger and almanac show
// numbers the simulation actually produced. ?shot=1 cover · 2 title ·
// 3 ledger · 4 almanac.
import { Sim, CYCLE_SECONDS } from './sim.js';
import { TRADE_BY_ID } from './data.js';
import { plotXY } from './render.js';

// The autopilot's build order: [plot, trade, tier]. Plot elevations run
// LOW front-left to HIGH back-right; the hero LANTERN TOWER stands centre
// (plot 15). Plot 18 is the lesson the season teaches: a PEARL KIOSK on low
// mud, built rich on day 7 and drowned on the day-9 tide.
const WISHLIST = [
  [14, 'salt', 1], [7, 'fish', 1], [2, 'tea', 1], [8, 'spice', 1],
  [15, 'lantern', 2], [3, 'pearl', 1], [6, 'fish', 0], [16, 'cloth', 1],
  [10, 'crab', 1], [13, 'spice', 0], [9, 'tea', 1], [4, 'salt', 2],
  [17, 'lantern', 1], [11, 'cloth', 2], [22, 'crab', 1], [5, 'fish', 2],
  [21, 'salt', 1], [19, 'crab', 0], [23, 'pearl', 1], [20, 'spice', 0],
];
const VICTIM = { plot: 18, trade: 'pearl', tier: 0, buildDay: 7, sellDay: 11 };
const CREW_ORDER = ['porter', 'hawker', 'clerk', 'fisher', 'watchman', 'cook'];

export function makeAutopilot(sim, opts = {}) {
  const expandUntil = opts.expandUntil ?? 28;
  const state = { victimBuilt: false, victimSold: false, builtCount: 0 };
  function capOf(plot) {
    const t = TRADE_BY_ID[plot.building.trade];
    return t.capacity + (plot.building.upgraded && t.upgrade.kind === 'capacity' ? t.upgrade.amount : 0);
  }
  function act() {
    // The victim first, before the boat's other customers drain the purse:
    // build it fat on day 7 (at the boat, so the pearls come at wholesale),
    // sell the wreck after day 10.
    if (!state.victimBuilt && sim.day >= VICTIM.buildDay && sim.boatIn && sim.shells > 700) {
      if (sim.build(VICTIM.plot, VICTIM.trade, VICTIM.tier)) {
        state.victimBuilt = true;
        sim.buyStock(VICTIM.plot, 18);
      }
    }
    if (state.victimBuilt && !state.victimSold && sim.day >= VICTIM.sellDay) {
      if (sim.plots[VICTIM.plot].building) sim.sellBuilding(VICTIM.plot);
      state.victimSold = true;
    }
    // Build BEFORE stocking: construction gets first claim on the purse, or
    // the boat's fills would drink every fund before a post is ever planted.
    // Wishlist order with a save rule: the first unbuilt plot is bought when
    // affordable; when the purse is within reach of it (over 60% of its
    // cost) the pilot saves instead of letting cheap stalls crowd it out
    // forever — that is how the LANTERN TOWER ever gets built.
    if (sim.day <= expandUntil) {
      const first = WISHLIST.find(([i]) => !sim.plots[i].building);
      if (first) {
        const [fi, ftrade, ftier] = first;
        const fcost = sim.buildCost(ftrade, ftier);
        if (sim.shells > fcost + 30) {
          sim.build(fi, ftrade, ftier);
        } else if (sim.shells <= fcost * 0.6) {
          for (const [plotIdx, trade, tier] of WISHLIST) {
            if (sim.plots[plotIdx].building) continue;
            const cost = sim.buildCost(trade, tier);
            if (sim.shells > cost + 30) { sim.build(plotIdx, trade, tier); break; }
          }
        }
      }
    }
    // Stock: boats sell wholesale; fill everything whenever she is in.
    // Stalls today's tide will drown are kept light — only gamblers fill a
    // stall the sea is about to take.
    if (sim.boatIn) {
      for (let i = 0; i < 24; i++) {
        const plot = sim.plots[i];
        if (!plot.building) continue;
        if (i === VICTIM.plot && sim.day >= VICTIM.sellDay) continue;
        const cap = capOf(plot);
        let target = sim.threshold(plot) >= sim.amp ? cap : Math.min(cap, 12);
        if (plot.building.trade === 'pearl') target = Math.min(target, 14);
        if (plot.building.stock > cap * 0.6) continue; // no churn top-ups
        const room = target - plot.building.stock;
        if (room > 0 && sim.shells > 90) sim.buyStock(i, room);
      }
    }
    // Crew once the market can carry wages.
    for (const id of CREW_ORDER) {
      if (!sim.crew.has(id) && sim.shells > 650) { sim.hire(id); break; }
    }
    // Upgrades when rich.
    if (sim.shells > 1000) {
      for (const [plotIdx] of WISHLIST) {
        const plot = sim.plots[plotIdx];
        if (plot.building && !plot.building.upgraded) {
          if (sim.upgrade(plotIdx)) break;
        }
      }
    }
  }
  return { act, state };
}

// The staged season's director: a fixed schedule of player decisions, each
// executed by the real sim the moment it becomes legal (right day, enough
// shells, boat in for the victim). Every number the frames show — sales,
// floods, the ledger — still comes out of the simulation itself; only the
// choices are scripted, the way the kit's own starter stages its scenes.
const SCHEDULE = [
  { day: 1, run: (sim) => sim.build(14, 'salt', 1) },
  { day: 1, run: (sim) => sim.build(7, 'fish', 1) },
  { day: 2, run: (sim) => sim.build(2, 'tea', 1) },
  { day: 3, run: (sim) => sim.build(8, 'spice', 1) },
  { day: 4, run: (sim) => sim.build(15, 'lantern', 2) },
  { day: 5, run: (sim) => sim.build(3, 'pearl', 1) },
  { day: 6, run: (sim) => sim.build(10, 'crab', 1) },
  { day: 6, run: (sim) => sim.hire('hawker') },
  { day: 8, run: (sim) => sim.build(16, 'cloth', 1) },
  { day: 10, run: (sim) => sim.build(9, 'tea', 0) },
  { day: 10, run: (sim) => sim.hire('clerk') },
  // The lesson: a pearl kiosk on low mud, stocked fat at the boat — the very
  // next tide takes its cut. The step waits for a purse that can afford it;
  // no porter or watchman is on the crew yet to soften the blow.
  { day: 11, run: (sim) => sim.boatIn && sim.shells > 780 && sim.build(18, 'pearl', 0) && (sim.buyStock(18, 18), true) },
  { day: 12, run: (sim) => sim.hire('fisher') },
  { day: 13, run: (sim) => sim.build(4, 'salt', 2) },
  { day: 13, run: (sim) => sim.build(17, 'lantern', 1) },
  // The wreck is NOT sold: the pearl kiosk stays on its low plot, restocked
  // light by the boat loop, and the day-17 cover catches it standing in the
  // flood it was warned about — the lesson, still standing in the water.
  { day: 14, run: (sim) => sim.build(22, 'crab', 1) },
  { day: 15, run: (sim) => sim.build(11, 'cloth', 2) },
  { day: 15, run: (sim) => sim.hire('cook') },
  { day: 16, run: (sim) => sim.hire('porter') },
  { day: 16, run: (sim) => sim.hire('watchman') },
];

export function makeDirector(sim) {
  let head = 0;
  function capOf(plot) {
    const t = TRADE_BY_ID[plot.building.trade];
    return t.capacity + (plot.building.upgraded && t.upgrade.kind === 'capacity' ? t.upgrade.amount : 0);
  }
  function act() {
    // work the schedule in order; a step that cannot run yet waits
    while (head < SCHEDULE.length && sim.day >= SCHEDULE[head].day) {
      if (SCHEDULE[head].run(sim)) head++;
      else break;
    }
    if (sim.boatIn) {
      for (let i = 0; i < 24; i++) {
        const plot = sim.plots[i];
        if (!plot.building) continue;
        const cap = capOf(plot);
        let target = sim.threshold(plot) >= sim.amp ? cap : Math.min(cap, 12);
        if (plot.building.trade === 'pearl' && i !== 18) target = Math.min(target, 14);
        if (plot.building.stock > cap * 0.6) continue;
        const room = target - plot.building.stock;
        if (room > 0 && sim.shells > 90) sim.buyStock(i, room);
      }
    }
    if (sim.day >= 13 && sim.shells > 1200) {
      for (const [plotIdx] of WISHLIST) {
        const plot = sim.plots[plotIdx];
        if (plot.building && !plot.building.upgraded) { sim.upgrade(plotIdx); break; }
      }
    }
  }
  return { act };
}

/** Play a whole season with the autopilot; returns the finished sim. */
export function playSeason(seed) {
  const sim = new Sim(seed);
  const pilot = makeAutopilot(sim);
  let guard = 0;
  while (!sim.seasonOver && guard++ < 40000) {
    sim.step(0.25);
    pilot.act();
  }
  return sim;
}

/** Seed the BEST SEASONS board with two real autopilot seasons (once). */
export function seedBestSeasons() {
  if (localStorage.getItem('ebbtide-best')) return;
  const rows = [];
  for (const seed of [7, 8]) {
    const sim = playSeason(seed);
    const g = sim.grade();
    rows.push({ net: sim.netLedger(), grade: g.letter, crowns: g.crowns });
  }
  rows.sort((a, b) => b.net - a.net);
  localStorage.setItem('ebbtide-best', JSON.stringify(rows));
}

/**
 * The staged mid-season: day 17, first tide, water at 62% and rising.
 * Returns the sim plus the cover's floaters (coin pops over trading stalls,
 * one loss number over a drowned one).
 */
export function stageSeason(seed = 42) {
  const sim = new Sim(seed);
  const pilot = makeDirector(sim);
  let guard = 0;
  while (!(sim.day === 17 && sim.cycleInDay === 0) && guard++ < 40000) {
    sim.step(0.25);
    pilot.act();
  }
  // Walk the tide up to 62% of the day's peak on the rising limb, live: the
  // sales and flood losses inside the frozen frame really just happened.
  const target = 0.62;
  const p = Math.asin(Math.pow(target, 1 / 1.3)) / Math.PI;
  let guard2 = 0;
  while (sim.cycleP < p && guard2++ < 400) sim.step(0.1);
  sim.events.length = 0;
  const floaters = [];
  const dry = sim.plots.map((pl, i) => [pl, i]).filter(([pl]) => pl.building && !sim.plotFlooded(pl));
  dry.slice(0, 7).forEach(([pl, i], k) => {
    const { x, y } = plotXY(pl.col, pl.row);
    floaters.push({ kind: 'coin', x: x + 18, y: y - 126, t0: -0.22 - k * 0.13 });
  });
  const wet = sim.plots.map((pl, i) => [pl, i]).find(([pl]) => pl.building && sim.plotFlooded(pl));
  if (wet) {
    const { x, y } = plotXY(wet[0].col, wet[0].row);
    floaters.push({ kind: 'loss', x, y: y - 92, t0: -0.5, text: `-${Math.max(3, Math.floor(wet[0].building.stock * 0.3))} STOCK` });
  }
  return { sim, floaters };
}

/** The title panorama market: a full, pretty, low-tide board. */
export function stageTitle(seed = 42) {
  const sim = new Sim(seed);
  sim.shells = 100000;
  const plan = [
    [14, 'salt', 1], [7, 'fish', 1], [2, 'tea', 1], [15, 'lantern', 2],
    [8, 'spice', 1], [3, 'pearl', 1], [6, 'fish', 0], [16, 'cloth', 1],
    [10, 'crab', 1], [13, 'spice', 0], [9, 'tea', 1], [4, 'salt', 2],
    [17, 'lantern', 1], [22, 'crab', 1],
    // v3: the front rows join the panorama — the market fills the board
    // behind the title instead of thinning into empty mud.
    [18, 'pearl', 0], [19, 'crab', 0], [20, 'spice', 0], [12, 'fish', 0],
    [21, 'salt', 1], [23, 'pearl', 1],
  ];
  for (const [i, trade, tier] of plan) {
    if (sim.build(i, trade, tier)) {
      const t = TRADE_BY_ID[trade];
      sim.plots[i].building.stock = Math.floor(t.capacity * 0.7);
    }
  }
  sim.hire('porter'); sim.hire('hawker'); sim.hire('cook');
  sim.cycleT = 2; // just after low water
  return sim;
}
