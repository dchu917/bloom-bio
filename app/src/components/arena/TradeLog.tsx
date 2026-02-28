"use client";

import { Trade } from "@/lib/agent/types";
import { TrendingUp, TrendingDown } from "lucide-react";

function formatMoney(value: number): string {
  if (Math.abs(value) >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(2)}M`;
  }
  return `$${value.toLocaleString()}`;
}

export function TradeLog({ trades }: { trades: Trade[] }) {
  if (trades.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-gray-100 p-4">
        <h3 className="text-sm font-semibold text-gray-900 mb-3">Trade Log</h3>
        <p className="text-xs text-gray-400">No trades yet</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <h3 className="text-sm font-semibold text-gray-900 mb-3">Trade Log</h3>
      <div className="space-y-2">
        {trades.map((trade) => {
          const isBullish = trade.direction === "long" || trade.direction === "call";
          const isOption = trade.direction === "call" || trade.direction === "put";
          return (
            <div key={trade.id} className="border border-gray-50 rounded-lg p-2.5">
              <div className="flex items-center gap-2 mb-1">
                {isBullish ? (
                  <TrendingUp size={12} className="text-emerald-500" />
                ) : (
                  <TrendingDown size={12} className="text-red-500" />
                )}
                <span
                  className={`text-xs font-bold ${
                    isBullish ? "text-emerald-700" : "text-red-700"
                  }`}
                >
                  {trade.direction.toUpperCase()}
                </span>
                <span className="text-xs font-medium text-gray-900">{trade.ticker}</span>
                <span className="text-xs text-gray-400 ml-auto">
                  {formatMoney(trade.notional)}
                </span>
              </div>
              <div className="text-xs text-gray-500">
                {isOption
                  ? `${trade.shares.toLocaleString()} contracts @ $${trade.price.toFixed(2)} prem${trade.strike != null ? ` (strike $${trade.strike.toFixed(2)})` : ""}`
                  : `${trade.shares.toLocaleString()} shares @ $${trade.price.toFixed(2)}`}
              </div>
              <p className="text-xs text-gray-400 mt-1 line-clamp-2">{trade.reasoning}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
