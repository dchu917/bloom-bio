"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { X, Loader2, Play } from "lucide-react";

type Status = "creating" | "connecting" | "running" | "error";

export function SandboxBrowserModal({
  scenarioId,
  ticker,
  company,
  urls,
  onClose,
}: {
  scenarioId: string;
  ticker: string;
  company: string;
  urls: string[];
  onClose: () => void;
}) {
  const [status, setStatus] = useState<Status>("creating");
  const [sandboxId, setSandboxId] = useState<string | null>(null);
  const [vncUrl, setVncUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cancelledRef = useRef(false);

  // Create sandbox on mount
  useEffect(() => {
    cancelledRef.current = false;

    async function createSandbox() {
      try {
        const res = await fetch("/api/sandbox", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ urls, scenarioId, ticker }),
        });
        const data = await res.json();
        if (cancelledRef.current) return;

        if (data.error) {
          setError(data.error);
          setStatus("error");
        } else {
          setSandboxId(data.sandboxId);
          setVncUrl(data.vncUrl);
          setStatus("connecting");
        }
      } catch (e) {
        if (!cancelledRef.current) {
          setError(String(e));
          setStatus("error");
        }
      }
    }

    createSandbox();

    return () => {
      cancelledRef.current = true;
    };
  }, [urls, scenarioId, ticker]);

  // Cleanup sandbox on close
  const handleClose = useCallback(() => {
    if (sandboxId) {
      fetch(`/api/sandbox?id=${encodeURIComponent(sandboxId)}`, {
        method: "DELETE",
      }).catch(() => {});
    }
    onClose();
  }, [sandboxId, onClose]);

  // ESC to close
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [handleClose]);

  const statusText = {
    creating: "Creating cloud sandbox...",
    connecting: "Connecting to browser...",
    running: "Browser agent running",
    error: "Error",
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="bg-white shadow-2xl w-screen h-screen flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-100">
          <div className="flex items-center gap-2">
            {status === "running" && (
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            )}
            {(status === "creating" || status === "connecting") && (
              <Loader2 size={14} className="animate-spin text-gray-400" />
            )}
            {status === "error" && (
              <span className="w-2 h-2 rounded-full bg-red-400" />
            )}
            <Play size={14} className="text-emerald-600" />
            <span className="text-sm font-semibold text-gray-900 font-mono">
              {ticker}
            </span>
            <span className="text-sm text-gray-500">{company}</span>
          </div>
          <span className="text-xs text-gray-400">{statusText[status]}</span>
          <button
            onClick={handleClose}
            className="ml-auto p-1.5 rounded-lg hover:bg-gray-100 transition-colors"
          >
            <X size={16} className="text-gray-500" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0">
          {vncUrl ? (
            <iframe
              src={vncUrl}
              className="w-full h-full border-0"
              allow="clipboard-read; clipboard-write"
              onLoad={() => setStatus("running")}
            />
          ) : error ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-red-400">
              <span className="text-sm font-medium">
                Failed to create sandbox
              </span>
              <span className="text-xs text-gray-400 max-w-md text-center">
                {error}
              </span>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center gap-4 text-gray-400">
              <div className="relative">
                <div className="w-16 h-16 rounded-full border-2 border-gray-200 flex items-center justify-center">
                  <Loader2 size={28} className="animate-spin text-emerald-500" />
                </div>
              </div>
              <div className="text-center">
                <div className="text-sm font-medium text-gray-600">
                  Spinning up cloud browser...
                </div>
                <div className="text-xs text-gray-400 mt-1">
                  Setting up sandbox and installing browser...
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 max-w-md justify-center">
                {urls.slice(0, 3).map((url, i) => (
                  <span
                    key={i}
                    className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 truncate max-w-[200px]"
                  >
                    {url.replace(/^https?:\/\//, "")}
                  </span>
                ))}
                {urls.length > 3 && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">
                    +{urls.length - 3} more
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
