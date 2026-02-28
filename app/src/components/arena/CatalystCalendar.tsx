"use client";

import { useMemo } from "react";
import { CatalystScenario, Trade, Position } from "@/lib/agent/types";

// ── Helpers ────────────────────────────────────────────────────────────

function formatMoney(value: number): string {
  if (Math.abs(value) >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (Math.abs(value) >= 1_000) return `$${(value / 1_000).toFixed(0)}K`;
  return `$${value.toFixed(0)}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

interface DayData {
  day: number;
  catalysts: { scenario: CatalystScenario; revealed: boolean }[];
  trades: Trade[];
  dayPnl: number;
  cumulativePnl: number;
}

function buildCalendar(
  scenarios: CatalystScenario[],
  trades: Trade[],
  positions: Position[],
  analyzedTickers: Set<string>,
  isDone: boolean
): DayData[] {
  const year = 2026;
  const month = 2; // 0-indexed: March
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // Map catalyst_date -> scenarios
  const dateMap = new Map<number, CatalystScenario[]>();
  for (const s of scenarios) {
    const d = new Date(s.catalyst_date + "T00:00:00");
    if (d.getMonth() === month && d.getFullYear() === year) {
      const day = d.getDate();
      const list = dateMap.get(day) ?? [];
      list.push(s);
      dateMap.set(day, list);
    }
  }

  // Map ticker -> trade
  const tickerTrades = new Map<string, Trade[]>();
  for (const t of trades) {
    const list = tickerTrades.get(t.ticker) ?? [];
    list.push(t);
    tickerTrades.set(t.ticker, list);
  }

  // Map ticker -> position P&L (only when done)
  const tickerPnl = new Map<string, number>();
  if (isDone) {
    for (const pos of positions) {
      tickerPnl.set(
        pos.ticker,
        (tickerPnl.get(pos.ticker) ?? 0) + pos.pnl
      );
    }
  }

  const days: DayData[] = [];
  let cumPnl = 0;

  for (let i = 0; i < firstDay; i++) {
    days.push({ day: 0, catalysts: [], trades: [], dayPnl: 0, cumulativePnl: 0 });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const scenariosForDay = dateMap.get(d) ?? [];
    const dayTrades: Trade[] = [];
    let dayPnl = 0;

    const catalysts = scenariosForDay.map((s) => {
      const revealed =
        isDone ||
        analyzedTickers.has(s.ticker) ||
        trades.some((t) => t.ticker === s.ticker);

      if (revealed) {
        const ts = tickerTrades.get(s.ticker) ?? [];
        dayTrades.push(...ts);
        if (isDone) {
          dayPnl += tickerPnl.get(s.ticker) ?? 0;
        }
      }

      return { scenario: s, revealed };
    });

    cumPnl += dayPnl;
    days.push({ day: d, catalysts, trades: dayTrades, dayPnl, cumulativePnl: cumPnl });
  }

  return days;
}

// ── Component ──────────────────────────────────────────────────────────

export function CatalystCalendar({
  scenarios,
  trades,
  positions,
  analyzedTickers,
  isDone,
}: {
  scenarios: CatalystScenario[];
  trades: Trade[];
  positions: Position[];
  analyzedTickers: Set<string>;
  isDone: boolean;
}) {
  const days = useMemo(
    () => buildCalendar(scenarios, trades, positions, analyzedTickers, isDone),
    [scenarios, trades, positions, analyzedTickers, isDone]
  );

  const revealedDays = days.filter((d) =>
    d.catalysts.some((c) => c.revealed)
  );
  const totalCatalysts = scenarios.length;
  const revealedCount = days.reduce(
    (n, d) => n + d.catalysts.filter((c) => c.revealed).length,
    0
  );
  const tradesPlaced = trades.length;
  const totalPnl = isDone ? days[days.length - 1]?.cumulativePnl ?? 0 : 0;

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold text-gray-900">
          March 2026
        </h3>
        {isDone && (
          <div
            className={`text-xs font-bold px-2 py-1 rounded-lg ${
              totalPnl >= 0
                ? "bg-emerald-100 text-emerald-700"
                : "bg-red-100 text-red-700"
            }`}
          >
            {totalPnl >= 0 ? "+" : ""}
            {formatMoney(totalPnl)}
          </div>
        )}
      </div>

      {/* Summary chips */}
      <div className="flex gap-3 mb-4">
        <div className="text-xs text-gray-400">
          <span className="font-semibold text-gray-600">{revealedCount}</span>/{totalCatalysts} catalysts
        </div>
        {tradesPlaced > 0 && (
          <div className="text-xs text-gray-400">
            <span className="font-semibold text-gray-600">{tradesPlaced}</span> trades
          </div>
        )}
      </div>

      {/* Calendar grid */}
      <div className="grid grid-cols-7 gap-px bg-gray-100 rounded-xl overflow-hidden">
        {WEEKDAYS.map((wd) => (
          <div
            key={wd}
            className="bg-gray-50 text-center py-1.5 text-[10px] font-semibold text-gray-400 uppercase"
          >
            {wd}
          </div>
        ))}

        {days.map((d, i) => {
          if (d.day === 0) {
            return <div key={`empty-${i}`} className="bg-white min-h-[72px]" />;
          }

          const hasAnyCatalyst = d.catalysts.length > 0;
          const hasRevealed = d.catalysts.some((c) => c.revealed);
          const hasPnl = isDone && d.dayPnl !== 0;

          return (
            <div
              key={d.day}
              className="bg-white min-h-[72px] p-1.5 relative"
            >
              {/* Day number */}
              <div
                className={`text-xs font-medium mb-1 ${
                  hasRevealed
                    ? "text-gray-900"
                    : hasAnyCatalyst
                    ? "text-gray-400"
                    : "text-gray-300"
                }`}
              >
                {d.day}
              </div>

              {/* Catalyst tickers — only show revealed ones */}
              {hasAnyCatalyst && (
                <div className="space-y-0.5">
                  {d.catalysts.map((c) => {
                    if (!c.revealed) {
                      // Dim placeholder dot for unrevealed catalysts
                      return (
                        <div
                          key={c.scenario.ticker}
                          className="flex items-center gap-1"
                        >
                          <div className="w-1.5 h-1.5 rounded-full bg-gray-200" />
                          <span className="text-[9px] text-gray-300">???</span>
                        </div>
                      );
                    }

                    const trade = d.trades.find((t) => t.ticker === c.scenario.ticker);
                    const isBullish =
                      trade &&
                      (trade.direction === "long" || trade.direction === "call");
                    const isBearish =
                      trade &&
                      (trade.direction === "short" || trade.direction === "put");

                    return (
                      <div
                        key={c.scenario.ticker}
                        className={`text-[9px] font-semibold px-1 py-0.5 rounded truncate ${
                          isBullish
                            ? "bg-emerald-100 text-emerald-700"
                            : isBearish
                            ? "bg-red-100 text-red-700"
                            : "bg-purple-50 text-purple-600"
                        }`}
                        title={`${c.scenario.ticker} - ${c.scenario.company} (${c.scenario.drug_name})`}
                      >
                        {c.scenario.ticker}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* P&L badge */}
              {hasPnl && (
                <div
                  className={`absolute bottom-1 right-1 text-[8px] font-bold px-1 py-0.5 rounded ${
                    d.dayPnl > 0
                      ? "text-emerald-600"
                      : "text-red-600"
                  }`}
                >
                  {d.dayPnl > 0 ? "+" : ""}
                  {formatMoney(d.dayPnl)}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Cumulative P&L bar (only when done) */}
      {isDone && revealedDays.length > 0 && (
        <div className="mt-4">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-gray-400 mb-2">
            Cumulative P&L by Catalyst Day
          </div>
          <div className="flex items-end gap-1 h-16">
            {revealedDays.map((d) => {
              const maxAbs = Math.max(
                ...revealedDays.map((dd) => Math.abs(dd.cumulativePnl)),
                1
              );
              const height = Math.max(
                (Math.abs(d.cumulativePnl) / maxAbs) * 100,
                8
              );
              const isPositive = d.cumulativePnl >= 0;

              return (
                <div
                  key={d.day}
                  className="flex-1 flex flex-col items-center justify-end gap-0.5"
                >
                  <div
                    className={`w-full rounded-sm ${
                      isPositive ? "bg-emerald-400" : "bg-red-400"
                    }`}
                    style={{ height: `${height}%` }}
                    title={`Day ${d.day}: ${formatMoney(d.cumulativePnl)} cumulative`}
                  />
                  <span className="text-[8px] text-gray-400">{d.day}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
