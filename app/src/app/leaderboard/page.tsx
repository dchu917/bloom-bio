"use client";

import { useState, useEffect } from "react";
import { LeaderboardEntry } from "@/lib/agent/types";
import {
  Trophy,
  TrendingUp,
  TrendingDown,
  Trash2,
  ChevronDown,
  ChevronRight,
  Medal,
} from "lucide-react";

const STORAGE_KEY = "bloom-bio-leaderboard";

function loadLeaderboard(): LeaderboardEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLeaderboard(entries: LeaderboardEntry[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <div className="flex items-center justify-center w-7 h-7 rounded-full bg-amber-100">
        <Medal size={14} className="text-amber-600" />
      </div>
    );
  }
  if (rank === 2) {
    return (
      <div className="flex items-center justify-center w-7 h-7 rounded-full bg-gray-100">
        <Medal size={14} className="text-gray-500" />
      </div>
    );
  }
  if (rank === 3) {
    return (
      <div className="flex items-center justify-center w-7 h-7 rounded-full bg-orange-100">
        <Medal size={14} className="text-orange-600" />
      </div>
    );
  }
  return (
    <div className="flex items-center justify-center w-7 h-7 rounded-full bg-gray-50">
      <span className="text-xs font-semibold text-gray-400">{rank}</span>
    </div>
  );
}

