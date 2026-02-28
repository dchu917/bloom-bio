"use client";

import { useState, useRef, useCallback, useMemo, useEffect } from "react";
import useSWR from "swr";
import { CatalystScenario, AgentEvent, Portfolio, Trade, Strategy, LeaderboardEntry } from "@/lib/agent/types";
import { ArenaHeader } from "@/components/arena/ArenaHeader";
import { AgentFeed } from "@/components/arena/AgentFeed";
import { PortfolioPanel } from "@/components/arena/PortfolioPanel";
import { TradeLog } from "@/components/arena/TradeLog";
import { CatalystTimeline } from "@/components/arena/CatalystTimeline";
import { BookOpen, ChevronDown } from "lucide-react";

const fetcher = (url: string) => fetch(url).then((r) => r.json());

const STRATEGIES_KEY = "bloom-bio-strategies";
const LEADERBOARD_KEY = "bloom-bio-leaderboard";

function loadStrategies(): Strategy[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STRATEGIES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveToLeaderboard(entry: LeaderboardEntry) {
  try {
    const raw = localStorage.getItem(LEADERBOARD_KEY);
    const entries: LeaderboardEntry[] = raw ? JSON.parse(raw) : [];
    entries.unshift(entry);
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(entries));
  } catch {
    // ignore
  }
}

