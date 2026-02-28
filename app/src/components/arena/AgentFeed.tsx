"use client";

import { useRef, useEffect } from "react";
import { AgentEvent } from "@/lib/agent/types";
import { ToolCallCard } from "./ToolCallCard";
import { Brain, MessageSquare, TrendingUp, TrendingDown } from "lucide-react";

// Pair tool_call events with their results
type FeedItem =
  | { kind: "thinking"; content: string }
  | { kind: "message"; content: string }
  | { kind: "tool"; tool: string; input: Record<string, unknown>; result: Record<string, unknown> | null; pending: boolean }
  | { kind: "trade"; direction: "long" | "short" | "call" | "put"; ticker: string; notional: number; reasoning: string };

function buildFeedItems(events: AgentEvent[]): FeedItem[] {
  const items: FeedItem[] = [];
  const pendingTools = new Map<string, number>(); // tool name -> items index

  for (const ev of events) {
    switch (ev.type) {
      case "thinking":
        items.push({ kind: "thinking", content: ev.content });
        break;
      case "message":
        items.push({ kind: "message", content: ev.content });
        break;
      case "tool_call": {
        const idx = items.length;
        items.push({ kind: "tool", tool: ev.tool, input: ev.input, result: null, pending: true });
        pendingTools.set(ev.tool, idx);
        break;
      }
      case "tool_result": {
        const idx = pendingTools.get(ev.tool);
        if (idx != null && items[idx]?.kind === "tool") {
          (items[idx] as FeedItem & { kind: "tool" }).result = ev.result;
          (items[idx] as FeedItem & { kind: "tool" }).pending = false;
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
    }
  }
  return items;
}

export function AgentFeed({ events, isRunning }: { events: AgentEvent[]; isRunning: boolean }) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const items = buildFeedItems(events);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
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
      {items.map((item, i) => {
        switch (item.kind) {
          case "thinking":
            return (
              <div key={i} className="flex gap-2 items-start">
                <Brain size={14} className="text-gray-400 mt-0.5 shrink-0" />
                <div className="text-sm text-gray-600 bg-gray-50 rounded-lg px-3 py-2 whitespace-pre-wrap leading-relaxed">
                  {item.content}
                </div>
              </div>
            );
          case "message":
            return (
              <div key={i} className="flex gap-2 items-start">
                <MessageSquare size={14} className="text-gray-400 mt-0.5 shrink-0" />
                <div className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">
                  {item.content}
                </div>
              </div>
            );
          case "tool":
            return (
              <ToolCallCard
                key={i}
                tool={item.tool}
                input={item.input}
                result={item.result}
                isPending={item.pending}
              />
            );
          case "trade": {
            const isBullish = item.direction === "long" || item.direction === "call";
            const isOption = item.direction === "call" || item.direction === "put";
            return (
              <div
                key={i}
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
        }
      })}
      {isRunning && (
        <div className="flex items-center gap-2 text-sm text-gray-400">
          <div className="flex gap-1">
            <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
            <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
            <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
          </div>
          Agent is thinking...
        </div>
      )}
      <div ref={bottomRef} />
    </div>
  );
}
