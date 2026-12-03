// EBBTIDE data tables: every number the simulation runs on lives here —
// trades, stilt tiers, goods, crew, moon phases and season goals.
// Nothing in this file draws or decides; it only declares.

// Stilt tiers: floor height is measured in tide units. A building floods when
// the water height passes plot elevation + floor height.
export const TIERS = [
  { id: 'mud',   name: 'MUD FLOOR',  floor: 0.70, costMul: 1.0, short: 'T1' },
  { id: 'stilt', name: 'STILT',      floor: 1.40, costMul: 1.7, short: 'T2' },
  { id: 'tower', name: 'TOWER',      floor: 2.10, costMul: 2.8, short: 'T3' },
];

// Plot elevations on the 6x4 flat: LOW front-left, HIGH back-right, so a
// rising tide takes the board diagonally. 6 LOW, 12 MID, 6 HIGH.
export const ELEV_NAMES = ['LOW', 'MID', 'HIGH'];
export const ELEV_HEIGHT = [0, 0.45, 0.9];
export const PLOT_ELEV = [
  // row 0 is the BACK row (drawn top), row 3 the FRONT row.
  [1, 1, 2, 2, 2, 2],
  [0, 1, 1, 1, 2, 2],
  [0, 0, 1, 1, 1, 1],
  [0, 0, 0, 1, 1, 1],
];

// The eight trades. baseCost is the MUD-tier build price; capacity is stock
// units; sales is units sold per dry cycle at the listed goods' prices.
export const TRADES = [
  { id: 'fish',    name: 'FISH MARKET', baseCost: 120, capacity: 40, upkeep: 6, sales: 6, hue: '#2E8FE8',
    blurb: 'Net-draped A-frame. The first stall every tide-market builds.',
    upgrade: { name: 'Ice Boxes', cost: 90, kind: 'capacity', amount: 18, text: '+18 capacity' } },
  { id: 'crab',    name: 'CRAB HOUSE', baseCost: 150, capacity: 36, upkeep: 7, sales: 5, hue: '#F97A1E',
    blurb: 'Wide low canopy, baskets of crabs stacked to the roof beam.',
    upgrade: { name: 'Second Canopy', cost: 110, kind: 'price', amount: 0.15, text: '+15% prices' } },
  { id: 'pearl',   name: 'PEARL KIOSK', baseCost: 220, capacity: 24, upkeep: 9, sales: 3, hue: '#FFF3D6',
    blurb: 'Domed kiosk. Few sales, fat margins, no patience for floods.',
    upgrade: { name: 'Velvet Trays', cost: 160, kind: 'price', amount: 0.2, text: '+20% prices' } },
  { id: 'spice',   name: 'SPICE STALL', baseCost: 130, capacity: 38, upkeep: 5, sales: 6, hue: '#E5484D',
    blurb: 'Striped awning over open sacks. Smells like money at low tide.',
    upgrade: { name: 'Brass Scales', cost: 85, kind: 'capacity', amount: 16, text: '+16 capacity' } },
  { id: 'cloth',   name: 'CLOTH HALL', baseCost: 180, capacity: 30, upkeep: 8, sales: 4, hue: '#7C5CD6',
    blurb: 'Tall banners over dry bolts of cloth. Water is the enemy.',
    upgrade: { name: 'Banner Poles', cost: 120, kind: 'price', amount: 0.15, text: '+15% prices' } },
  { id: 'tea',     name: 'TEA HOUSE', baseCost: 160, capacity: 34, upkeep: 7, sales: 5, hue: '#3FA46A',
    blurb: 'Tiered roof, steam always rising. The crowd lingers and spends.',
    upgrade: { name: 'Steam Kitchen', cost: 115, kind: 'capacity', amount: 15, text: '+15 capacity' } },
  { id: 'salt',    name: 'SALT STORE', baseCost: 100, capacity: 44, upkeep: 4, sales: 7, hue: '#D9F2FB',
    blurb: 'White pyramids of salt. Cheap, heavy, sells every single tide.',
    upgrade: { name: 'Dry Loft', cost: 70, kind: 'capacity', amount: 20, text: '+20 capacity' } },
  { id: 'lantern', name: 'LANTERN SHOP', baseCost: 200, capacity: 26, upkeep: 8, sales: 3, hue: '#F5C61D',
    blurb: 'Lanterns strung tier over tier. At dusk it outshines the moon.',
    upgrade: { name: 'Glass Panes', cost: 140, kind: 'price', amount: 0.2, text: '+20% prices' } },
];
export const TRADE_BY_ID = Object.fromEntries(TRADES.map((t) => [t.id, t]));

