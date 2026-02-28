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

interface CatalystEntry {
  scenario: CatalystScenario;
  revealed: boolean;
  trade: Trade | undefined;
}

interface DayData {
  day: number;
  catalysts: CatalystEntry[];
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

  // Map ticker -> position P&L (only when done)
  const tickerPnl = new Map<string, number>();
  if (isDone) {
    for (const pos of positions) {
      tickerPnl.set(pos.ticker, (tickerPnl.get(pos.ticker) ?? 0) + pos.pnl);
    }
  }

  const days: DayData[] = [];
  let cumPnl = 0;

  for (let i = 0; i < firstDay; i++) {
    days.push({ day: 0, catalysts: [], dayPnl: 0, cumulativePnl: 0 });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const scenariosForDay = dateMap.get(d) ?? [];
    let dayPnl = 0;

    const catalysts: CatalystEntry[] = scenariosForDay.map((s) => {
      const revealed =
        isDone ||
        analyzedTickers.has(s.ticker) ||
        trades.some((t) => t.ticker === s.ticker);
      const trade = trades.find((t) => t.ticker === s.ticker);

      if (revealed && isDone) {
        dayPnl += tickerPnl.get(s.ticker) ?? 0;
      }

      return { scenario: s, revealed, trade };
    });

    cumPnl += dayPnl;
    days.push({ day: d, catalysts, dayPnl, cumulativePnl: cumPnl });
  }

  return days;
}

/** Find the day number the agent is currently on */
function getCurrentDay(
  scenarios: CatalystScenario[],
  trades: Trade[],
  analyzedTickers: Set<string>,
  isRunning: boolean,
  isDone: boolean
): number | null {
  if (isDone) {
    // Return the last catalyst day
    const last = scenarios[scenarios.length - 1];
    if (!last) return null;
    return new Date(last.catalyst_date + "T00:00:00").getDate();
  }
  if (!isRunning) return null;

  // Find latest touched scenario's day
  const sorted = [...scenarios].sort(
    (a, b) => new Date(a.catalyst_date).getTime() - new Date(b.catalyst_date).getTime()
  );
  for (let i = sorted.length - 1; i >= 0; i--) {
    const s = sorted[i];
    if (analyzedTickers.has(s.ticker) || trades.some((t) => t.ticker === s.ticker)) {
      return new Date(s.catalyst_date + "T00:00:00").getDate();
    }
  }
  return null;
}

// ── Component ──────────────────────────────────────────────────────────