export default function TradingArenaPage() {
  const { data: scenarios } = useSWR<CatalystScenario[]>(
    "/data/catalyst_scenarios.json",
    fetcher
  );

  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const [reward, setReward] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Strategy selection
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [selectedStrategyId, setSelectedStrategyId] = useState<string | null>(null);
  const [showStrategyPicker, setShowStrategyPicker] = useState(false);

  useEffect(() => {
    setStrategies(loadStrategies());
  }, []);

  const selectedStrategy = useMemo(
    () => strategies.find((s) => s.id === selectedStrategyId) ?? null,
    [strategies, selectedStrategyId]
  );

  // Track which tickers the agent has looked at via tool calls
  const analyzedTickers = useMemo(() => {
    const tickers = new Set<string>();
    for (const ev of events) {
      if (ev.type === "tool_call") {
        const input = ev.input as Record<string, unknown>;
        if (typeof input.ticker === "string") tickers.add(input.ticker);
        // compare_to_soc uses disease/line — match back to scenarios
        if (ev.tool === "compare_to_soc" && scenarios) {
          const d = (input.disease as string)?.toLowerCase();
          const l = input.line as string;
          for (const s of scenarios) {
            if (s.disease.toLowerCase() === d && s.line === l) tickers.add(s.ticker);
          }
        }
      }
    }
    return tickers;
  }, [events, scenarios]);

  // Ref to capture trades for leaderboard saving (avoids stale closure)
  const tradesRef = useRef<Trade[]>([]);
  tradesRef.current = trades;

  const handleStart = useCallback(async () => {
    // Reset state
    setEvents([]);
    setPortfolio(null);
    setTrades([]);
    setIsRunning(true);
    setIsDone(false);
    setReward(null);

    const controller = new AbortController();
    abortRef.current = controller;

    const strategyPrompt = selectedStrategy?.prompt || undefined;

    try {
      const res = await fetch("/api/agent/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ strategy_prompt: strategyPrompt }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const err = await res.json();
        setEvents((prev) => [
          ...prev,
          { type: "error", message: err.error || "Failed to start agent" },
        ]);
        setIsRunning(false);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) return;

      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const json = line.slice(6).trim();
          if (!json) continue;

          try {
            const event: AgentEvent = JSON.parse(json);
            setEvents((prev) => [...prev, event]);

            if (event.type === "portfolio_update") {
              setPortfolio(event.portfolio);
            }
            if (event.type === "trade") {
              setTrades((prev) => [...prev, event.trade]);
            }
            if (event.type === "done") {
              setPortfolio(event.final_portfolio);
              setReward(event.reward);
              setIsDone(true);

              // Save to leaderboard
              const leaderboardEntry: LeaderboardEntry = {
                id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                strategy_id: selectedStrategy?.id ?? null,
                strategy_name: selectedStrategy?.name ?? "Default (No Strategy)",
                reward: event.reward,
                total_pnl: event.final_portfolio.total_pnl,
                total_value: event.final_portfolio.total_value,
                starting_cash: event.final_portfolio.starting_cash,
                trades_count: tradesRef.current.length + (event.final_portfolio.trades?.length ? 0 : 0),
                trades: [...tradesRef.current],
                positions: event.final_portfolio.positions,
                timestamp: Date.now(),
              };
              // Use trades from the final portfolio if available
              if (event.final_portfolio.trades?.length) {
                leaderboardEntry.trades = event.final_portfolio.trades;
                leaderboardEntry.trades_count = event.final_portfolio.trades.length;
              } else {
                leaderboardEntry.trades_count = tradesRef.current.length;
              }
              saveToLeaderboard(leaderboardEntry);
            }
          } catch {
            // skip malformed events
          }
        }
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        // User stopped
      } else {
        const message = err instanceof Error ? err.message : "Connection error";
        setEvents((prev) => [...prev, { type: "error", message }]);
      }
    } finally {
      setIsRunning(false);
    }
  }, [selectedStrategy]);

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
    setIsRunning(false);
  }, []);

  if (!scenarios) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-gray-400 text-sm">Loading scenarios...</div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-display text-4xl text-gray-900 mb-2">Trading Arena</h1>
        <p className="text-sm text-gray-500">
          RL-style environment: an LLM agent analyzes biotech catalysts, compares to SOC benchmarks, and trades a $100M portfolio.
        </p>
      </div>

      {/* Strategy Selector */}
      <div className="mb-4">
        <div className="relative inline-block">
          <button
            onClick={() => setShowStrategyPicker(!showStrategyPicker)}
            disabled={isRunning}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-gray-200 text-sm hover:border-gray-300 transition-colors disabled:opacity-50"
          >
            <BookOpen size={14} className="text-gray-400" />
            <span className="text-gray-700">
              {selectedStrategy ? selectedStrategy.name : "No strategy (default)"}
            </span>
            <ChevronDown size={14} className="text-gray-400" />
          </button>

          {showStrategyPicker && (
            <div className="absolute top-full left-0 mt-1 w-80 bg-white rounded-xl border border-gray-200 shadow-lg z-50 overflow-hidden">
              <button
                onClick={() => {
                  setSelectedStrategyId(null);
                  setShowStrategyPicker(false);
                }}
                className={`w-full text-left px-4 py-3 hover:bg-gray-50 transition-colors border-b border-gray-50 ${
                  !selectedStrategyId ? "bg-emerald-50" : ""
                }`}
              >
                <div className="text-sm font-medium text-gray-900">
                  Default (No Strategy)
                </div>
                <div className="text-xs text-gray-500">
                  Agent uses built-in analysis framework
                </div>
              </button>
              {strategies.map((strat) => (
                <button
                  key={strat.id}
                  onClick={() => {
                    setSelectedStrategyId(strat.id);
                    setShowStrategyPicker(false);
                  }}
                  className={`w-full text-left px-4 py-3 hover:bg-gray-50 transition-colors border-b border-gray-50 ${
                    selectedStrategyId === strat.id ? "bg-emerald-50" : ""
                  }`}
                >
                  <div className="text-sm font-medium text-gray-900">
                    {strat.name}
                  </div>
                  <div className="text-xs text-gray-500 line-clamp-2">
                    {strat.description || strat.prompt.slice(0, 80) + "..."}
                  </div>
                </button>
              ))}
              {strategies.length === 0 && (
                <div className="px-4 py-3 text-xs text-gray-400">
                  No saved strategies. Create one on the Strategies page.
                </div>
              )}
            </div>
          )}
        </div>

        {selectedStrategy && (
          <div className="mt-2 bg-gray-50 rounded-lg px-3 py-2 inline-block">
            <pre className="text-xs text-gray-500 whitespace-pre-wrap font-mono max-w-xl">
              {selectedStrategy.prompt.length > 200
                ? selectedStrategy.prompt.slice(0, 200) + "..."
                : selectedStrategy.prompt}
            </pre>
          </div>
        )}
      </div>

      {/* Arena Header */}
      <ArenaHeader
        scenarios={scenarios}
        onStart={handleStart}
        onStop={handleStop}
        isRunning={isRunning}
        isDone={isDone}
        reward={reward}
      />

      {/* Main content: Agent Feed + Sidebar */}
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Agent feed - 3/5 */}
        <div className="lg:col-span-3 bg-white rounded-2xl border border-gray-100 p-4 min-h-[500px] max-h-[700px] overflow-auto">
          <h3 className="text-sm font-semibold text-gray-900 mb-3 sticky top-0 bg-white pb-2 border-b border-gray-50">
            Agent Reasoning
          </h3>
          <AgentFeed events={events} isRunning={isRunning} />
        </div>

        {/* Sidebar - 2/5 */}
        <div className="lg:col-span-2 space-y-4">
          <CatalystTimeline
            scenarios={scenarios}
            trades={trades}
            analyzedTickers={analyzedTickers}
            isRunning={isRunning}
            isDone={isDone}
          />
          <PortfolioPanel portfolio={portfolio} />
          <TradeLog trades={trades} />
        </div>
      </div>
    </div>
  );
}
