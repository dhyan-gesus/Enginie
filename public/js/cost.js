// Rough repair costs, worked out from a parts range and typical shop hours, so that the
// numbers are transparent and anyone can redo them with their local labor rate.
//
// Fault parts prices are stored as US dollars. India prices aren't a currency conversion:
// parts for common Indian cars cost far less, so they're priced at about ₹25 for every US
// dollar, and labor at Indian rates. Checked against published Indian prices for alternators,
// brake pads, starters, timing chains and engine overhauls.

export const REGIONS = {
  in: {
    id: 'in',
    name: 'India',
    where: 'in India',
    currency: 'rupees',
    symbol: '₹',
    format: new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }),
    labor: { low: 400, high: 1000 },
    partsPerDollar: 25,
    bigStep: 100, // Rounds prices of ₹1,000 and up to the nearest hundred
    examples: { quote: 8000, secondOpinion: 10000 },
  },
  us: {
    id: 'us',
    name: 'US',
    where: 'in the US',
    currency: 'US dollars',
    symbol: '$',
    format: new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }),
    labor: { low: 110, high: 180 },
    partsPerDollar: 1,
    bigStep: 10,
    examples: { quote: 450, secondOpinion: 500 },
  },
};

const STORAGE_KEY = 'enginie-region';

/** India for phones set to Indian time or an Indian language, otherwise the US. */
export function detectRegion() {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone === 'Asia/Kolkata' || zone === 'Asia/Calcutta') return 'in';
    const languages = globalThis.navigator?.languages ?? [];
    if (languages.some((language) => /-IN$/i.test(language))) return 'in';
  } catch {
    // Fall through to the default.
  }
  return 'us';
}

function savedRegion() {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

let current = REGIONS[savedRegion()] ?? REGIONS[detectRegion()];

export const region = () => current;

export function setRegion(id, { remember = true } = {}) {
  current = REGIONS[id] ?? REGIONS.us;
  if (!remember) return;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, current.id);
  } catch {
    // Some private windows block storage. It's only a convenience.
  }
}

export const laborRate = () => current.labor;
const PARTS_MARKUP = 1.2; // Shops commonly charge more for parts than you'd pay yourself.

const roundPrice = (value) => {
  const step = value >= 1000 ? current.bigStep : 10;
  return Math.round(value / step) * step;
};

/** A price stored in US dollars, in the current region's money. */
export const localPrice = (dollars) => roundPrice(dollars * current.partsPerDollar);

export function partsCost(fault) {
  return { low: localPrice(fault.parts[0]), high: localPrice(fault.parts[1]) };
}

export function shopCost(fault, rate = laborRate()) {
  if (fault.noRepair) return null;
  const k = current.partsPerDollar;
  return {
    low: roundPrice(fault.parts[0] * k + fault.labor[0] * rate.low),
    high: roundPrice(fault.parts[1] * k * PARTS_MARKUP + fault.labor[1] * rate.high),
  };
}

export function diyCost(fault) {
  if (fault.noRepair || fault.diy === 'Shop only') return null;
  return partsCost(fault);
}

export const money = (value) => `${current.symbol}${current.format.format(Math.round(value))}`;
/** A price range. When the cheapest fix costs nothing (say, better fuel), it reads "up to" instead of "₹0 to". */
export const moneyRange = ({ low, high }, { start = false } = {}) =>
  Math.round(low) > 0 ? `${money(low)} to ${money(high)}` : `${start ? 'Up' : 'up'} to ${money(high)}`;

/**
 * Rewrites "$40 to $90" in fault tips into the current region's money. A comma only counts as part
 * of the number when three digits follow it, so "$25, can" keeps its comma.
 */
export const localizePrices = (text) => (current.partsPerDollar === 1 && current.symbol === '$'
  ? text
  : text.replace(/\$(\d{1,3}(?:,\d{3})+|\d+)/g, (_, amount) => money(localPrice(Number(amount.replace(/,/g, ''))))));

/** Compares a quote with the typical range, for the quote checker. */
export function judgeQuote(fault, quote, rate = laborRate()) {
  const range = shopCost(fault, rate);
  if (!range) return null;
  if (quote > range.high * 1.25) return { verdict: 'high', range };
  if (quote > range.high) return { verdict: 'upper', range };
  if (quote < range.low * 0.6) return { verdict: 'low', range };
  return { verdict: 'typical', range };
}
