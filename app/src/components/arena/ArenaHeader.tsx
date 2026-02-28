"use client";

import { CatalystScenario } from "@/lib/agent/types";
import { Play, Square, FlaskConical } from "lucide-react";

export function ArenaHeader({
  scenarios,
  onStart,
  onStop,
  isRunning,
  isDone,
  reward,
}: {
  scenarios: CatalystScenario[];
  onStart: () => void;
  onStop: () => void;
  isRunning: boolean;
  isDone: boolean;
  reward: number | null;
}) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <div className="flex items-center gap-4 flex-wrap">
        <div className="flex items-center gap-2 flex-1">
          <FlaskConical size={16} className="text-emerald-500 shrink-0" />
          <span className="text-sm font-medium text-gray-700">
            {scenarios.length} catalyst scenarios &middot; $100M portfolio
          </span>
        </div>

        {/* Action button */}
        {isRunning ? (
          <button
            onClick={onStop}
            className="flex items-center gap-2 px-4 py-1.5 bg-red-50 text-red-700 rounded-lg text-sm font-medium hover:bg-red-100 transition-colors"
          >
            <Square size={14} />
            Stop
          </button>
        ) : (
          <button
            onClick={onStart}
            className="flex items-center gap-2 px-4 py-1.5 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700 transition-colors"
          >
            <Play size={14} />
            Start Agent
          </button>
        )}

        {/* Status */}
        {isRunning && (
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
            </span>
            <span className="text-xs text-gray-500">Agent running...</span>
          </div>
        )}
        {isDone && reward != null && (
          <div
            className={`text-sm font-bold px-3 py-1 rounded-lg ${
              reward >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
            }`}
          >
            Reward: {reward >= 0 ? "+" : ""}{reward.toFixed(2)}%
          </div>
        )}
      </div>

      {/* Stock ticker list */}
      <div className="mt-3 pt-3 border-t border-gray-50 flex flex-wrap gap-2">
        {scenarios.map((s) => (
          <span
            key={s.id}
            className={`text-xs px-2 py-1 rounded-lg border ${
              s.difficulty === "easy"
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : s.difficulty === "medium"
                ? "border-amber-200 bg-amber-50 text-amber-700"
                : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            {s.ticker} &middot; {s.disease} {s.line}
          </span>
        ))}
      </div>
    </div>
  );
}
