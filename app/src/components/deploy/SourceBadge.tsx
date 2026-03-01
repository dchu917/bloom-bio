"use client";

import { DeploySource } from "@/lib/deploy/types";

const SOURCE_CONFIG: Record<DeploySource, { label: string; bg: string; text: string }> = {
  fda: { label: "FDA", bg: "bg-blue-100", text: "text-blue-700" },
  sec: { label: "SEC", bg: "bg-amber-100", text: "text-amber-700" },
  pubmed: { label: "PubMed", bg: "bg-purple-100", text: "text-purple-700" },
};

export function SourceBadge({ source }: { source: DeploySource }) {
  const config = SOURCE_CONFIG[source];
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider ${config.bg} ${config.text}`}
    >
      {config.label}
    </span>
  );
}
