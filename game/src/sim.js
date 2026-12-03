// EBBTIDE simulation: the tide is the whole economy. One water height number
// per moment; plots flood by elevation + floor height; the crowd buys on dry
// mud; boats restock at high water. Fully deterministic from the seed — the
// same seed always plays the same season, which the screenshot staging and
// the dossier both rely on.
import {
  TIERS, TRADE_BY_ID, GOALS, CREW_BY_ID,
  ELEV_HEIGHT, PLOT_ELEV, SEASON_DAYS, CYCLES_PER_DAY,
  phaseOfDay, ampOfDay, tradePrices,
} from './data.js';

export const DAY_SECONDS = 90;
export const CYCLE_SECONDS = DAY_SECONDS / CYCLES_PER_DAY;
export const START_SHELLS = 1200;
const FLOOD_LOSS_FRAC = 0.35;
const EBB_SURCHARGE = 1.35;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Sim {
  constructor(seed = 1) {
    this.reset(seed);
  }

  reset(seed) {
    this.seed = seed;
    this.rng = mulberry32(seed * 2654435761 % 4294967296);
    this.shells = START_SHELLS;
    this.day = 1;
    this.cycleInDay = 0;      // 0 or 1
    this.cycleT = 0;          // seconds into the current cycle
    this.reputation = 62;
    this.seasonOver = false;
    this.plots = [];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) {
      this.plots.push({ col: c, row: r, elev: PLOT_ELEV[r][c], building: null });
    }
    this.crew = new Set();
    this.events = [];
    this.stats = {
      soldTotal: 0, customersTotal: 0, floodLossTotal: 0, floodLossValue: 0,
      incomeTotal: 0, costTotal: 0, bestShells: START_SHELLS, bestShellsBy14: START_SHELLS,
      bestCycleGross: 0, cycleProfit: [], plotFloodLoss: new Array(24).fill(0),
      worstFlood: null, kingFlooded: new Set(), goalsPaid: 0,
    };
    this.goalsDone = new Set();
    this.cycleDemandMul = 1;
    this.cycleStartShells = this.shells;
    this.cycleGross = 0;
    this.watchmanUsedCycle = -1;
    this.boatWasIn = false;
    this.dayFloodValue = 0;
    this.standingAtEnd = 0;
  }

  // ---- derived state ------------------------------------------------------
  get cycleIndex() { return (this.day - 1) * CYCLES_PER_DAY + this.cycleInDay; }
  get phase() { return phaseOfDay(this.day); }
  get amp() { return ampOfDay(this.day); }
  get cycleP() { return this.cycleT / CYCLE_SECONDS; }
  get water() {
    const s = Math.sin(Math.PI * this.cycleP);
    return this.amp * Math.pow(Math.max(0, s), 1.3);
  }
  get rising() { return this.cycleP < 0.5; }
  get boatIn() { const p = this.cycleP; return p > 0.30 && p < 0.86; }
  threshold(plot) { return ELEV_HEIGHT[plot.elev] + (plot.building ? TIERS[plot.building.tier].floor : 0); }
  plotFlooded(plot) {
    if (plot.building) return this.water > this.threshold(plot);
    return this.water > ELEV_HEIGHT[plot.elev] + 0.75; // standing water on bare mud
  }
  isDry(plot) { return !this.plotFlooded(plot); }
  get ownedCount() { return this.plots.filter((p) => p.building).length; }
  get upgradeCount() { return this.plots.filter((p) => p.building && p.building.upgraded).length; }
  get highOwned() { return this.plots.filter((p) => p.elev === 2 && p.building).length; }
  tierCount(t) { return this.plots.filter((p) => p.building && p.building.tier >= t).length; }
  get totalStock() { return this.plots.reduce((s, p) => s + (p.building ? p.building.stock : 0), 0); }
  get dryCount() { return this.plots.filter((p) => !this.plotFlooded(p)).length; }
  crowdNow() {
    const dry = this.plots.filter((p) => p.building && !this.plotFlooded(p)).length;
    return Math.round(dry * 6.0 * (0.55 + this.reputation / 130) * this.phase.demand);
  }
  stockValue() {
    let v = 0;
    for (const p of this.plots) if (p.building) v += p.building.stock * tradePrices(p.building.trade).wholesale;
    return v;
  }
  netLedger() { return Math.round(this.stats.incomeTotal - this.stats.costTotal + this.stockValue()); }
  grade() {
    const score = this.netLedger() + 150 * this.goalsDone.size + this.stats.goalsPaid;
    const letter = score >= 26000 ? 'S' : score >= 17000 ? 'A' : score >= 9500 ? 'B' : score >= 4000 ? 'C' : 'D';
    const crowns = Math.max(0, Math.min(12, Math.round(score / 2000)));
    return { score, letter, crowns };
  }

  // ---- player actions -----------------------------------------------------
  buildCost(tradeId, tier) { return Math.round(TRADE_BY_ID[tradeId].baseCost * TIERS[tier].costMul); }
  build(plotIdx, tradeId, tier) {
    const plot = this.plots[plotIdx];
    if (!plot || plot.building || this.seasonOver) return false;
    const cost = this.buildCost(tradeId, tier);
    if (this.shells < cost) return false;
    this.shells -= cost;
    this.stats.costTotal += cost;
    plot.building = {
      trade: tradeId, tier, stock: 0, upgraded: false, floodedNow: false,
      income: 0, costs: cost, saleAcc: 0, bornCycle: this.cycleIndex,
    };
    this.checkGoals();
    return true;
  }
  stockPrice(plot) {
    const prices = tradePrices(plot.building.trade);
    return prices.wholesale * (this.boatIn ? 1 : EBB_SURCHARGE);
  }
  buyStock(plotIdx, units) {
    const plot = this.plots[plotIdx];
    if (!plot || !plot.building || this.seasonOver) return 0;
    const b = plot.building;
    const cap = TRADE_BY_ID[b.trade].capacity + (b.upgraded && TRADE_BY_ID[b.trade].upgrade.kind === 'capacity' ? TRADE_BY_ID[b.trade].upgrade.amount : 0);
    const room = cap - b.stock;
    const want = Math.min(units, room);
    if (want <= 0) return 0;
    const price = this.stockPrice(plot);
    const afford = Math.floor(this.shells / price);
    const n = Math.min(want, afford);
    if (n <= 0) return 0;
    const cost = Math.round(n * price);
    this.shells -= cost;
    this.stats.costTotal += cost;
    b.costs += cost;
    b.stock += n;
    return n;
  }
  upgrade(plotIdx) {
    const plot = this.plots[plotIdx];
    if (!plot || !plot.building || plot.building.upgraded) return false;
    const up = TRADE_BY_ID[plot.building.trade].upgrade;
    if (this.shells < up.cost) return false;
    this.shells -= up.cost;
    this.stats.costTotal += up.cost;
    plot.building.costs += up.cost;
    plot.building.upgraded = true;
    this.checkGoals();
    return true;
  }
  sellBuilding(plotIdx) {
    const plot = this.plots[plotIdx];
    if (!plot || !plot.building) return false;
    const refund = Math.round(this.buildCost(plot.building.trade, plot.building.tier) * 0.5);
    this.shells += refund;
    this.stats.incomeTotal += refund;
    plot.building = null;
    return true;
  }
  hire(crewId) {
    if (this.crew.has(crewId) || this.seasonOver) return false;
    this.crew.add(crewId);
    this.checkGoals();
    return true;
  }
  fire(crewId) { return this.crew.delete(crewId); }

  // ---- goals ---------------------------------------------------------------
  checkGoals() {
    for (const g of GOALS) {
      if (this.goalsDone.has(g.id)) continue;
      if (g.id === 'dryseason' || g.id === 'king') continue; // settled at season end
      let v;
      try { v = g.metric(this); } catch { v = 0; }
      if (v >= g.target) {
        this.goalsDone.add(g.id);
        this.shells += g.bonus;
        this.stats.goalsPaid += g.bonus;
        this.events.push({ kind: 'goal', text: `${g.text} — +${g.bonus} shells` });
      }
    }
  }

  // ---- the tick -------------------------------------------------------------
  step(dt) {
    if (this.seasonOver) return;
    this.cycleT += dt;
    // Sales trickle continuously on dry plots.
    this.sellTrickle(dt);
    // Boat arrival.
    if (this.boatIn && !this.boatWasIn) {
      this.events.push({ kind: 'dock' });
      if (this.crew.has('fisher')) {
        for (const plot of this.plots) {
          const b = plot.building;
          if (b && (b.trade === 'fish' || b.trade === 'crab')) {
            const cap = TRADE_BY_ID[b.trade].capacity + (b.upgraded && TRADE_BY_ID[b.trade].upgrade.kind === 'capacity' ? TRADE_BY_ID[b.trade].upgrade.amount : 0);
            b.stock = Math.min(cap, b.stock + 12);
          }
        }
      }
    }
    this.boatWasIn = this.boatIn;
    // Flood crossings.
    this.resolveFloods();
    if (this.cycleT >= CYCLE_SECONDS) {
      this.cycleT -= CYCLE_SECONDS;
      this.endCycle();
    }
    if (this.shells > this.stats.bestShells) this.stats.bestShells = this.shells;
    if (this.day <= 14 && this.shells > this.stats.bestShellsBy14) this.stats.bestShellsBy14 = this.shells;
  }

  sellTrickle(dt) {
    const demand = this.phase.demand * this.cycleDemandMul;
    const repFactor = 0.55 + this.reputation / 130;
    const hawker = this.crew.has('hawker') ? 1.15 : 1;
    for (let i = 0; i < this.plots.length; i++) {
      const plot = this.plots[i];
      const b = plot.building;
      if (!b || b.stock <= 0 || this.plotFlooded(plot)) continue;
      const trade = TRADE_BY_ID[b.trade];
      let rate = (trade.sales / CYCLE_SECONDS) * demand * repFactor * hawker;
      if (this.crew.has('cook') && (b.trade === 'tea' || b.trade === 'crab')) rate *= 1.25;
      b.saleAcc += rate * dt;
      while (b.saleAcc >= 1 && b.stock > 0) {
        b.saleAcc -= 1;
        b.stock -= 1;
        const prices = tradePrices(b.trade);
        const priceMul = b.upgraded && trade.upgrade.kind === 'price' ? 1 + trade.upgrade.amount : 1;
        const gain = Math.round(prices.sale * priceMul);
        this.shells += gain;
        this.stats.incomeTotal += gain;
        this.cycleGross += gain;
        b.income += gain;
        this.stats.soldTotal += 1;
        this.stats.customersTotal += 1;
        if (this.events.length < 60) this.events.push({ kind: 'coin', plot: i, amount: gain });
      }
    }
  }

  resolveFloods() {
    const w = this.water;
    for (let i = 0; i < this.plots.length; i++) {
      const plot = this.plots[i];
      const b = plot.building;
      if (!b) continue;
      const flooded = w > this.threshold(plot);
      if (flooded && !b.floodedNow) {
        b.floodedNow = true;
        if (this.day >= SEASON_DAYS) this.stats.kingFlooded.add(i);
        let loss = Math.floor(b.stock * FLOOD_LOSS_FRAC);
        if (this.crew.has('porter')) loss = Math.floor(loss / 2);
        if (this.crew.has('watchman') && this.watchmanUsedCycle !== this.cycleIndex && b.stock > 0) {
          // The watchman saves the single lowest stocked stall per cycle.
          const lowest = this.plots
            .filter((p) => p.building && p.building.stock > 0 && w > this.threshold(p))
            .sort((a, z) => this.threshold(a) - this.threshold(z))[0];
          if (lowest === plot) { loss = 0; this.watchmanUsedCycle = this.cycleIndex; }
        }
        if (loss > 0) {
          b.stock -= loss;
          const value = Math.round(loss * tradePrices(b.trade).sale);
          this.stats.floodLossTotal += loss;
          this.stats.floodLossValue += value;
          this.stats.plotFloodLoss[i] += loss;
          this.dayFloodValue += value;
          this.events.push({ kind: 'loss', plot: i, amount: loss, value });
          const peak = this.amp;
          const needed = TIERS.findIndex((t) => ELEV_HEIGHT[plot.elev] + t.floor > peak);
          const cur = { day: this.day, cycle: this.cycleIndex, value, units: loss, plot: i, trade: b.trade, tier: b.tier, neededTier: needed };
          if (!this.stats.worstFlood || value > this.stats.worstFlood.value) this.stats.worstFlood = cur;
          // Accumulate the worst single CYCLE flood for the ledger panel.
          if (!this._cycleFlood || this._cycleFlood.cycle !== this.cycleIndex) this._cycleFlood = { cycle: this.cycleIndex, day: this.day, value: 0, units: 0, biggest: cur };
          this._cycleFlood.value += value;
          this._cycleFlood.units += loss;
          if (value > this._cycleFlood.biggest.value) this._cycleFlood.biggest = cur;
          if (!this.stats.worstFloodCycle || this._cycleFlood.value > this.stats.worstFloodCycle.value) {
            this.stats.worstFloodCycle = { ...this._cycleFlood };
          }
        }
      } else if (!flooded && b.floodedNow) {
        b.floodedNow = false;
      }
    }
  }

  endCycle() {
    const net = this.shells - this.cycleStartShells;
    this.stats.cycleProfit.push(net);
    if (this.cycleGross > this.stats.bestCycleGross) this.stats.bestCycleGross = this.cycleGross;
    this.cycleGross = 0;
    this.cycleStartShells = this.shells;
    this.cycleDemandMul = 0.92 + this.rng() * 0.16;
    this.checkGoals();
    if (this.cycleInDay === 0) {
      this.cycleInDay = 1;
    } else {
      this.cycleInDay = 0;
      this.endDay();
    }
  }

  endDay() {
    // Upkeep + wages, spoilage, reputation.
    const clerkMul = this.crew.has('clerk') ? 0.9 : 1;
    let dayCost = 0;
    for (const plot of this.plots) {
      const b = plot.building;
      if (!b) continue;
      const up = Math.round(TRADE_BY_ID[b.trade].upkeep * clerkMul);
      dayCost += up;
      b.costs += up;
      const prices = tradePrices(b.trade);
      b.stock = Math.floor(b.stock * (1 - prices.spoil * 0.3));
    }
    let wages = 0;
    for (const id of this.crew) wages += CREW_BY_ID[id].wage;
    dayCost += wages;
    this.shells -= dayCost;
    this.stats.costTotal += dayCost;
    if (this.dayFloodValue > 900) this.reputation -= 4;
    else if (this.dayFloodValue === 0) this.reputation += 2;
    this.reputation = Math.max(5, Math.min(100, this.reputation));
    this.dayFloodValue = 0;
    this.day += 1;
    if (this.day > SEASON_DAYS) this.finishSeason();
  }

  finishSeason() {
    this.seasonOver = true;
    this.day = SEASON_DAYS;
    const floodedKing = this.stats.kingFlooded.size;
    this.standingAtEnd = this.ownedCount - floodedKing;
    if (this.stats.floodLossTotal < 150 && !this.goalsDone.has('dryseason')) {
      this.goalsDone.add('dryseason');
      const g = GOALS.find((x) => x.id === 'dryseason');
      this.shells += g.bonus; this.stats.goalsPaid += g.bonus;
    }
    if (this.ownedCount >= 18 && !this.goalsDone.has('king')) {
      this.goalsDone.add('king');
      const g = GOALS.find((x) => x.id === 'king');
      this.shells += g.bonus; this.stats.goalsPaid += g.bonus;
    }
    this.checkGoals();
  }

  // Plain-data snapshot for save games.
  snapshot() {
    return {
      seed: this.seed, shells: this.shells, day: this.day, cycleInDay: this.cycleInDay,
      cycleT: this.cycleT, reputation: this.reputation, seasonOver: this.seasonOver,
      crew: [...this.crew], goalsDone: [...this.goalsDone],
      plots: this.plots.map((p) => (p.building ? { ...p.building, saleAcc: 0 } : null)),
      stats: { ...this.stats, plotFloodLoss: [...this.stats.plotFloodLoss], kingFlooded: [...this.stats.kingFlooded], cycleProfit: [...this.stats.cycleProfit] },
      cycleStartShells: this.cycleStartShells, standingAtEnd: this.standingAtEnd,
    };
  }
  restore(snap) {
    this.reset(snap.seed);
    this.shells = snap.shells; this.day = snap.day; this.cycleInDay = snap.cycleInDay;
    this.cycleT = snap.cycleT; this.reputation = snap.reputation; this.seasonOver = snap.seasonOver;
    this.crew = new Set(snap.crew); this.goalsDone = new Set(snap.goalsDone);
    snap.plots.forEach((b, i) => { this.plots[i].building = b ? { ...b, saleAcc: 0, floodedNow: false } : null; });
    Object.assign(this.stats, snap.stats);
    this.stats.plotFloodLoss = [...snap.stats.plotFloodLoss];
    this.stats.kingFlooded = new Set(snap.stats.kingFlooded);
    this.stats.cycleProfit = [...snap.stats.cycleProfit];
    this.cycleStartShells = snap.cycleStartShells;
    this.standingAtEnd = snap.standingAtEnd;
  }
}
