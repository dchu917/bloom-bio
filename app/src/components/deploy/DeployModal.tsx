"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { X, Square, Rocket } from "lucide-react";
import { Strategy } from "@/lib/agent/types";
import { DeployEvent, DeploySource } from "@/lib/deploy/types";
import { DeployFeed } from "./DeployFeed";
import { BrowserPreview } from "./BrowserPreview";
import { SourceBadge } from "./SourceBadge";

const ALL_SOURCES: DeploySource[] = ["fda", "sec", "pubmed"];

export function DeployModal({
  strategy,
  onClose,
}: {
  strategy: Strategy;
  onClose: () => void;
}) {
  const [events, setEvents] = useState<DeployEvent[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [runId, setRunId] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<DeploySource | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Derived: latest screenshot and URL
  const latestScreenshot = [...events]
    .reverse()
    .find(
      (e): e is DeployEvent & { type: "screenshot" } =>
        e.type === "screenshot" &&
        (!sourceFilter || e.source === sourceFilter)
    );

  const latestUrl = [...events]
    .reverse()
    .find(
      (e): e is DeployEvent & { type: "browser_action" } =>
        e.type === "browser_action" &&
        (!sourceFilter || e.source === sourceFilter)
    );

  // ── Polling loop ──────────────────────────────────────────────────

  const pollRun = useCallback(
    async (id: string) => {
      const controller = new AbortController();
      abortRef.current = controller;
      let cursor = 0;

      while (!controller.signal.aborted) {
        try {
          const res = await fetch(
            `/api/deploy/run?id=${encodeURIComponent(id)}&from=${cursor}`,
            { signal: controller.signal }
          );
          if (!res.ok) {
            setIsRunning(false);
            return;
          }
          const { events: newEvents, done, total } = await res.json();

          if (newEvents.length > 0) {
            setEvents((prev) => [...prev, ...newEvents]);
            cursor = total;
          }

          if (done) {
            setIsRunning(false);
            return;
          }
          await new Promise((r) => setTimeout(r, 500));
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") return;
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
      setIsRunning(false);
    },
    []
  );

  // ── Start ─────────────────────────────────────────────────────────

  const handleStart = useCallback(async () => {
    abortRef.current?.abort();
    setEvents([]);
    setIsRunning(true);
    setSourceFilter(null);

    try {
      const res = await fetch("/api/deploy/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          strategy_name: strategy.name,
          strategy_prompt: strategy.prompt,
        }),
      });
      const { run_id } = await res.json();
      setRunId(run_id);
      pollRun(run_id);
    } catch {
      setIsRunning(false);
    }
  }, [strategy, pollRun]);

  // ── Stop ──────────────────────────────────────────────────────────

  const handleStop = useCallback(async () => {
    abortRef.current?.abort();
    if (runId) {
      await fetch(`/api/deploy/run?id=${encodeURIComponent(runId)}`, {
        method: "DELETE",
      });
    }
    setIsRunning(false);
  }, [runId]);

  // Auto-start on mount
  useEffect(() => {
    handleStart();
    return () => {
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative w-[95vw] max-w-6xl h-[85vh] bg-[#faf8f6] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-white">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 flex items-center justify-center">
              <Rocket size={16} className="text-emerald-600" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-gray-900">
                Deploy Live — {strategy.name}
              </h2>
              <p className="text-xs text-gray-500">
                Monitoring FDA, SEC, and PubMed for biotech catalysts
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isRunning ? (
              <button
                onClick={handleStop}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-red-50 text-red-600 text-xs font-medium hover:bg-red-100 transition-colors"
              >
                <Square size={12} />
                Stop
              </button>
            ) : (
              <button
                onClick={handleStart}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-600 text-xs font-medium hover:bg-emerald-100 transition-colors"
              >
                <Rocket size={12} />
                Restart
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Source filter bar */}
        <div className="flex items-center gap-2 px-6 py-2 border-b border-gray-100 bg-white">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 mr-1">
            Filter:
          </span>
          <button
            onClick={() => setSourceFilter(null)}
            className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
              sourceFilter === null
                ? "bg-gray-900 text-white"
                : "bg-gray-100 text-gray-500 hover:bg-gray-200"
            }`}
          >
            All
          </button>
          {ALL_SOURCES.map((src) => (
            <button
              key={src}
              onClick={() =>
                setSourceFilter(sourceFilter === src ? null : src)
              }
              className={`transition-opacity ${
                sourceFilter === src ? "opacity-100" : "opacity-60 hover:opacity-100"
              }`}
            >
              <SourceBadge source={src} />
            </button>
          ))}
          {/* Event count */}
          <span className="ml-auto text-[10px] text-gray-400">
            {events.length} events
          </span>
        </div>

        {/* Content: split layout */}
        <div className="flex-1 flex min-h-0">
          {/* Left: Feed */}
          <div className="w-1/2 border-r border-gray-200 overflow-y-auto px-4 py-3">
            <DeployFeed
              events={events}
              isRunning={isRunning}
              sourceFilter={sourceFilter}
            />
          </div>

          {/* Right: Browser preview */}
          <div className="w-1/2 p-4">
            <BrowserPreview
              imageBase64={latestScreenshot?.image_base64 ?? null}
              url={latestUrl?.url ?? null}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
