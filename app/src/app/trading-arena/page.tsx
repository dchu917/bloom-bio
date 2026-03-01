"use client";

import { useState, useRef, useCallback, useMemo, useEffect } from "react";
import useSWR from "swr";
import { CatalystScenario, AgentEvent, Portfolio, Trade, Strategy, LeaderboardEntry, CustomDataset } from "@/lib/agent/types";
import { ArenaHeader } from "@/components/arena/ArenaHeader";
import { AgentFeed } from "@/components/arena/AgentFeed";
import { PortfolioPanel } from "@/components/arena/PortfolioPanel";
import { TradeLog } from "@/components/arena/TradeLog";
import { CatalystCalendar } from "@/components/arena/CatalystCalendar";
import { BookOpen, ChevronDown, Database } from "lucide-react";

const fetcher = (url: string) => fetch(url).then((r) => r.json());

const STRATEGIES_KEY = "bloom-bio-strategies";
const LEADERBOARD_KEY = "bloom-bio-leaderboard";
const SESSION_RUN_KEY = "bloom-arena-run";
const DATASET_KEY = "bloom-arena-dataset";
const CUSTOM_DATASETS_KEY = "bloom-bio-datasets";

function loadCustomDatasets(): CustomDataset[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(CUSTOM_DATASETS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

interface DatasetOption {
  id: string;
  label: string;
  description: string;
  url: string;
  sampleSize?: number; // if set, randomly sample N from the dataset
}

const DATASETS: DatasetOption[] = [
  {
    id: "bta-2023",
    label: "2023 Catalysts (10 of 125)",
    description: "Random 10 from 125 real 2023 biotech catalysts",
    url: "/data/bta_scenarios_2023.json",
    sampleSize: 10,
  },
  {
    id: "bta-50",
    label: "Curated 50 (10 of 50)",
    description: "Random 10 from 50 curated oncology catalysts",
    url: "/data/bta_scenarios_50.json",
    sampleSize: 10,
  },
  {
    id: "bta-oncology",
    label: "BTA Oncology (10 of 389)",
    description: "Random 10 from 389 real oncology catalysts",
    url: "/data/bta_scenarios_oncology.json",
    sampleSize: 10,
  },
  {
    id: "bta-full",
    label: "BTA Full (10 of 655)",
    description: "Random 10 from 655 real biotech catalysts",
    url: "/data/bta_scenarios.json",
    sampleSize: 10,
  },
  {
    id: "original",
    label: "Demo (10 stocks)",
    description: "Original 10 fictional biotech catalysts",
    url: "/data/catalyst_scenarios.json",
  },
];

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

function sampleScenarios(all: CatalystScenario[], n: number): CatalystScenario[] {
  if (all.length <= n) return all;
  // Fisher-Yates shuffle on a copy, take first n, sort by date
  const shuffled = [...all];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, n).sort(
    (a, b) => new Date(a.catalyst_date).getTime() - new Date(b.catalyst_date).getTime()
  );
}

export default function TradingArenaPage() {
  // Dataset selection
  const [datasetId, setDatasetId] = useState(() => {
    if (typeof window === "undefined") return "bta-2023";
    return localStorage.getItem(DATASET_KEY) || "bta-2023";
  });
  const [showDatasetPicker, setShowDatasetPicker] = useState(false);
  const [customDatasets, setCustomDatasets] = useState<CustomDataset[]>([]);

  useEffect(() => {
    setCustomDatasets(loadCustomDatasets());
  }, []);

  const isCustomDataset = datasetId.startsWith("ds-");
  const builtinDataset = DATASETS.find((d) => d.id === datasetId) ?? DATASETS[0];
  const activeCustomDataset = customDatasets.find((d) => d.id === datasetId);

  // For built-in datasets, fetch from their URL; for custom, fetch the full master list
  const fetchUrl = isCustomDataset ? "/data/bta_scenarios.json" : builtinDataset.url;
  const { data: rawScenarios } = useSWR<CatalystScenario[]>(fetchUrl, fetcher);

  // Sample scenarios if dataset has a sampleSize limit
  const [sampledScenarios, setSampledScenarios] = useState<CatalystScenario[] | null>(null);
  const scenarios = sampledScenarios ?? rawScenarios ?? null;

  // Re-sample when dataset changes or raw data loads
  useEffect(() => {
    if (!rawScenarios) return;
    if (isCustomDataset && activeCustomDataset) {
      // Custom dataset: filter to selected scenario IDs, no sampling
      const idSet = new Set(activeCustomDataset.scenario_ids);
      const filtered = rawScenarios.filter((s) => idSet.has(s.id));
      setSampledScenarios(
        filtered.sort((a, b) => new Date(a.catalyst_date).getTime() - new Date(b.catalyst_date).getTime())
      );
    } else if (builtinDataset.sampleSize) {
      setSampledScenarios(sampleScenarios(rawScenarios, builtinDataset.sampleSize));
    } else {
      setSampledScenarios(null);
    }
  }, [rawScenarios, builtinDataset.sampleSize, isCustomDataset, activeCustomDataset]);

  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const [reward, setReward] = useState<number | null>(null);
  const [currentAgentDate, setCurrentAgentDate] = useState<string | null>(null);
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

  // Track which tickers the agent has looked at via tool calls or trades
  const analyzedTickers = useMemo(() => {
    const tickers = new Set<string>();
    for (const ev of events) {
      if (ev.type === "tool_call") {
        const input = ev.input as Record<string, unknown>;
        if (typeof input.ticker === "string") tickers.add(input.ticker);
        if (ev.tool === "compare_to_soc" && scenarios) {
          const d = (input.disease as string)?.toLowerCase();
          const l = input.line as string;
          for (const s of scenarios) {
            if (s.disease.toLowerCase() === d && s.line === l) tickers.add(s.ticker);
          }
        }
      }
      if (ev.type === "trade") tickers.add(ev.trade.ticker);
    }
    // Also include tickers from portfolio trades (backup)
    if (portfolio?.trades) {
      for (const t of portfolio.trades) tickers.add(t.ticker);
    }
    return tickers;
  }, [events, scenarios, portfolio]);

  // Stable refs for use inside callbacks (avoid stale closures)
  const runIdRef = useRef<string | null>(null);
  const tradesRef = useRef<Trade[]>([]);
  tradesRef.current = trades;
  const selectedStrategyRef = useRef(selectedStrategy);
  selectedStrategyRef.current = selectedStrategy;

  // ── Event handler (stable — no deps) ─────────────────────────────

  const handleEvent = useCallback((event: AgentEvent) => {
    setEvents((prev) => [...prev, event]);

    switch (event.type) {
      case "scenario_loaded":
        setCurrentAgentDate(event.scenario.catalyst_date);
        break;
      case "status": {
        // Mark-to-market status messages start with a date like "2023-01-15: ..."
        const dateMatch = event.message.match(/^(\d{4}-\d{2}-\d{2}):/);
        if (dateMatch) setCurrentAgentDate(dateMatch[1]);
        break;
      }
      case "portfolio_update":
        setPortfolio(event.portfolio);
        break;
      case "trade":
        setTrades((prev) => [...prev, event.trade]);
        break;
      case "done":
        setPortfolio(event.final_portfolio);
        setReward(event.reward);
        setIsDone(true);
        setIsRunning(false);
        saveToLeaderboard({
          id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          strategy_id: selectedStrategyRef.current?.id ?? null,
          strategy_name: selectedStrategyRef.current?.name ?? "Default (No Strategy)",
          reward: event.reward,
          total_pnl: event.final_portfolio.total_pnl,
          total_value: event.final_portfolio.total_value,
          starting_cash: event.final_portfolio.starting_cash,
          trades_count: event.final_portfolio.trades?.length ?? tradesRef.current.length,
          trades: event.final_portfolio.trades?.length
            ? event.final_portfolio.trades
            : [...tradesRef.current],
          positions: event.final_portfolio.positions,
          timestamp: Date.now(),
        });
        break;
      case "error":
        setIsRunning(false);
        break;
    }
  }, []);

  // ── Debounced sessionStorage persistence ───────────────────────────

  const sessionSaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (events.length === 0) return;
    clearTimeout(sessionSaveTimer.current);
    sessionSaveTimer.current = setTimeout(() => {
      try {
        sessionStorage.setItem(
          SESSION_RUN_KEY,
          JSON.stringify({
            runId: runIdRef.current,
            events,
            running: isRunning,
          })
        );
      } catch {
        /* quota exceeded */
      }
    }, 2000);
  }, [events, isRunning]);

  // ── Pacing: drip events one at a time so it feels like thinking ────

  const eventQueueRef = useRef<AgentEvent[]>([]);
  const drainingRef = useRef(false);

  const drainQueue = useCallback(async (signal: AbortSignal) => {
    if (drainingRef.current) return;
    drainingRef.current = true;

    while (eventQueueRef.current.length > 0 && !signal.aborted) {
      const event = eventQueueRef.current.shift()!;
      handleEvent(event);

      // Pacing delay based on event type
      let delay = 0;
      switch (event.type) {
        case "thinking":
          delay = 80;   // short pause before first reasoning token
          break;
        case "message":
          delay = 200;  // pause between message blocks
          break;
        case "message_delta":
          delay = 15;   // very fast drip for smooth streaming
          break;
        case "tool_call":
          delay = 200;  // brief pause before tool call shows
          break;
        case "tool_result":
          delay = 150;  // result appears shortly after
          break;
        case "trade":
          delay = 500;  // dramatic pause before trade decision
          break;
        case "status":
          delay = 100;
          break;
        default:
          delay = 50;
      }

      if (delay > 0 && eventQueueRef.current.length > 0) {
        await new Promise((r) => setTimeout(r, delay));
      }
    }

    drainingRef.current = false;
  }, [handleEvent]);

  // ── Polling loop (shared by start + reconnect) ─────────────────────

  const pollRun = useCallback(
    async (runId: string, fromIndex = 0) => {
      const controller = new AbortController();
      abortRef.current = controller;

      let cursor = fromIndex;
      while (!controller.signal.aborted) {
        try {
          const res = await fetch(
            `/api/agent/run?id=${encodeURIComponent(runId)}&from=${cursor}`,
            { signal: controller.signal }
          );
          if (!res.ok) {
            setIsRunning(false);
            return;
          }
          const { events: newEvents, done, total } = await res.json();

          if (newEvents.length > 0) {
            eventQueueRef.current.push(...newEvents);
            cursor = total;
            // Start draining without blocking the poll loop
            drainQueue(controller.signal);
          }

          if (done) {
            // Wait for queue to finish draining before marking done
            while (eventQueueRef.current.length > 0 && !controller.signal.aborted) {
              await new Promise((r) => setTimeout(r, 100));
            }
            setIsRunning(false);
            return;
          }
          await new Promise((r) => setTimeout(r, 300));
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") return;
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
      setIsRunning(false);
    },
    [handleEvent, drainQueue]
  );

  // ── Start a new run ────────────────────────────────────────────────

  const handleStart = useCallback(async () => {
    // Cancel any existing connection
    abortRef.current?.abort();

    // Clear state
    setEvents([]);
    setPortfolio(null);
    setTrades([]);
    setIsRunning(true);
    setIsDone(false);
    setReward(null);
    setCurrentAgentDate(null);
    runIdRef.current = null;
    sessionStorage.removeItem(SESSION_RUN_KEY);

    const strategyPrompt = selectedStrategy?.prompt || undefined;

    try {
      const res = await fetch("/api/agent/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          strategy_prompt: strategyPrompt,
          scenarios: scenarios,
        }),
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

      const { run_id } = await res.json();
      runIdRef.current = run_id;
      pollRun(run_id);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        // User stopped or navigated away — don't show error
      } else {
        const message = err instanceof Error ? err.message : "Connection error";
        setEvents((prev) => [...prev, { type: "error", message }]);
      }
      setIsRunning(false);
    }
  }, [selectedStrategy, pollRun, scenarios]);

  // ── Reconnect to an existing run ───────────────────────────────────

  const reconnect = useCallback(
    (runId: string, fromIndex: number) => {
      pollRun(runId, fromIndex);
    },
    [pollRun]
  );

  // ── Stop the current run ───────────────────────────────────────────

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
    setIsRunning(false);
    // Mark session as stopped so refresh doesn't try to reconnect
    try {
      const stored = sessionStorage.getItem(SESSION_RUN_KEY);
      if (stored) {
        const data = JSON.parse(stored);
        data.running = false;
        sessionStorage.setItem(SESSION_RUN_KEY, JSON.stringify(data));
      }
    } catch {
      /* ignore */
    }
  }, []);

  // ── Restore state from sessionStorage on mount ─────────────────────

  useEffect(() => {
    const stored = sessionStorage.getItem(SESSION_RUN_KEY);
    if (!stored) return;

    try {
      const { runId, events: storedEvents, running } = JSON.parse(stored);
      if (!storedEvents?.length) return;

      // Restore UI state from stored events
      setEvents(storedEvents);
      let lastPortfolio: Portfolio | null = null;
      const restoredTrades: Trade[] = [];
      for (const ev of storedEvents) {
        if (ev.type === "portfolio_update") lastPortfolio = ev.portfolio;
        if (ev.type === "trade") restoredTrades.push(ev.trade);
        if (ev.type === "done") {
          lastPortfolio = ev.final_portfolio;
          setReward(ev.reward);
          setIsDone(true);
        }
      }
      if (lastPortfolio) setPortfolio(lastPortfolio);
      setTrades(restoredTrades);

      // If the run was still active, reconnect to pick up new events
      if (running && runId) {
        runIdRef.current = runId;
        setIsRunning(true);
        reconnect(runId, storedEvents.length);
      }
    } catch {
      /* corrupted data — ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

      {/* Dataset & Strategy Selectors */}
      <div className="mb-4 flex flex-wrap items-start gap-3">
        {/* Dataset Selector */}
        <div className="relative inline-block">
          <button
            onClick={() => setShowDatasetPicker(!showDatasetPicker)}
            disabled={isRunning}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-gray-200 text-sm hover:border-gray-300 transition-colors disabled:opacity-50"
          >
            <Database size={14} className="text-gray-400" />
            <span className="text-gray-700">
              {activeCustomDataset
                ? `${activeCustomDataset.name} (${activeCustomDataset.scenario_ids.length} trials)`
                : builtinDataset.label}
            </span>
            <ChevronDown size={14} className="text-gray-400" />
          </button>

          {showDatasetPicker && (
            <div className="absolute top-full left-0 mt-1 w-80 bg-white rounded-xl border border-gray-200 shadow-lg z-50 overflow-hidden max-h-[400px] overflow-y-auto">
              {DATASETS.map((ds) => (
                <button
                  key={ds.id}
                  onClick={() => {
                    setDatasetId(ds.id);
                    localStorage.setItem(DATASET_KEY, ds.id);
                    setShowDatasetPicker(false);
                    // Reset sampled scenarios so next load triggers re-sample
                    setSampledScenarios(null);
                  }}
                  className={`w-full text-left px-4 py-3 hover:bg-gray-50 transition-colors border-b border-gray-50 ${
                    datasetId === ds.id ? "bg-emerald-50" : ""
                  }`}
                >
                  <div className="text-sm font-medium text-gray-900">
                    {ds.label}
                  </div>
                  <div className="text-xs text-gray-500">{ds.description}</div>
                </button>
              ))}
              {customDatasets.length > 0 && (
                <>
                  <div className="px-4 py-2 bg-gray-50 border-t border-gray-100">
                    <span className="text-[10px] font-semibold uppercase tracking-widest text-gray-400">
                      Custom Datasets
                    </span>
                  </div>
                  {customDatasets.map((ds) => (
                    <button
                      key={ds.id}
                      onClick={() => {
                        setDatasetId(ds.id);
                        localStorage.setItem(DATASET_KEY, ds.id);
                        setShowDatasetPicker(false);
                        setSampledScenarios(null);
                      }}
                      className={`w-full text-left px-4 py-3 hover:bg-gray-50 transition-colors border-b border-gray-50 ${
                        datasetId === ds.id ? "bg-emerald-50" : ""
                      }`}
                    >
                      <div className="text-sm font-medium text-gray-900">
                        {ds.name} ({ds.scenario_ids.length} trials)
                      </div>
                      <div className="text-xs text-gray-500">
                        {ds.description || "Custom trial group"}
                      </div>
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </div>

        {/* Resample button for datasets with sampleSize */}
        {!isCustomDataset && builtinDataset.sampleSize && rawScenarios && !isRunning && (
          <button
            onClick={() => {
              setSampledScenarios(sampleScenarios(rawScenarios, builtinDataset.sampleSize!));
            }}
            className="px-3 py-2 rounded-lg border border-gray-200 bg-white text-xs text-gray-500 hover:border-gray-300 hover:text-gray-700 transition-colors"
          >
            Reshuffle
          </button>
        )}

        {/* Strategy Selector */}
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

      </div>

      {selectedStrategy && (
        <div className="mb-4 bg-gray-50 rounded-lg px-3 py-2 inline-block">
          <pre className="text-xs text-gray-500 whitespace-pre-wrap font-mono max-w-xl">
            {selectedStrategy.prompt.length > 200
              ? selectedStrategy.prompt.slice(0, 200) + "..."
              : selectedStrategy.prompt}
          </pre>
        </div>
      )}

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
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Agent feed - 2/3 */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-gray-100 max-h-[600px] overflow-auto">
          <div className="sticky top-0 z-10 bg-white rounded-t-2xl px-4 py-3 border-b border-gray-100">
            <h3 className="text-sm font-semibold text-gray-900">
              Agent Reasoning
            </h3>
          </div>
          <div className="p-4">
          <AgentFeed events={events} isRunning={isRunning} scenarios={scenarios} />
          </div>
        </div>

        {/* Sidebar - 1/3 */}
        <div className="lg:col-span-1 max-h-[600px] overflow-auto space-y-4">
          <PortfolioPanel portfolio={portfolio} />
          <TradeLog trades={portfolio?.trades?.length ? portfolio.trades : trades} />
        </div>
      </div>

      {/* Calendar view */}
      <div className="mt-4">
        <CatalystCalendar
          scenarios={scenarios}
          trades={portfolio?.trades?.length ? portfolio.trades : trades}
          positions={portfolio?.positions ?? []}
          analyzedTickers={analyzedTickers}
          isRunning={isRunning}
          isDone={isDone}
          currentAgentDate={currentAgentDate}
        />
      </div>
    </div>
  );
}
