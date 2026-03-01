"use client";

import { useState, useEffect } from "react";
import { CatalystScenario, Trade } from "@/lib/agent/types";
import { FlaskConical, TrendingUp, TrendingDown, Minus, Calendar, Clock } from "lucide-react";

type CatalystStatus = "pending" | "analyzing" | "traded" | "done";

function getStatus(
  scenario: CatalystScenario,
  trades: Trade[],
  analyzedTickers: Set<string>,
  isDone: boolean
): CatalystStatus {
  const traded = trades.some((t) => t.ticker === scenario.ticker);
  if (traded) return isDone ? "done" : "traded";
  if (analyzedTickers.has(scenario.ticker)) return "analyzing";
  return "pending";
}

function formatDate(iso: string): string {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function formatDateLong(iso: string): string {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

/** Group scenarios by date, preserving order */
function groupByDate(scenarios: CatalystScenario[]): { date: string; scenarios: CatalystScenario[] }[] {
  const groups: { date: string; scenarios: CatalystScenario[] }[] = [];
  for (const s of scenarios) {
    const last = groups[groups.length - 1];
    if (last && last.date === s.catalyst_date) {
      last.scenarios.push(s);
    } else {
      groups.push({ date: s.catalyst_date, scenarios: [s] });
    }
  }
  return groups;
}

/** Compute which date the agent is currently "on" */
function getCurrentDate(
  scenarios: CatalystScenario[],
  trades: Trade[],
  analyzedTickers: Set<string>,
  isRunning: boolean,
  isDone: boolean
): string | null {
  if (isDone) return scenarios[scenarios.length - 1]?.catalyst_date ?? null;
  if (!isRunning) return null;

  for (let i = scenarios.length - 1; i >= 0; i--) {
    const s = scenarios[i];
    if (trades.some((t) => t.ticker === s.ticker) || analyzedTickers.has(s.ticker)) {
      return s.catalyst_date;
    }
  }
  return null;
}

/** Check if a scenario has been revealed (analyzed or traded) */
function isRevealed(
  scenario: CatalystScenario,
  trades: Trade[],
  analyzedTickers: Set<string>
): boolean {
  return (
    analyzedTickers.has(scenario.ticker) ||
    trades.some((t) => t.ticker === scenario.ticker)
  );
}

function DateCounter({
  currentDate,
  revealedCount,
  totalCount,
  isRunning,
  isDone,
}: {
  currentDate: string | null;
  revealedCount: number;
  totalCount: number;
  isRunning: boolean;
  isDone: boolean;
}) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!isRunning) {
      setElapsed(0);
      return;
    }
    const start = Date.now();
    const interval = setInterval(() => setElapsed(Date.now() - start), 100);
    return () => clearInterval(interval);
  }, [isRunning]);

  const progress = totalCount > 0 ? Math.min((revealedCount / totalCount) * 100, 100) : 0;
  const elapsedSec = (elapsed / 1000).toFixed(1);

  return (
    <div className="mb-3 pb-3 border-b border-gray-100">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <Calendar size={14} className="text-gray-400" />
          {currentDate ? (
            <span className="text-sm font-semibold text-gray-900">
              {formatDateLong(currentDate)}
            </span>
          ) : (
            <span className="text-sm text-gray-400">Waiting to start...</span>
          )}
        </div>
        {isRunning && (
          <span className="text-xs font-mono text-gray-400">{elapsedSec}s</span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500 bg-emerald-500"
            style={{ width: `${progress}%` }}
          />
        </div>
        <span className="text-xs text-gray-400 whitespace-nowrap">
          {revealedCount}/{totalCount}
        </span>
      </div>
    </div>
  );
}

export function CatalystTimeline({
  scenarios,
  trades,
  analyzedTickers,
  isRunning,
  isDone,
}: {
  scenarios: CatalystScenario[];
  trades: Trade[];
  analyzedTickers: Set<string>;
  isRunning: boolean;
  isDone: boolean;
}) {
  const sorted = [...scenarios].sort(
    (a, b) => new Date(a.catalyst_date).getTime() - new Date(b.catalyst_date).getTime()
  );
  const groups = groupByDate(sorted);
  const currentDate = getCurrentDate(sorted, trades, analyzedTickers, isRunning, isDone);

  // Split groups into revealed and upcoming
  // A date group is revealed if ANY scenario in it has been touched
  const revealedGroups: typeof groups = [];
  let upcomingCount = 0;

  for (const group of groups) {
    const anyRevealed = group.scenarios.some((s) =>
      isRevealed(s, trades, analyzedTickers)
    );
    if (anyRevealed || isDone) {
      revealedGroups.push(group);
    } else {
      upcomingCount += group.scenarios.length;
    }
  }

  const revealedCount = sorted.filter((s) => isRevealed(s, trades, analyzedTickers)).length;

  // Before the agent starts, show a minimal placeholder
  const showEmpty = !isRunning && !isDone && revealedCount === 0;

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <h3 className="text-sm font-semibold text-gray-900 mb-3">Catalyst Timeline</h3>

      <DateCounter
        currentDate={currentDate}
        revealedCount={isDone ? sorted.length : revealedCount}
        totalCount={sorted.length}
        isRunning={isRunning}
        isDone={isDone}
      />

      {showEmpty ? (
        <div className="flex items-center gap-2 py-3 text-gray-400">
          <Clock size={14} />
          <span className="text-xs">
            {sorted.length} catalysts queued &middot; Start agent to begin
          </span>
        </div>
      ) : (
        <div className="space-y-0">
          {revealedGroups.map((group) => {
            const isCurrentGroup = group.date === currentDate;

            return (
              <div key={group.date}>
                {/* Date header */}
                <div className="flex items-center gap-2 mb-1.5 mt-1">
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded-md ${
                      isCurrentGroup && isRunning
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-gray-50 text-gray-500"
                    }`}
                  >
                    {formatDate(group.date)}
                  </span>
                  {isCurrentGroup && isRunning && (
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
                    </span>
                  )}
                </div>

                {/* Scenarios for this date */}
                {group.scenarios.map((s, i) => {
                  const status = getStatus(s, trades, analyzedTickers, isDone);
                  const trade = trades.find((t) => t.ticker === s.ticker);
                  const revealed = isRevealed(s, trades, analyzedTickers) || isDone;
                  const isLastInGroup = i === group.scenarios.length - 1;
                  const isLastRevealed =
                    group === revealedGroups[revealedGroups.length - 1] &&
                    isLastInGroup &&
                    upcomingCount === 0;

                  return (
                    <div key={s.id} className="flex gap-3 ml-2">
                      {/* Timeline track */}
                      <div className="flex flex-col items-center">
                        <div
                          className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                            !revealed
                              ? "bg-gray-100"
                              : (status === "done" || status === "traded") && trade
                              ? trade.direction === "long" || trade.direction === "call"
                                ? "bg-emerald-500"
                                : "bg-red-500"
                              : status === "analyzing"
                              ? "bg-emerald-500 animate-pulse"
                              : "bg-gray-200"
                          }`}
                        >
                          {!revealed ? (
                            <Minus size={10} className="text-gray-300" />
                          ) : status === "traded" || status === "done" ? (
                            trade?.direction === "long" || trade?.direction === "call" ? (
                              <TrendingUp size={10} className="text-white" />
                            ) : (
                              <TrendingDown size={10} className="text-white" />
                            )
                          ) : status === "analyzing" ? (
                            <FlaskConical size={10} className="text-white" />
                          ) : (
                            <Minus size={10} className="text-gray-400" />
                          )}
                        </div>
                        {!isLastRevealed && (
                          <div
                            className={`w-px flex-1 ${
                              isLastInGroup ? "min-h-[8px]" : "min-h-[12px]"
                            } ${
                              status === "done" || status === "traded"
                                ? "bg-gray-300"
                                : "bg-gray-100"
                            }`}
                          />
                        )}
                      </div>

                      {/* Content */}
                      <div className="pb-2 flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-sm font-semibold ${
                              revealed ? "text-gray-900" : "text-gray-300"
                            }`}
                          >
                            {s.ticker}
                          </span>
                          <span
                            className={`text-xs truncate ${
                              revealed ? "text-gray-400" : "text-gray-200"
                            }`}
                          >
                            {s.company}
                          </span>
                        </div>
                        {revealed && (
                          <div className="text-xs text-gray-500 mt-0.5">
                            {s.phase} &middot; {s.disease} {s.line} &middot;{" "}
                            {s.drug_name}
                          </div>
                        )}
                        {trade && (
                          <div className="mt-1 flex items-center gap-2">
                            <span
                              className={`text-xs font-semibold px-1.5 py-0.5 rounded ${
                                trade.direction === "long" || trade.direction === "call"
                                  ? "bg-emerald-100 text-emerald-700"
                                  : "bg-red-100 text-red-700"
                              }`}
                            >
                              {trade.direction.toUpperCase()}
                            </span>
                            <span className="text-xs text-gray-400">
                              ${(trade.notional / 1_000_000).toFixed(1)}M
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}

          {/* Upcoming catalysts footer */}
          {upcomingCount > 0 && (
            <div className="flex items-center gap-3 ml-2 mt-1 pt-1">
              <div className="flex flex-col items-center">
                <div className="w-5 h-5 rounded-full flex items-center justify-center bg-gray-100">
                  <Clock size={10} className="text-gray-300" />
                </div>
              </div>
              <span className="text-xs text-gray-300">
                {upcomingCount} more catalyst{upcomingCount > 1 ? "s" : ""} upcoming...
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
