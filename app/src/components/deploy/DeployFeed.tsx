"use client";

import { useRef, useEffect } from "react";
import { DeployEvent, DeploySource } from "@/lib/deploy/types";
import { SourceBadge } from "./SourceBadge";
import {
  Brain,
  Globe,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  ExternalLink,
} from "lucide-react";

function RelevanceBar({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  const color =
    pct >= 60 ? "bg-emerald-500" : pct >= 30 ? "bg-amber-500" : "bg-gray-300";
  return (
    <div className="flex items-center gap-1.5">
      <div className="w-16 h-1.5 bg-gray-100 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-[10px] text-gray-400">{pct}%</span>
    </div>
  );
}

function EventItem({
  event,
  isLatest,
}: {
  event: DeployEvent;
  isLatest: boolean;
}) {
  switch (event.type) {
    case "status":
      return (
        <div className="flex items-center gap-2 py-1.5">
          {isLatest && (
            <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse shrink-0" />
          )}
          {!isLatest && (
            <span className="w-1.5 h-1.5 bg-gray-300 rounded-full shrink-0" />
          )}
          <span className="text-xs text-gray-500">{event.message}</span>
          {event.source && <SourceBadge source={event.source} />}
        </div>
      );

    case "browser_action":
      return (
        <div className="flex items-start gap-2 py-1.5">
          <Globe size={14} className="text-blue-400 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-gray-700">
                {event.action}
              </span>
              <SourceBadge source={event.source} />
            </div>
            <a
              href={event.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] text-blue-500 hover:underline truncate block font-mono"
            >
              {event.url}
            </a>
          </div>
        </div>
      );

    case "thinking":
      return (
        <div className="flex items-start gap-2 py-1.5">
          <Brain size={14} className="text-gray-400 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-0.5">
              <SourceBadge source={event.source} />
            </div>
            <p className="text-sm text-gray-700 bg-gray-50 rounded-lg px-3 py-2 leading-relaxed">
              {event.content}
              {isLatest && (
                <span className="inline-block w-1.5 h-4 ml-0.5 bg-gray-400 animate-pulse align-text-bottom" />
              )}
            </p>
          </div>
        </div>
      );

    case "finding":
      return (
        <div className="rounded-xl border border-gray-200 p-3 bg-white">
          <div className="flex items-start justify-between gap-2 mb-1">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles size={14} className="text-amber-500 shrink-0" />
              <SourceBadge source={event.source} />
            </div>
            <RelevanceBar value={event.relevance} />
          </div>
          <h4 className="text-sm font-medium text-gray-900 mb-1 leading-snug">
            {event.title}
          </h4>
          <p className="text-xs text-gray-500 leading-relaxed mb-2">
            {event.summary}
          </p>
          {event.url && (
            <a
              href={event.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-blue-500 hover:underline"
            >
              <ExternalLink size={10} />
              View source
            </a>
          )}
        </div>
      );

    case "error":
      return (
        <div className="flex items-start gap-2 py-1.5">
          <AlertTriangle size={14} className="text-red-400 mt-0.5 shrink-0" />
          <div className="min-w-0">
            {event.source && <SourceBadge source={event.source} />}
            <p className="text-xs text-red-600 mt-0.5">{event.message}</p>
          </div>
        </div>
      );

    case "done":
      return (
        <div className="flex items-center gap-2 py-2">
          <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />
          <span className="text-xs font-medium text-emerald-700">
            {event.message}
          </span>
        </div>
      );

    case "screenshot":
      // Screenshots are rendered in BrowserPreview, not in the feed
      return null;

    default:
      return null;
  }
}

export function DeployFeed({
  events,
  isRunning,
  sourceFilter,
}: {
  events: DeployEvent[];
  isRunning: boolean;
  sourceFilter: DeploySource | null;
}) {
  const bottomRef = useRef<HTMLDivElement>(null);

  // Filter events by source
  const filteredEvents = sourceFilter
    ? events.filter((e) => {
        if ("source" in e && e.source) return e.source === sourceFilter;
        // Always show global status, done, and error events
        return e.type === "done" || (e.type === "status" && !("source" in e));
      })
    : events;

  // Auto-scroll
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
        parent.scrollTop = parent.scrollHeight;
        return;
      }
      parent = parent.parentElement;
    }
  }, [filteredEvents.length]);

  if (filteredEvents.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-gray-400 text-sm">
        {isRunning ? "Starting monitors..." : "No events yet"}
      </div>
    );
  }

  return (
    <div className="space-y-2 pb-4">
      {filteredEvents.map((event, i) => (
        <div key={i} className="animate-feed-in">
          <EventItem
            event={event}
            isLatest={isRunning && i === filteredEvents.length - 1}
          />
        </div>
      ))}
      {isRunning && (
        <div className="flex items-center gap-3 text-sm text-gray-400 animate-feed-in">
          <div className="relative flex items-center justify-center w-5 h-5">
            <span className="absolute w-5 h-5 rounded-full bg-emerald-400/20 animate-ping" />
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
          </div>
          <span className="animate-pulse">Monitoring...</span>
        </div>
      )}
      <div ref={bottomRef} />
    </div>
  );
}
