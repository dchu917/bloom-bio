"use client";

import { useState, useEffect } from "react";
import { CatalystScenario, Trade } from "@/lib/agent/types";
import { FlaskConical, TrendingUp, TrendingDown, Minus, Calendar } from "lucide-react";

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

/** Compute which date the agent is currently "on" based on which tickers have been analyzed/traded */
function getCurrentDate(
  scenarios: CatalystScenario[],
  trades: Trade[],
  analyzedTickers: Set<string>,
  isRunning: boolean,
  isDone: boolean
): string | null {
  if (isDone) return scenarios[scenarios.length - 1]?.catalyst_date ?? null;
  if (!isRunning) return null;

  // Find the latest scenario that has been touched
  for (let i = scenarios.length - 1; i >= 0; i--) {
    const s = scenarios[i];
    if (trades.some((t) => t.ticker === s.ticker) || analyzedTickers.has(s.ticker)) {
      return s.catalyst_date;
    }
  }
  return scenarios[0]?.catalyst_date ?? null;
}

function DateCounter({
  currentDate,
  scenarios,
  isRunning,
  isDone,
}: {
  currentDate: string | null;
  scenarios: CatalystScenario[];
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

  const startDate = scenarios[0]?.catalyst_date;
  const endDate = scenarios[scenarios.length - 1]?.catalyst_date;

  if (!startDate || !endDate) return null;

  const totalDays =
    (new Date(endDate + "T00:00:00").getTime() - new Date(startDate + "T00:00:00").getTime()) /
    (1000 * 60 * 60 * 24);

  const currentDays = currentDate
    ? (new Date(currentDate + "T00:00:00").getTime() - new Date(startDate + "T00:00:00").getTime()) /
      (1000 * 60 * 60 * 24)
    : 0;

  const progress = totalDays > 0 ? Math.min((currentDays / totalDays) * 100, 100) : 0;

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
            className={`h-full rounded-full transition-all duration-500 ${
              isDone ? "bg-emerald-500" : "bg-emerald-500"
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
        <span className="text-xs text-gray-400 whitespace-nowrap">
          Day {Math.round(currentDays)}/{Math.round(totalDays)}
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

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <h3 className="text-sm font-semibold text-gray-900 mb-3">Catalyst Timeline</h3>

      <DateCounter
        currentDate={currentDate}
        scenarios={sorted}
        isRunning={isRunning}
        isDone={isDone}
      />

      <div className="space-y-0">
        {groups.map((group) => {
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
                const isLastInGroup = i === group.scenarios.length - 1;
                const isLastOverall =
                  group === groups[groups.length - 1] && isLastInGroup;

                return (
                  <div key={s.id} className="flex gap-3 ml-2">
                    {/* Timeline track */}
                    <div className="flex flex-col items-center">
                      <div
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                          (status === "done" || status === "traded") && trade
                            ? (trade.direction === "long" || trade.direction === "call")
                              ? "bg-emerald-500"
                              : "bg-red-500"
                            : status === "analyzing"
                            ? "bg-emerald-500 animate-pulse"
                            : "bg-gray-200"
                        }`}
                      >
                        {status === "traded" || status === "done" ? (
                          (trade?.direction === "long" || trade?.direction === "call") ? (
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
                      {!isLastOverall && (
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
                        <span className="text-sm font-semibold text-gray-900">
                          {s.ticker}
                        </span>
                        <span className="text-xs text-gray-400 truncate">
                          {s.company}
                        </span>
                      </div>
                      <div className="text-xs text-gray-500 mt-0.5">
                        {s.phase} &middot; {s.disease} {s.line} &middot;{" "}
                        {s.drug_name}
                      </div>
                      {trade && (
                        <div className="mt-1 flex items-center gap-2">
                          <span
                            className={`text-xs font-semibold px-1.5 py-0.5 rounded ${
                              (trade.direction === "long" || trade.direction === "call")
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
      </div>
    </div>
  );
}