export function CatalystCalendar({
  scenarios,
  trades,
  positions,
  analyzedTickers,
  isRunning,
  isDone,
}: {
  scenarios: CatalystScenario[];
  trades: Trade[];
  positions: Position[];
  analyzedTickers: Set<string>;
  isRunning: boolean;
  isDone: boolean;
}) {
  const days = useMemo(
    () => buildCalendar(scenarios, trades, positions, analyzedTickers, isDone),
    [scenarios, trades, positions, analyzedTickers, isDone]
  );

  const currentDay = useMemo(
    () => getCurrentDay(scenarios, trades, analyzedTickers, isRunning, isDone),
    [scenarios, trades, analyzedTickers, isRunning, isDone]
  );

  const totalCatalysts = scenarios.length;
  const revealedCount = days.reduce(
    (n, d) => n + d.catalysts.filter((c) => c.revealed).length,
    0
  );
  const tradesPlaced = trades.length;
  const totalPnl = isDone ? days[days.length - 1]?.cumulativePnl ?? 0 : 0;

  // For cumulative P&L chart - only catalyst days with revealed entries
  const catalystDaysWithPnl = days.filter(
    (d) => d.catalysts.length > 0 && d.catalysts.some((c) => c.revealed)
  );

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold text-gray-900">March 2026</h3>
        <div className="flex items-center gap-2">
          {(isRunning || isDone) && (
            <span className="text-xs text-gray-400">
              {revealedCount}/{totalCatalysts} catalysts
              {tradesPlaced > 0 && ` \u00B7 ${tradesPlaced} trades`}
            </span>
          )}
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
      </div>

      {/* Calendar grid */}
      <div className="grid grid-cols-7 gap-px bg-gray-100 rounded-xl overflow-hidden">
        {/* Weekday headers */}
        {WEEKDAYS.map((wd) => (
          <div
            key={wd}
            className="bg-gray-50 text-center py-1.5 text-[10px] font-semibold text-gray-400 uppercase"
          >
            {wd}
          </div>
        ))}

        {/* Day cells */}
        {days.map((d, i) => {
          if (d.day === 0) {
            return <div key={`empty-${i}`} className="bg-white min-h-[72px]" />;
          }

          const hasCatalyst = d.catalysts.length > 0;
          const hasRevealed = d.catalysts.some((c) => c.revealed);
          const isCurrentDay = currentDay === d.day;
          const isPast = currentDay != null && d.day < currentDay;
          const hasPnl = isDone && d.dayPnl !== 0;

          return (
            <div
              key={d.day}
              className={`min-h-[72px] p-1.5 relative transition-colors ${
                isCurrentDay && isRunning
                  ? "bg-blue-50 ring-2 ring-inset ring-blue-400"
                  : isCurrentDay && isDone
                  ? "bg-blue-50/50 ring-2 ring-inset ring-blue-300"
                  : isPast && hasRevealed
                  ? "bg-gray-50/50"
                  : "bg-white"
              }`}
            >
              {/* Day number */}
              <div className="flex items-center gap-1 mb-1">
                <span
                  className={`text-xs font-medium ${
                    isCurrentDay
                      ? "text-blue-700 font-bold"
                      : hasCatalyst
                      ? "text-gray-900"
                      : "text-gray-300"
                  }`}
                >
                  {d.day}
                </span>
                {/* Catalyst dot indicator — always visible for catalyst days */}
                {hasCatalyst && !hasRevealed && (
                  <div className="flex gap-0.5">
                    {d.catalysts.map((c) => (
                      <div
                        key={c.scenario.ticker}
                        className={`w-1.5 h-1.5 rounded-full ${
                          isCurrentDay && isRunning
                            ? "bg-blue-300 animate-pulse"
                            : "bg-gray-300"
                        }`}
                      />
                    ))}
                  </div>
                )}
                {/* Pulsing indicator on current day */}
                {isCurrentDay && isRunning && (
                  <span className="relative flex h-1.5 w-1.5 ml-auto">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-blue-500" />
                  </span>
                )}
              </div>

              {/* Catalyst tickers */}
              {hasCatalyst && (
                <div className="space-y-0.5">
                  {d.catalysts.map((c) => {
                    if (!c.revealed) {
                      // Show dim placeholder for upcoming catalysts
                      return (
                        <div
                          key={c.scenario.ticker}
                          className="text-[9px] px-1 py-0.5 rounded bg-gray-50 text-gray-300 truncate"
                        >
                          Catalyst
                        </div>
                      );
                    }

                    const isBullish =
                      c.trade &&
                      (c.trade.direction === "long" || c.trade.direction === "call");
                    const isBearish =
                      c.trade &&
                      (c.trade.direction === "short" || c.trade.direction === "put");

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
                    d.dayPnl > 0 ? "text-emerald-600" : "text-red-600"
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
      {isDone && catalystDaysWithPnl.length > 0 && (
        <div className="mt-4">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-gray-400 mb-2">
            Cumulative P&L by Catalyst Day
          </div>
          <div className="flex items-end gap-1 h-16">
            {catalystDaysWithPnl.map((d) => {
              const maxAbs = Math.max(
                ...catalystDaysWithPnl.map((dd) => Math.abs(dd.cumulativePnl)),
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
                    title={`Mar ${d.day}: ${formatMoney(d.cumulativePnl)} cumulative`}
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