// The eighteen goods. wholesale is what boats charge at flood; sale is what
// the crowd pays at ebb; spoil is the fraction lost overnight.
export const GOODS = [
  { id: 'sardine',   name: 'Sardine',      trade: 'fish',    wholesale: 2,  sale: 5,   spoil: 0.18 },
  { id: 'mackerel',  name: 'Mackerel',     trade: 'fish',    wholesale: 3,  sale: 7,   spoil: 0.17 },
  { id: 'squid',     name: 'Squid',        trade: 'fish',    wholesale: 4,  sale: 9,   spoil: 0.19 },
  { id: 'mudcrab',   name: 'Mud Crab',     trade: 'crab',    wholesale: 5,  sale: 11,  spoil: 0.13 },
  { id: 'shrimp',    name: 'Shrimp',       trade: 'crab',    wholesale: 4,  sale: 9,   spoil: 0.18 },
  { id: 'riverpearl',name: 'River Pearl',  trade: 'pearl',   wholesale: 36, sale: 58,  spoil: 0.02 },
  { id: 'seapearl',  name: 'Sea Pearl',    trade: 'pearl',   wholesale: 64, sale: 108, spoil: 0.02 },
  { id: 'pepper',    name: 'Pepper',       trade: 'spice',   wholesale: 3,  sale: 7,   spoil: 0.05 },
  { id: 'turmeric',  name: 'Turmeric',     trade: 'spice',   wholesale: 2,  sale: 5,   spoil: 0.05 },
  { id: 'chili',     name: 'Dried Chili',  trade: 'spice',   wholesale: 3,  sale: 8,   spoil: 0.04 },
  { id: 'cotton',    name: 'Cotton Cloth', trade: 'cloth',   wholesale: 12,  sale: 17,  spoil: 0.03 },
  { id: 'silk',      name: 'Silk Cloth',   trade: 'cloth',   wholesale: 22, sale: 34,  spoil: 0.03 },
  { id: 'tealeaf',   name: 'Tea Leaf',     trade: 'tea',     wholesale: 4,  sale: 9,   spoil: 0.05 },
  { id: 'sugarcake', name: 'Sugar Cake',   trade: 'tea',     wholesale: 3,  sale: 7,   spoil: 0.11 },
  { id: 'seasalt',   name: 'Sea Salt',     trade: 'salt',    wholesale: 1,  sale: 3,   spoil: 0.01 },
  { id: 'rocksalt',  name: 'Rock Salt',    trade: 'salt',    wholesale: 2,  sale: 5,   spoil: 0.01 },
  { id: 'paperlamp', name: 'Paper Lantern',trade: 'lantern', wholesale: 10,  sale: 15,  spoil: 0.06 },
  { id: 'oillamp',   name: 'Oil Lamp',     trade: 'lantern', wholesale: 15, sale: 23,  spoil: 0.04 },
];
export const GOODS_BY_TRADE = {};
for (const g of GOODS) (GOODS_BY_TRADE[g.trade] ??= []).push(g);

// Weighted averages a building actually trades at (its goods mixed evenly).
export function tradePrices(tradeId) {
  const list = GOODS_BY_TRADE[tradeId];
  const avg = (k) => list.reduce((s, g) => s + g[k], 0) / list.length;
  return { wholesale: avg('wholesale'), sale: avg('sale'), spoil: avg('spoil') };
}

// The six crew roles. Wages are per day; effects are applied by the sim.
export const CREW = [
  { id: 'fisher',   name: 'FISHER',   wage: 8,  text: 'Restocks fish & crab stalls free at every flood (up to 12 units each).' },
  { id: 'porter',   name: 'PORTER',   wage: 7,  text: 'Carries stock uphill before a flood: flood losses halved.' },
  { id: 'cook',     name: 'COOK',     wage: 9,  text: 'Tea House and Crab House sell 25% faster; the crowd lingers.' },
  { id: 'hawker',   name: 'HAWKER',   wage: 6,  text: 'Every stall sells 15% faster — his voice carries over water.' },
  { id: 'watchman', name: 'WATCHMAN', wage: 7,  text: 'Before each flood he empties the lowest stocked stall to safety.' },
  { id: 'clerk',    name: 'CLERK',    wage: 10, text: 'Keeps the ledger tight: all upkeep costs 10% less.' },
];
export const CREW_BY_ID = Object.fromEntries(CREW.map((c) => [c.id, c]));

