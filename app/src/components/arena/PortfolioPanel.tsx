"use client";

import { Portfolio } from "@/lib/agent/types";
import { DollarSign, TrendingUp, TrendingDown } from "lucide-react";

function formatMoney(value: number): string {
  if (Math.abs(value) >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(2)}M`;
  }
  if (Math.abs(value) >= 1_000) {
    return `$${(value / 1_000).toFixed(0)}K`;
  }
  return `$${value.toFixed(2)}`;
}

export function PortfolioPanel({ portfolio }: { portfolio: Portfolio | null }) {
  if (!portfolio) {
    return (
      <div className="bg-white rounded-2xl border border-gray-100 p-4">
        <h3 className="text-sm font-semibold text-gray-900 mb-3">Portfolio</h3>
        <p className="text-xs text-gray-400">Waiting for agent to start...</p>
      </div>
    );
  }

  const pnlColor =
    portfolio.total_pnl > 0
      ? "text-emerald-600"
      : portfolio.total_pnl < 0
      ? "text-red-600"
      : "text-gray-500";

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <h3 className="text-sm font-semibold text-gray-900 mb-3">Portfolio</h3>

      {/* Summary stats */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        <div className="bg-gray-50 rounded-xl p-3">
          <div className="flex items-center gap-1.5 mb-1">
            <DollarSign size={12} className="text-gray-400" />
            <span className="text-xs text-gray-500">Cash</span>
          </div>
          <span className="text-sm font-semibold text-gray-900">
            {formatMoney(portfolio.cash)}
          </span>
        </div>
        <div className="bg-gray-50 rounded-xl p-3">
          <div className="flex items-center gap-1.5 mb-1">
            <DollarSign size={12} className="text-gray-400" />
            <span className="text-xs text-gray-500">Total Value</span>
          </div>
          <span className="text-sm font-semibold text-gray-900">
            {formatMoney(portfolio.total_value)}
          </span>
        </div>
      </div>

      {/* P&L */}
      {portfolio.total_pnl !== 0 && (
        <div className={`rounded-xl p-3 mb-4 ${
          portfolio.total_pnl > 0 ? "bg-emerald-50" : "bg-red-50"
        }`}>
          <div className="flex items-center gap-1.5 mb-1">
            {portfolio.total_pnl > 0 ? (
              <TrendingUp size={12} className="text-emerald-500" />
            ) : (
              <TrendingDown size={12} className="text-red-500" />
            )}
            <span className="text-xs text-gray-500">Total P&L</span>
          </div>
          <span className={`text-sm font-bold ${pnlColor}`}>
            {portfolio.total_pnl > 0 ? "+" : ""}
            {formatMoney(portfolio.total_pnl)} ({((portfolio.total_pnl / portfolio.starting_cash) * 100).toFixed(2)}%)
          </span>
        </div>
      )}

      {/* Positions table */}
      {portfolio.positions.length > 0 && (
        <div>
          <div className="text-xs text-gray-400 font-medium mb-2">Positions</div>
          <div className="space-y-2">
            {portfolio.positions.map((pos) => {
              const isBullish = pos.direction === "long" || pos.direction === "call";
              const isOption = pos.direction === "call" || pos.direction === "put";
              const label =
                pos.direction === "long" ? "L" :
                pos.direction === "short" ? "S" :
                pos.direction === "call" ? "C" : "P";
              return (
                <div
                  key={`${pos.ticker}-${pos.direction}`}
                  className="flex items-center justify-between py-2 px-3 bg-gray-50 rounded-lg"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-xs font-semibold px-1.5 py-0.5 rounded ${
                        isBullish
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-red-100 text-red-700"
                      }`}
                    >
                      {label}
                    </span>
                    <span className="text-sm font-medium text-gray-900">{pos.ticker}</span>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-gray-500">
                      {isOption
                        ? `${pos.shares.toLocaleString()}C @ $${pos.avg_price.toFixed(2)} prem`
                        : `${pos.shares.toLocaleString()} @ $${pos.avg_price.toFixed(2)}`}
                    </div>
                    {isOption && pos.strike != null && (
                      <div className="text-xs text-gray-400">
                        Strike: ${pos.strike.toFixed(2)}
                      </div>
                    )}
                    {pos.pnl !== 0 && (
                      <div
                        className={`text-xs font-medium ${
                          pos.pnl > 0 ? "text-emerald-600" : "text-red-600"
                        }`}
                      >
                        {pos.pnl > 0 ? "+" : ""}
                        {formatMoney(pos.pnl)}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
