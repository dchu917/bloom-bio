"use client";

import { useEffect, useState, useCallback } from "react";
import { X, Loader2 } from "lucide-react";
import { BrowserPreview } from "./BrowserPreview";

export function BrowseModal({
  url,
  onClose,
}: {
  url: string;
  onClose: () => void;
}) {
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [title, setTitle] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function fetchScreenshot() {
      try {
        const res = await fetch("/api/browse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url }),
        });
        const data = await res.json();
        if (cancelled) return;

        if (data.error) {
          setError(data.error);
        } else {
          setImageBase64(data.image_base64);
          setTitle(data.title || "");
        }
      } catch (e) {
        if (!cancelled) setError(String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchScreenshot();
    return () => {
      cancelled = true;
    };
  }, [url]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    },
    [onClose]
  );

  useEffect(() => {
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white shadow-2xl w-screen h-screen flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-100">
          <div className="flex-1 min-w-0">
            {title && (
              <div className="text-sm font-medium text-gray-900 truncate">
                {title}
              </div>
            )}
            <div className="text-xs text-gray-400 font-mono truncate">
              {url}
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors"
          >
            <X size={16} className="text-gray-500" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0">
          {loading ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-gray-400">
              <Loader2 size={28} className="animate-spin" />
              <span className="text-sm">Loading page...</span>
            </div>
          ) : error ? (
            <div className="h-full flex flex-col items-center justify-center gap-2 text-red-400">
              <span className="text-sm">Failed to load page</span>
              <span className="text-xs text-gray-400">{error}</span>
            </div>
          ) : (
            <div className="h-full">
              <BrowserPreview imageBase64={imageBase64} url={url} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