// Eight moon phases over the 28-day season. amp is the peak water height in
// tide units; demand scales what the crowd will buy that phase.
export const PHASES = [
  { name: 'NEW MOON',     glyph: '●', amp: 1.05, demand: 0.90 },
  { name: 'WAXING CRESCENT', glyph: '☽', amp: 1.30, demand: 0.97 },
  { name: 'FIRST QUARTER', glyph: '◐', amp: 1.55, demand: 1.05 },
  { name: 'WAXING GIBBOUS', glyph: '◔', amp: 1.72, demand: 1.12 },
  { name: 'FULL MOON',    glyph: '○', amp: 1.82, demand: 1.18 },
  { name: 'WANING GIBBOUS', glyph: '◕', amp: 1.70, demand: 1.10 },
  { name: 'LAST QUARTER', glyph: '◑', amp: 1.40, demand: 1.00 },
  { name: 'WANING CRESCENT', glyph: '☾', amp: 1.15, demand: 0.93 },
];
export const KING_AMP = 2.35;
export const SEASON_DAYS = 28;
export const CYCLES_PER_DAY = 2;

export function phaseOfDay(day) {
  return PHASES[Math.min(7, Math.floor((day - 1) / 3.5))];
}
export function ampOfDay(day) {
  if (day >= SEASON_DAYS) return KING_AMP;
  return phaseOfDay(day).amp;
}

// Twenty season goals. `metric` reads the sim's stats/state; target is the
// number the progress fraction counts toward; bonus is paid on completion.
export const GOALS = [
  { id: 'stalls6',   text: 'Own 6 stalls',                    target: 6,    bonus: 100, metric: (s) => s.ownedCount },
  { id: 'stalls12',  text: 'Own 12 stalls',                   target: 12,   bonus: 200, metric: (s) => s.ownedCount },
  { id: 'stalls20',  text: 'Own 20 stalls',                   target: 20,   bonus: 400, metric: (s) => s.ownedCount },
  { id: 'bank1500',  text: 'Bank 1,500 shells',               target: 1500, bonus: 100, metric: (s) => s.stats.bestShells },
  { id: 'bank3000',  text: 'Bank 3,000 shells by day 14',     target: 3000, bonus: 200, metric: (s) => s.stats.bestShellsBy14 },
  { id: 'bank6000',  text: 'Bank 6,000 shells',               target: 6000, bonus: 350, metric: (s) => s.stats.bestShells },
  { id: 'sold300',   text: 'Sell 300 goods',                  target: 300,  bonus: 120, metric: (s) => s.stats.soldTotal },
  { id: 'sold900',   text: 'Sell 900 goods',                  target: 900,  bonus: 250, metric: (s) => s.stats.soldTotal },
  { id: 'dryseason', text: 'Lose under 150 stock to floods',  target: 150,  bonus: 300, metric: (s) => Math.max(0, 150 - s.stats.floodLossTotal), invert: true },
  { id: 'towers4',   text: 'Build 4 TOWER stalls',            target: 4,    bonus: 180, metric: (s) => s.tierCount(2) },
  { id: 'stilts8',   text: 'Build 8 STILT or TOWER stalls',   target: 8,    bonus: 150, metric: (s) => s.tierCount(1) + s.tierCount(2) },
  { id: 'crew3',     text: 'Hire 3 crew',                     target: 3,    bonus: 100, metric: (s) => s.crew.size },
  { id: 'crew6',     text: 'Hire all 6 crew roles',           target: 6,    bonus: 220, metric: (s) => s.crew.size },
  { id: 'upg5',      text: 'Upgrade 5 buildings',             target: 5,    bonus: 150, metric: (s) => s.upgradeCount },
  { id: 'upg10',     text: 'Upgrade 10 buildings',            target: 10,   bonus: 280, metric: (s) => s.upgradeCount },
  { id: 'cycle800',  text: 'Earn 500 shells in one tide',     target: 500,  bonus: 200, metric: (s) => s.stats.bestCycleGross },
  { id: 'crowd2000', text: 'Serve 2,000 customers',           target: 2000, bonus: 200, metric: (s) => s.stats.customersTotal },
  { id: 'rep90',     text: 'Reach reputation 90',             target: 90,   bonus: 180, metric: (s) => Math.floor(s.reputation) },
  { id: 'high6',     text: 'Own every HIGH plot (6)',         target: 6,    bonus: 250, metric: (s) => s.highOwned },
  { id: 'king',      text: 'Face the King Tide owning 18+ stalls', target: 18, bonus: 500, metric: (s) => (s.seasonOver ? s.ownedCount : 0) },
];
