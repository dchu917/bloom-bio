import { readFileSync } from "fs";
import { join } from "path";

const PRICES_DIR = join(process.cwd(), "public/data/prices");

// ── Types ──────────────────────────────────────────────────────────────

interface PriceIndexEntry {
  file: string;
  trading_days: number;
  start: string;
  end: string;
  catalyst_dates: string[];
}

interface PriceRow {
  date: string;
  close: number;
}

// ── Caches ─────────────────────────────────────────────────────────────

let indexCache: Record<string, PriceIndexEntry> | null = null;
const tickerCache = new Map<string, PriceRow[]>();

// ── Loaders ────────────────────────────────────────────────────────────

export function loadPriceIndex(): Record<string, PriceIndexEntry> {
  if (indexCache) return indexCache;
  const raw = readFileSync(join(PRICES_DIR, "index.json"), "utf-8");
  indexCache = JSON.parse(raw) as Record<string, PriceIndexEntry>;
  return indexCache;
}

export function loadTickerPrices(ticker: string): PriceRow[] {
  const cached = tickerCache.get(ticker);
  if (cached) return cached;

  const index = loadPriceIndex();
  const entry = index[ticker];
  if (!entry) return [];

  const csv = readFileSync(join(PRICES_DIR, entry.file), "utf-8");
  const lines = csv.trim().split("\n");
  // Skip header: Date,Close,High,Low,Open,Volume
  const rows: PriceRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",");
    const date = cols[0];
    const close = parseFloat(cols[1]);
    if (date && !isNaN(close)) {
      rows.push({ date, close });
    }
  }
  // Already sorted chronologically from CSV, but ensure
  rows.sort((a, b) => a.date.localeCompare(b.date));
  tickerCache.set(ticker, rows);
  return rows;
}

// ── Queries ────────────────────────────────────────────────────────────

/**
 * Get closing price for a ticker on a specific date.
 * If the exact date isn't found, returns the most recent prior close.
 * Returns null if no price data exists before the date.
 */
export function getClosingPrice(
  ticker: string,
  date: string
): number | null {
  const rows = loadTickerPrices(ticker);
  if (rows.length === 0) return null;

  // Binary search for the largest date <= target
  let lo = 0;
  let hi = rows.length - 1;
  let best = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (rows[mid].date <= date) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  return best >= 0 ? rows[best].close : null;
}

/**
 * Get all unique trading days across given tickers between two dates.
 * startDate is exclusive, endDate is inclusive.
 */
export function getUnionTradingDays(
  tickers: string[],
  startDate: string,
  endDate: string
): string[] {
  const daySet = new Set<string>();

  for (const ticker of tickers) {
    const rows = loadTickerPrices(ticker);
    for (const row of rows) {
      if (row.date > startDate && row.date <= endDate) {
        daySet.add(row.date);
      }
    }
  }

  return [...daySet].sort();
}
