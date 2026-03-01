"use client";

import { Globe, Lock } from "lucide-react";

export function BrowserPreview({
  imageBase64,
  url,
}: {
  imageBase64: string | null;
  url: string | null;
}) {
  return (
    <div className="rounded-xl border border-gray-200 overflow-hidden bg-white shadow-sm h-full flex flex-col">
      {/* Fake browser chrome */}
      <div className="flex items-center gap-2 px-3 py-2 bg-gray-100 border-b border-gray-200">
        {/* Traffic lights */}
        <div className="flex items-center gap-1.5">
          <div className="w-2.5 h-2.5 rounded-full bg-red-400" />
          <div className="w-2.5 h-2.5 rounded-full bg-amber-400" />
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
        </div>
        {/* URL bar */}
        <div className="flex-1 flex items-center gap-1.5 bg-white rounded-md px-2.5 py-1 border border-gray-200 min-w-0">
          <Lock size={10} className="text-gray-400 shrink-0" />
          <span className="text-[11px] text-gray-500 truncate font-mono">
            {url || "about:blank"}
          </span>
        </div>
      </div>
      {/* Viewport */}
      <div className="flex-1 bg-gray-50 flex items-center justify-center min-h-0 overflow-hidden">
        {imageBase64 ? (
          <img
            src={`data:image/jpeg;base64,${imageBase64}`}
            alt="Browser screenshot"
            className="w-full h-full object-contain"
          />
        ) : (
          <div className="flex flex-col items-center gap-2 text-gray-300">
            <Globe size={32} />
            <span className="text-xs">Waiting for browser activity...</span>
          </div>
        )}
      </div>
    </div>
  );
}
