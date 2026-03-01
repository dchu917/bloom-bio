"use client";

import { useRef, useEffect, useState, useMemo } from "react";
import { AgentEvent, CatalystScenario } from "@/lib/agent/types";
import { ToolCallCard } from "./ToolCallCard";
import {
  Brain,
  MessageSquare,
  TrendingUp,
  TrendingDown,
  ChevronDown,
  ChevronRight,
  FlaskConical,
  Database,
} from "lucide-react";

// ── Feed item types ──────────────────────────────────────────────────

type FeedItem =
  | { kind: "thinking"; content: string }
  | { kind: "message"; content: string }
  | { kind: "status"; content: string }
  | {
      kind: "tool";
      tool: string;
      input: Record<string, unknown>;
      result: Record<string, unknown> | null;
      pending: boolean;
    }
  | {
      kind: "trade";
      direction: "long" | "short" | "call" | "put";
      ticker: string;
      notional: number;
      reasoning: string;
    };

type CatalystGroup = {
  ticker: string | null;
  company: string;
  phase: string;
  disease: string;
  line: string;
  items: FeedItem[];
  trade: FeedItem | null;
};

// ── Build feed items from raw events ─────────────────────────────────

function buildFeedItems(events: AgentEvent[]): FeedItem[] {
  const items: FeedItem[] = [];
  const pendingTools = new Map<string, number>();

  for (const ev of events) {
    switch (ev.type) {
      case "thinking":
        items.push({ kind: "thinking", content: ev.content });
        break;
      case "message":
        items.push({ kind: "message", content: ev.content });
        break;
      case "message_delta": {
        // Merge deltas into the last thinking or message block
        const last = items[items.length - 1];
        if (last && (last.kind === "message" || last.kind === "thinking")) {
          last.content += ev.content;
        } else {
          items.push({ kind: "thinking", content: ev.content });
        }
        break;
      }
      case "tool_call": {
        const idx = items.length;
        items.push({
          kind: "tool",
          tool: ev.tool,
          input: ev.input,
          result: null,
          pending: true,
        });
        pendingTools.set(ev.tool, idx);
        break;
      }
      case "tool_result": {
        const idx = pendingTools.get(ev.tool);
        if (idx != null && items[idx]?.kind === "tool") {
          const t = items[idx] as FeedItem & { kind: "tool" };
          t.result = ev.result;
          t.pending = false;
        }
        pendingTools.delete(ev.tool);
        break;
      }
      case "trade":
        items.push({
          kind: "trade",
          direction: ev.trade.direction,
          ticker: ev.trade.ticker,
          notional: ev.trade.notional,
          reasoning: ev.trade.reasoning,
        });
        break;
      case "status":
        items.push({ kind: "status", content: ev.message });
        break;
    }
  }
  return items;
}

// ── Detect ticker context for a feed item ────────────────────────────

function detectTicker(
  item: FeedItem,
  scenarios: CatalystScenario[]
): string | null {
  if (item.kind === "trade") return item.ticker;

  if (item.kind === "tool") {
    const input = item.input as Record<string, unknown>;
    if (typeof input.ticker === "string") return input.ticker;
    if (item.tool === "compare_to_soc" && input.disease && input.line) {
      const d = (input.disease as string).toLowerCase();
      const l = input.line as string;
      const match = scenarios.find(
        (s) => s.disease.toLowerCase() === d && s.line === l
      );
      if (match) return match.ticker;
    }
    if (item.tool === "search_pubmed" && typeof input.query === "string") {
      const q = input.query.toLowerCase();
      for (const s of scenarios) {
        if (
          q.includes(s.ticker.toLowerCase()) ||
          q.includes(s.disease.toLowerCase()) ||
          q.includes(s.drug_name.toLowerCase()) ||
          q.includes(s.mechanism.toLowerCase().split(" ")[0])
        ) {
          return s.ticker;
        }
      }
    }
  }

  if (item.kind === "message" || item.kind === "thinking") {
    const text = item.content;
    for (const s of scenarios) {
      if (text.includes(s.ticker) || text.includes(s.company)) {
        return s.ticker;
      }
    }
  }

  return null;
}