function EntryRow({
  entry,
  rank,
  onDelete,
}: {
  entry: LeaderboardEntry;
  rank: number;
  onDelete: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const isPositive = entry.reward > 0;

  const longCount = entry.trades.filter(
    (t) => t.direction === "long" || t.direction === "call"
  ).length;
  const shortCount = entry.trades.filter(
    (t) => t.direction === "short" || t.direction === "put"
  ).length;
  const optionsCount = entry.trades.filter(
    (t) => t.direction === "call" || t.direction === "put"
  ).length;

  return (
    <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden hover:border-gray-200 transition-colors">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full px-5 py-4 flex items-center gap-4 text-left"
      >
        <RankBadge rank={rank} />

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-gray-900 truncate">
              {entry.strategy_name}
            </span>
          </div>
          <div className="text-xs text-gray-400 mt-0.5">
            {new Date(entry.timestamp).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}
            {" \u00B7 "}
            {entry.trades_count} trades ({longCount}L/{shortCount}S
            {optionsCount > 0 ? `, ${optionsCount} options` : ""})
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <div
              className={`text-lg font-bold ${
                isPositive ? "text-emerald-600" : "text-red-600"
              }`}
            >
              {isPositive ? "+" : ""}
              {entry.reward.toFixed(1)}%
            </div>
            <div className="text-xs text-gray-400">
              {isPositive ? "+" : ""}${(entry.total_pnl / 1_000_000).toFixed(1)}M
              P&L
            </div>
          </div>
          {expanded ? (
            <ChevronDown size={16} className="text-gray-400" />
          ) : (
            <ChevronRight size={16} className="text-gray-400" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="px-5 pb-4 border-t border-gray-50">
          {/* Portfolio summary */}
          <div className="grid grid-cols-3 gap-4 py-3">
            <div>
              <div className="text-xs text-gray-400">Starting Cash</div>
              <div className="text-sm font-semibold text-gray-900">
                ${(entry.starting_cash / 1_000_000).toFixed(0)}M
              </div>
            </div>
            <div>
              <div className="text-xs text-gray-400">Final Value</div>
              <div className="text-sm font-semibold text-gray-900">
                ${(entry.total_value / 1_000_000).toFixed(1)}M
              </div>
            </div>
            <div>
              <div className="text-xs text-gray-400">Total P&L</div>
              <div
                className={`text-sm font-semibold ${
                  entry.total_pnl >= 0 ? "text-emerald-600" : "text-red-600"
                }`}
              >
                {entry.total_pnl >= 0 ? "+" : ""}$
                {(entry.total_pnl / 1_000_000).toFixed(2)}M
              </div>
            </div>
          </div>

          {/* Trades table */}
          <div className="mt-2">
            <div className="text-xs font-medium text-gray-700 mb-2">
              Trades
            </div>
            <div className="space-y-1.5">
              {entry.trades.map((trade) => {
                const isBullish =
                  trade.direction === "long" || trade.direction === "call";
                return (
                  <div
                    key={trade.id}
                    className="flex items-center gap-3 px-3 py-2 bg-gray-50 rounded-lg"
                  >
                    <span
                      className={`text-xs font-semibold px-1.5 py-0.5 rounded ${
                        isBullish
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-red-100 text-red-700"
                      }`}
                    >
                      {trade.direction.toUpperCase()}
                    </span>
                    <span className="text-sm font-semibold text-gray-900 w-16">
                      {trade.ticker}
                    </span>
                    <span className="text-xs text-gray-500 flex-1 truncate">
                      {trade.direction === "call" || trade.direction === "put"
                        ? `${trade.shares} contracts @ $${trade.price.toFixed(2)} prem`
                        : `${trade.shares.toLocaleString()} shares @ $${trade.price.toFixed(2)}`}
                    </span>
                    <span className="text-xs text-gray-400">
                      ${(trade.notional / 1_000_000).toFixed(1)}M
                    </span>
                    {isBullish ? (
                      <TrendingUp size={12} className="text-emerald-500" />
                    ) : (
                      <TrendingDown size={12} className="text-red-500" />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Delete button */}
          <div className="mt-4 flex justify-end">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
            >
              <Trash2 size={12} />
              Remove from leaderboard
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function LeaderboardPage() {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setEntries(loadLeaderboard());
    setLoaded(true);
  }, []);

  const handleDelete = (id: string) => {
    const updated = entries.filter((e) => e.id !== id);
    setEntries(updated);
    saveLeaderboard(updated);
  };

  const handleClearAll = () => {
    setEntries([]);
    saveLeaderboard([]);
  };

  // Sort by reward descending
  const sorted = [...entries].sort((a, b) => b.reward - a.reward);

  // Stats
  const bestReturn = sorted.length > 0 ? sorted[0].reward : 0;
  const avgReturn =
    sorted.length > 0
      ? sorted.reduce((sum, e) => sum + e.reward, 0) / sorted.length
      : 0;
  const totalRuns = sorted.length;

  if (!loaded) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-gray-400 text-sm">Loading...</div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-display text-4xl text-gray-900 mb-2">
          Leaderboard
        </h1>
        <p className="text-sm text-gray-500">
          Compare agent performance across different strategies and runs.
        </p>
      </div>

      {/* Stats bar */}
      {sorted.length > 0 && (
        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="bg-white rounded-2xl border border-gray-100 p-4">
            <div className="text-xs text-gray-400 mb-1">Best Return</div>
            <div
              className={`text-2xl font-bold ${
                bestReturn >= 0 ? "text-emerald-600" : "text-red-600"
              }`}
            >
              {bestReturn >= 0 ? "+" : ""}
              {bestReturn.toFixed(1)}%
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-gray-100 p-4">
            <div className="text-xs text-gray-400 mb-1">Avg Return</div>
            <div
              className={`text-2xl font-bold ${
                avgReturn >= 0 ? "text-emerald-600" : "text-red-600"
              }`}
            >
              {avgReturn >= 0 ? "+" : ""}
              {avgReturn.toFixed(1)}%
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-gray-100 p-4">
            <div className="text-xs text-gray-400 mb-1">Total Runs</div>
            <div className="text-2xl font-bold text-gray-900">{totalRuns}</div>
          </div>
        </div>
      )}

      {/* Action bar */}
      {sorted.length > 0 && (
        <div className="flex items-center justify-between mb-4">
          <div className="text-sm text-gray-500">
            Ranked by portfolio return
          </div>
          <button
            onClick={handleClearAll}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
          >
            <Trash2 size={12} />
            Clear all
          </button>
        </div>
      )}

      {/* Entries */}
      {sorted.length > 0 ? (
        <div className="space-y-3">
          {sorted.map((entry, i) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              rank={i + 1}
              onDelete={() => handleDelete(entry.id)}
            />
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center">
          <Trophy size={32} className="mx-auto text-gray-300 mb-3" />
          <h3 className="text-sm font-semibold text-gray-900 mb-1">
            No runs yet
          </h3>
          <p className="text-xs text-gray-500">
            Run the agent in the Trading Arena to see results here.
          </p>
        </div>
      )}
    </div>
  );
}
