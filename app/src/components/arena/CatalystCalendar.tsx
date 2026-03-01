"use client";

import { useMemo, useState, useEffect } from "react";
import { CatalystScenario, Trade, Position } from "@/lib/agent/types";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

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

/** Get the range of months that scenarios span */
function getMonthRange(scenarios: CatalystScenario[]): { year: number; month: number }[] {
  if (scenarios.length === 0) return [{ year: 2026, month: 2 }];
  const months = new Map<string, { year: number; month: number }>();
  for (const s of scenarios) {
    const d = new Date(s.catalyst_date + "T00:00:00");
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    if (!months.has(key)) months.set(key, { year: d.getFullYear(), month: d.getMonth() });
  }
  return [...months.values()].sort(
    (a, b) => a.year * 12 + a.month - (b.year * 12 + b.month)
  );
}

function buildCalendarForMonth(
  year: number,
  month: number,
  scenarios: CatalystScenario[],
  trades: Trade[],
  positions: Position[],
  analyzedTickers: Set<string>,
  isDone: boolean
): DayData[] {
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // Map catalyst_date -> scenarios for this month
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
  isDone: boolean,
  year: number,
  month: number
): number | null {
  if (isDone) {
    // Return the last catalyst day in this month
    const inMonth = scenarios.filter((s) => {
      const d = new Date(s.catalyst_date + "T00:00:00");
      return d.getMonth() === month && d.getFullYear() === year;
    });
    const last = inMonth[inMonth.length - 1];
    if (!last) return null;
    return new Date(last.catalyst_date + "T00:00:00").getDate();
  }
  if (!isRunning) return null;

  // Find latest touched scenario's day in this month
  const sorted = [...scenarios].sort(
    (a, b) => new Date(a.catalyst_date).getTime() - new Date(b.catalyst_date).getTime()
  );
  for (let i = sorted.length - 1; i >= 0; i--) {
    const s = sorted[i];
    const d = new Date(s.catalyst_date + "T00:00:00");
    if (d.getMonth() !== month || d.getFullYear() !== year) continue;
    if (analyzedTickers.has(s.ticker) || trades.some((t) => t.ticker === s.ticker)) {
      return d.getDate();
    }
  }
  return null;
}

// ── Trade Detail Panel ─────────────────────────────────────────────────