// ── Group items by catalyst ──────────────────────────────────────────

function groupByCatalyst(
  items: FeedItem[],
  scenarios: CatalystScenario[]
): CatalystGroup[] {
  const groups: CatalystGroup[] = [];
  let currentTicker: string | null = null;
  let currentGroup: CatalystGroup | null = null;

  const scenarioMap = new Map(scenarios.map((s) => [s.ticker, s]));

  function pushGroup() {
    if (currentGroup && currentGroup.items.length > 0) {
      groups.push(currentGroup);
    }
  }

  function makeGroup(ticker: string | null): CatalystGroup {
    const s = ticker ? scenarioMap.get(ticker) : null;
    return {
      ticker,
      company: s?.company ?? "Overview",
      phase: s?.phase ?? "",
      disease: s?.disease ?? "",
      line: s?.line ?? "",
      items: [],
      trade: null,
    };
  }

  for (const item of items) {
    const ticker = detectTicker(item, scenarios);

    if (ticker && ticker !== currentTicker) {
      pushGroup();
      currentTicker = ticker;
      currentGroup = makeGroup(ticker);
    }

    if (!currentGroup) {
      currentGroup = makeGroup(null);
    }

    if (item.kind === "trade") {
      currentGroup.trade = item;
    }

    currentGroup.items.push(item);
  }
  pushGroup();

  return groups;
}

// ── Trade Decision Card ──────────────────────────────────────────────

function TradeDecision({ item }: { item: FeedItem & { kind: "trade" } }) {
  const isBullish = item.direction === "long" || item.direction === "call";
  const isOption = item.direction === "call" || item.direction === "put";

  return (
    <div
      className={`rounded-xl border-2 p-3 ${
        isBullish
          ? "border-emerald-200 bg-emerald-50"
          : "border-red-200 bg-red-50"
      }`}
    >
      <div className="flex items-center gap-2 mb-1">
        {isBullish ? (
          <TrendingUp size={16} className="text-emerald-600" />
        ) : (
          <TrendingDown size={16} className="text-red-600" />
        )}
        <span
          className={`text-sm font-bold ${
            isBullish ? "text-emerald-700" : "text-red-700"
          }`}
        >
          {item.direction.toUpperCase()} {item.ticker}
        </span>
        {isOption && (
          <span className="text-xs px-1.5 py-0.5 rounded bg-white/60 text-gray-500 font-medium">
            OPTIONS
          </span>
        )}
        <span className="text-xs text-gray-500 ml-auto">
          ${item.notional.toLocaleString()}
        </span>
      </div>
      <p className="text-xs text-gray-600">{item.reasoning}</p>
    </div>
  );
}

// ── Reasoning block with clickable data sources ──────────────────────