function DayDetailPanel({
  dayData,
  year,
  month,
  onClose,
}: {
  dayData: DayData;
  year: number;
  month: number;
  onClose: () => void;
}) {
  const dateStr = new Date(year, month, dayData.day).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div className="mt-3 bg-gray-50 rounded-xl border border-gray-200 p-4 relative">
      <button
        onClick={onClose}
        className="absolute top-3 right-3 text-gray-400 hover:text-gray-600 transition-colors"
      >
        <X size={16} />
      </button>

      <div className="text-sm font-semibold text-gray-900 mb-3">{dateStr}</div>

      {dayData.catalysts.length === 0 ? (
        <div className="text-xs text-gray-400">No catalysts on this date.</div>
      ) : (
        <div className="space-y-3">
          {dayData.catalysts.map((c) => {
            const isBullish =
              c.trade &&
              (c.trade.direction === "long" || c.trade.direction === "call");
            const isBearish =
              c.trade &&
              (c.trade.direction === "short" || c.trade.direction === "put");

            return (
              <div
                key={c.scenario.ticker}
                className="bg-white rounded-lg border border-gray-100 p-3"
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-sm font-bold text-gray-900 font-mono">
                    {c.scenario.ticker}
                  </span>
                  <span className="text-xs text-gray-500 truncate">
                    {c.scenario.company}
                  </span>
                  {c.trade && (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ml-auto shrink-0 ${
                        isBullish
                          ? "bg-emerald-100 text-emerald-700"
                          : isBearish
                          ? "bg-red-100 text-red-700"
                          : "bg-gray-100 text-gray-500"
                      }`}
                    >
                      {c.trade.direction.toUpperCase()}
                    </span>
                  )}
                </div>

                <div className="text-[10px] text-gray-400 mb-2">
                  {c.scenario.phase} &middot; {c.scenario.disease} {c.scenario.line} &middot; {c.scenario.drug_name}
                </div>

                {!c.revealed ? (
                  <div className="text-xs text-gray-300 italic">Not yet analyzed</div>
                ) : c.trade ? (
                  <div className="space-y-1">
                    <div className="flex items-center gap-3 text-xs">
                      <span className="text-gray-500">
                        {c.trade.shares.toLocaleString()} shares @ ${c.trade.price.toFixed(2)}
                      </span>
                      <span className="text-gray-500">
                        Notional: {formatMoney(c.trade.notional)}
                      </span>
                    </div>
                    <div className="text-xs text-gray-600 leading-relaxed">
                      {c.trade.reasoning}
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-gray-400 italic">Analyzed &mdash; no trade placed</div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {dayData.dayPnl !== 0 && (
        <div
          className={`mt-3 pt-2 border-t border-gray-200 text-xs font-bold ${
            dayData.dayPnl > 0 ? "text-emerald-600" : "text-red-600"
          }`}
        >
          Day P&L: {dayData.dayPnl > 0 ? "+" : ""}{formatMoney(dayData.dayPnl)}
        </div>
      )}
    </div>
  );
}

// ── Component ──────────────────────────────────────────────────────────

export function CatalystCalendar({
  scenarios,
  trades,
  positions,
  analyzedTickers,
  isRunning,
  isDone,
  currentAgentDate,
}: {
  scenarios: CatalystScenario[];
  trades: Trade[];
  positions: Position[];
  analyzedTickers: Set<string>;
  isRunning: boolean;
  isDone: boolean;
  currentAgentDate?: string | null;
}) {
  const monthRange = useMemo(() => getMonthRange(scenarios), [scenarios]);

  // Start on the first month that has catalysts
  const [monthIndex, setMonthIndex] = useState(0);
  const { year, month } = monthRange[monthIndex] ?? monthRange[0] ?? { year: 2026, month: 2 };

  const [selectedDay, setSelectedDay] = useState<number | null>(null);

  // Auto-navigate to the month containing the agent's current date
  useEffect(() => {
    if (!currentAgentDate) return;

    const d = new Date(currentAgentDate + "T00:00:00");
    const targetMonth = d.getMonth();
    const targetYear = d.getFullYear();

    const targetIndex = monthRange.findIndex(
      (m) => m.year === targetYear && m.month === targetMonth
    );
    if (targetIndex >= 0 && targetIndex !== monthIndex) {
      setMonthIndex(targetIndex);
    }
  }, [currentAgentDate, monthRange, monthIndex]);

  const days = useMemo(
    () => buildCalendarForMonth(year, month, scenarios, trades, positions, analyzedTickers, isDone),
    [year, month, scenarios, trades, positions, analyzedTickers, isDone]
  );

  const currentDay = useMemo(() => {
    // Use the agent's current date if available (updates day-by-day during mark-to-market)
    if (currentAgentDate && (isRunning || isDone)) {
      const d = new Date(currentAgentDate + "T00:00:00");
      if (d.getMonth() === month && d.getFullYear() === year) {
        return d.getDate();
      }
      // If the agent date is past this month, highlight the last day
      const agentTime = d.getTime();
      const monthEnd = new Date(year, month + 1, 0).getTime();
      if (agentTime > monthEnd) return null; // past this month entirely
      return null;
    }
    return getCurrentDay(scenarios, trades, analyzedTickers, isRunning, isDone, year, month);
  }, [currentAgentDate, scenarios, trades, analyzedTickers, isRunning, isDone, year, month]);

  const monthLabel = new Date(year, month, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  const totalCatalysts = scenarios.length;
  const revealedCount = days.reduce(
    (n, d) => n + d.catalysts.filter((c) => c.revealed).length,
    0
  );
  const tradesPlaced = trades.length;
  const totalPnl = isDone ? days[days.length - 1]?.cumulativePnl ?? 0 : 0;

  // Catalysts in this month for the summary
  const catalystsThisMonth = scenarios.filter((s) => {
    const d = new Date(s.catalyst_date + "T00:00:00");
    return d.getMonth() === month && d.getFullYear() === year;
  }).length;

  const canGoPrev = monthIndex > 0;
  const canGoNext = monthIndex < monthRange.length - 1;

  const selectedDayData = selectedDay != null
    ? days.find((d) => d.day === selectedDay) ?? null
    : null;

  // For cumulative P&L chart - only catalyst days with revealed entries
  const catalystDaysWithPnl = days.filter(
    (d) => d.catalysts.length > 0 && d.catalysts.some((c) => c.revealed)
  );

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          {/* Navigation arrows */}
          <button
            onClick={() => { setMonthIndex((i) => Math.max(0, i - 1)); setSelectedDay(null); }}
            disabled={!canGoPrev}
            className="p-1 rounded hover:bg-gray-100 disabled:opacity-20 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronLeft size={16} className="text-gray-500" />
          </button>
          <h3 className="text-sm font-semibold text-gray-900 min-w-[140px] text-center">
            {monthLabel}
          </h3>
          <button
            onClick={() => { setMonthIndex((i) => Math.min(monthRange.length - 1, i + 1)); setSelectedDay(null); }}
            disabled={!canGoNext}
            className="p-1 rounded hover:bg-gray-100 disabled:opacity-20 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronRight size={16} className="text-gray-500" />
          </button>
          {monthRange.length > 1 && (
            <span className="text-[10px] text-gray-400 ml-1">
              {catalystsThisMonth} catalysts this month &middot; {monthIndex + 1}/{monthRange.length}
            </span>
          )}
        </div>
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
          const isSelected = selectedDay === d.day;

          return (
            <button
              key={d.day}
              onClick={() => setSelectedDay(isSelected ? null : d.day)}
              className={`min-h-[72px] p-1.5 relative transition-colors text-left ${
                isSelected
                  ? "bg-blue-50 ring-2 ring-inset ring-blue-500"
                  : isCurrentDay && isRunning
                  ? "bg-blue-50 ring-2 ring-inset ring-blue-400"
                  : isCurrentDay && isDone
                  ? "bg-blue-50/50 ring-2 ring-inset ring-blue-300"
                  : isPast && hasRevealed
                  ? "bg-gray-50/50"
                  : "bg-white"
              } ${hasCatalyst ? "hover:bg-blue-50/30 cursor-pointer" : ""}`}
            >
              {/* Day number */}
              <div className="flex items-center gap-1 mb-1">
                <span
                  className={`text-xs font-medium ${
                    isSelected
                      ? "text-blue-700 font-bold"
                      : isCurrentDay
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
            </button>
          );
        })}
      </div>

      {/* Day detail panel (when a date is clicked) */}
      {selectedDayData && (
        <DayDetailPanel
          dayData={selectedDayData}
          year={year}
          month={month}
          onClose={() => setSelectedDay(null)}
        />
      )}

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