function ReasoningBlock({
  item,
  dataSources,
  isStreaming = false,
}: {
  item: FeedItem & { kind: "thinking" | "message" };
  dataSources: FeedItem[];
  isStreaming?: boolean;
}) {
  const [showSources, setShowSources] = useState(false);
  const hasData = dataSources.length > 0;
  const isThinking = item.kind === "thinking";

  return (
    <div>
      <button
        onClick={() => hasData && setShowSources(!showSources)}
        className={`flex gap-2 items-start w-full text-left ${
          hasData ? "cursor-pointer group" : ""
        }`}
      >
        {isThinking ? (
          <Brain size={14} className="text-gray-400 mt-0.5 shrink-0" />
        ) : (
          <MessageSquare size={14} className="text-gray-400 mt-0.5 shrink-0" />
        )}
        <div
          className={`flex-1 text-sm whitespace-pre-wrap leading-relaxed ${
            isThinking
              ? "text-gray-700 bg-gray-100 rounded-lg px-3 py-2"
              : "text-gray-700"
          } ${hasData ? "group-hover:bg-gray-200 rounded-lg transition-colors" : ""}`}
        >
          {item.content}
          {isStreaming && (
            <span className="inline-block w-1.5 h-4 ml-0.5 bg-gray-400 animate-pulse align-text-bottom" />
          )}
        </div>
        {hasData && (
          <div className="flex items-center gap-1 shrink-0 mt-0.5">
            <Database size={12} className="text-gray-300 group-hover:text-gray-500 transition-colors" />
            {showSources ? (
              <ChevronDown size={12} className="text-gray-300" />
            ) : (
              <ChevronRight size={12} className="text-gray-300" />
            )}
          </div>
        )}
      </button>

      {/* Data sources panel */}
      {showSources && (
        <div className="ml-6 mt-2 space-y-2 pl-3 border-l-2 border-gray-100">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-gray-400">
            Data Sources
          </div>
          {dataSources.map((src, i) => (
            <FeedItemView key={i} item={src} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Single feed item renderer ────────────────────────────────────────

function StatusLine({ content, isLatest }: { content: string; isLatest: boolean }) {
  const [elapsed, setElapsed] = useState(0);
  const startTime = useRef(Date.now());

  useEffect(() => {
    if (!isLatest) return;
    startTime.current = Date.now();
    const interval = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startTime.current) / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, [isLatest]);

  return (
    <div className="flex items-center gap-2 py-1">
      <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse" />
      <span className="text-xs italic text-gray-400">
        {content}
        {isLatest && elapsed > 2 && (
          <span className="ml-1 text-gray-300">({elapsed}s)</span>
        )}
      </span>
    </div>
  );
}

function FeedItemView({ item, isLatest = false }: { item: FeedItem; isLatest?: boolean }) {
  switch (item.kind) {
    case "thinking":
    case "message":
      return (
        <ReasoningBlock item={item} dataSources={[]} />
      );
    case "status":
      return <StatusLine content={item.content} isLatest={isLatest} />;
    case "tool":
      return (
        <ToolCallCard
          tool={item.tool}
          input={item.input}
          result={item.result}
          isPending={item.pending}
        />
      );
    case "trade":
      return <TradeDecision item={item} />;
  }
}

// ── Catalyst Group Card ──────────────────────────────────────────────

function CatalystGroupCard({
  group,
  defaultExpanded,
  isStreamingText = false,
  isLastGroup = false,
}: {
  group: CatalystGroup;
  defaultExpanded: boolean;
  isStreamingText?: boolean;
  isLastGroup?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  // Separate reasoning (messages/thinking) from tool calls
  const toolItems = group.items.filter((item) => item.kind === "tool");
  const reasoningItems = group.items.filter(
    (item) => item.kind === "message" || item.kind === "thinking"
  );

  // For ungrouped/overview items, render flat
  if (!group.ticker) {
    return (
      <div className="space-y-3">
        {group.items.map((item, i) => {
          if (item.kind === "message" || item.kind === "thinking") {
            const isLast = i === group.items.length - 1;
            return (
              <ReasoningBlock
                key={i}
                item={item}
                dataSources={toolItems}
                isStreaming={isStreamingText && isLast}
              />
            );
          }
          // Don't render tool calls standalone in overview — they appear as data sources
          if (item.kind === "tool") return null;
          const isLast = i === group.items.length - 1;
          return <FeedItemView key={i} item={item} isLatest={isLastGroup && isLast} />;
        })}
      </div>
    );
  }

  const isBullish =
    group.trade?.kind === "trade" &&
    (group.trade.direction === "long" || group.trade.direction === "call");

  return (
    <div className="rounded-xl border border-gray-200 overflow-hidden">
      {/* Header */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full text-left px-4 py-3 bg-gray-50 hover:bg-gray-100 transition-colors flex items-center gap-3"
      >
        <FlaskConical size={16} className="text-gray-400 shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-gray-900 font-mono">
              {group.ticker}
            </span>
            <span className="text-sm text-gray-500 truncate">
              {group.company}
            </span>
          </div>
          <div className="text-xs text-gray-400 mt-0.5">
            {group.phase} | {group.disease} {group.line}
          </div>
        </div>
        {/* Decision badge */}
        {group.trade?.kind === "trade" && (
          <span
            className={`text-xs font-bold px-2 py-1 rounded-lg shrink-0 ${
              isBullish
                ? "bg-emerald-100 text-emerald-700"
                : "bg-red-100 text-red-700"
            }`}
          >
            {group.trade.direction.toUpperCase()} $
            {(group.trade.notional / 1_000_000).toFixed(0)}M
          </span>
        )}
        {expanded ? (
          <ChevronDown size={14} className="text-gray-400 shrink-0" />
        ) : (
          <ChevronRight size={14} className="text-gray-400 shrink-0" />
        )}
      </button>

      {/* Expanded content */}
      {expanded && (
        <div className="px-4 py-3 space-y-3 border-t border-gray-100">
          {/* Render reasoning blocks with tool data sources attached */}
          {group.items
            .filter((item) => item.kind !== "trade" && item.kind !== "tool")
            .map((item, i, arr) => {
              if (item.kind === "message" || item.kind === "thinking") {
                const isLast = i === arr.length - 1;
                return (
                  <ReasoningBlock
                    key={i}
                    item={item}
                    dataSources={toolItems}
                    isStreaming={isStreamingText && isLast}
                  />
                );
              }
              const isLast2 = i === arr.length - 1;
              return <FeedItemView key={i} item={item} isLatest={isLastGroup && isLast2} />;
            })}

          {/* If there are only tool calls and no reasoning text, show them directly */}
          {reasoningItems.length === 0 &&
            toolItems.map((item, i) => (
              <FeedItemView key={`tool-${i}`} item={item} />
            ))}

          {/* Final Decision section */}
          {group.trade?.kind === "trade" && (
            <div className="pt-2 border-t border-gray-100">
              <div className="text-[10px] font-semibold uppercase tracking-widest text-gray-400 mb-2">
                Decision
              </div>
              <TradeDecision item={group.trade} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Main AgentFeed ───────────────────────────────────────────────────

export function AgentFeed({
  events,
  isRunning,
  scenarios = [],
}: {
  events: AgentEvent[];
  isRunning: boolean;
  scenarios?: CatalystScenario[];
}) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const items = useMemo(() => buildFeedItems(events), [events]);
  const groups = useMemo(
    () => groupByCatalyst(items, scenarios),
    [items, scenarios]
  );

  // Check if the agent is actively streaming text (thinking or message_delta)
  const lastEvent = events[events.length - 1];
  const isStreamingText = isRunning && (lastEvent?.type === "message_delta" || lastEvent?.type === "thinking");

  // Auto-scroll only when user is near the bottom (not if they scrolled up to read)
  useEffect(() => {
    const el = bottomRef.current;
    if (!el) return;
    let parent = el.parentElement;
    while (parent) {
      const style = getComputedStyle(parent);
      if (
        (style.overflowY === "auto" || style.overflowY === "scroll") &&
        parent.scrollHeight > parent.clientHeight
      ) {
        const distanceFromBottom = parent.scrollHeight - parent.scrollTop - parent.clientHeight;
        if (distanceFromBottom < 150) {
          parent.scrollTop = parent.scrollHeight;
        }
        return;
      }
      parent = parent.parentElement;
    }
  }, [events.length]);

  if (events.length === 0 && !isRunning) {
    return (
      <div className="flex items-center justify-center h-full text-gray-400 text-sm">
        Select a scenario and click &quot;Start Agent&quot; to begin
      </div>
    );
  }

  return (
    <div className="space-y-3 pb-4">
      {groups.map((group, i) => (
        <div key={`${group.ticker ?? "overview"}-${i}`} className="animate-feed-in">
          <CatalystGroupCard
            group={group}
            defaultExpanded={!group.ticker || i === groups.length - 1}
            isStreamingText={isStreamingText && i === groups.length - 1}
            isLastGroup={i === groups.length - 1}
          />
        </div>
      ))}
      {isRunning && !isStreamingText && lastEvent?.type !== "status" && (
        <div className="flex items-center gap-3 text-sm text-gray-400 animate-feed-in">
          <div className="relative flex items-center justify-center w-5 h-5">
            <span className="absolute w-5 h-5 rounded-full bg-emerald-400/20 animate-ping" />
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
          </div>
          <span className="animate-pulse">Thinking...</span>
        </div>
      )}
      <div ref={bottomRef} />
    </div>
  );
}
