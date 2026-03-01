"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Database, Search, TrendingUp, Wallet, Info, BookOpen, ExternalLink, Globe } from "lucide-react";
import { BrowseModal } from "@/components/deploy/BrowseModal";

const TOOL_CONFIG: Record<string, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  compare_to_soc: { label: "SOC Comparison", color: "text-gray-700", bg: "bg-gray-50", icon: Database },
  search_pubmed: { label: "PubMed Search", color: "text-blue-700", bg: "bg-blue-50", icon: Search },
  execute_trade: { label: "Execute Trade", color: "text-emerald-700", bg: "bg-emerald-50", icon: TrendingUp },
  get_portfolio: { label: "Portfolio Check", color: "text-amber-700", bg: "bg-amber-50", icon: Wallet },
  get_stock_info: { label: "Stock Info", color: "text-cyan-700", bg: "bg-cyan-50", icon: Info },
};

function SocDeltaBar({ label, reported, soc, unit }: { label: string; reported: number | null; soc: number; unit: string }) {
  if (reported == null) return null;
  const delta = reported - soc;
  const isPositive = delta > 0;
  const maxVal = Math.max(reported, soc) * 1.2;

  return (
    <div className="mt-2">
      <div className="text-xs text-gray-500 mb-1">{label}</div>
      <div className="flex items-center gap-2">
        <div className="flex-1 space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-400 w-12">SOC</span>
            <div className="flex-1 h-4 bg-gray-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-gray-300 rounded-full"
                style={{ width: `${(soc / maxVal) * 100}%` }}
              />
            </div>
            <span className="text-xs font-mono w-16 text-right">{soc}{unit}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-400 w-12">Trial</span>
            <div className="flex-1 h-4 bg-gray-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${isPositive ? "bg-emerald-400" : "bg-red-400"}`}
                style={{ width: `${(reported / maxVal) * 100}%` }}
              />
            </div>
            <span className="text-xs font-mono w-16 text-right">{reported}{unit}</span>
          </div>
        </div>
        <div className={`text-sm font-semibold px-2 py-0.5 rounded ${isPositive ? "text-emerald-700 bg-emerald-50" : "text-red-700 bg-red-50"}`}>
          {isPositive ? "+" : ""}{delta.toFixed(1)}{unit}
        </div>
      </div>
    </div>
  );
}

interface PubMedArticle {
  pmid: string;
  title: string;
  authors: string;
  journal: string;
  year: number;
  doi: string;
  abstract: string;
  key_findings: string[];
  relevance: string;
  pubmed_url?: string;
}

function PubMedArticleCard({ article, onBrowse }: { article: PubMedArticle; onBrowse?: (url: string) => void }) {
  const [showFull, setShowFull] = useState(false);

  return (
    <div className="border border-blue-100 rounded-lg overflow-hidden">
      <button
        onClick={() => setShowFull(!showFull)}
        className="w-full text-left px-3 py-2 hover:bg-blue-50/50 transition-colors"
      >
        <div className="flex items-start gap-2">
          <BookOpen size={12} className="text-blue-400 mt-0.5 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="text-xs font-medium text-gray-900 leading-snug">
              {article.title}
            </div>
            <div className="text-xs text-gray-400 mt-0.5">
              {article.authors} &middot; <span className="font-medium">{article.journal}</span> ({article.year})
            </div>
          </div>
          {showFull ? (
            <ChevronDown size={12} className="text-gray-400 shrink-0 mt-0.5" />
          ) : (
            <ChevronRight size={12} className="text-gray-400 shrink-0 mt-0.5" />
          )}
        </div>
      </button>

      {showFull && (
        <div className="px-3 pb-3 space-y-2 border-t border-blue-50">
          {/* Relevance tag */}
          {article.relevance && (
            <div className="mt-2 flex items-center gap-1.5">
              <span className="text-xs px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 font-medium">
                Relevance
              </span>
              <span className="text-xs text-gray-600">{article.relevance}</span>
            </div>
          )}

          {/* Key Findings */}
          {article.key_findings?.length > 0 && (
            <div>
              <div className="text-xs font-medium text-gray-700 mb-1">Key Findings</div>
              <ul className="space-y-0.5">
                {article.key_findings.map((f: string, i: number) => (
                  <li key={i} className="text-xs text-gray-600 flex items-start gap-1.5">
                    <span className="text-emerald-500 mt-px shrink-0">&#8226;</span>
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Abstract */}
          <div>
            <div className="text-xs font-medium text-gray-700 mb-1">Abstract</div>
            <p className="text-xs text-gray-500 leading-relaxed">{article.abstract}</p>
          </div>

          {/* DOI link + browse button */}
          <div className="flex items-center gap-2 pt-1">
            <div className="flex items-center gap-1.5 flex-1 min-w-0">
              <ExternalLink size={10} className="text-blue-400 shrink-0" />
              <span className="text-xs text-blue-500 font-mono truncate">
                PMID: {article.pmid} &middot; {article.doi}
              </span>
            </div>
            {article.pubmed_url && onBrowse && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onBrowse(article.pubmed_url!);
                }}
                className="flex items-center gap-1 text-xs px-2 py-1 rounded-md bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors shrink-0"
              >
                <Globe size={10} />
                View in browser
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function PubMedResultsView({ result, onBrowse }: { result: Record<string, unknown>; onBrowse?: (url: string) => void }) {
  const results = (result.results as PubMedArticle[]) || [];
  const query = result.query as string;

  return (
    <div className="px-3 py-2 bg-white border-t border-gray-50 space-y-2">
      <div className="flex items-center gap-2">
        <span className="text-xs text-gray-400">Query:</span>
        <span className="text-xs font-medium text-gray-700">&ldquo;{query}&rdquo;</span>
        <span className="text-xs text-gray-400 ml-auto">{results.length} results</span>
      </div>
      {results.map((article) => (
        <PubMedArticleCard key={article.pmid} article={article} onBrowse={onBrowse} />
      ))}
    </div>
  );
}

export function ToolCallCard({
  tool,
  input,
  result,
  isPending,
}: {
  tool: string;
  input: Record<string, unknown>;
  result: Record<string, unknown> | null;
  isPending: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [browseUrl, setBrowseUrl] = useState<string | null>(null);
  const config = TOOL_CONFIG[tool] ?? { label: tool, color: "text-gray-700", bg: "bg-gray-50", icon: Info };
  const Icon = config.icon;

  // Extract SOC comparison data for inline bars
  const socOrr = result?.soc_orr as { value: number; reported: number | null; delta: number | null } | null;
  const socPfs = result?.soc_pfs as { value: number; reported: number | null; delta: number | null; unit: string } | null;
  const socOs = result?.soc_os as { value: number; reported: number | null; delta: number | null; unit: string } | null;
  const showSocBars = tool === "compare_to_soc" && result && !("error" in result);
  const showPubmed = tool === "search_pubmed" && result && !("error" in result);

  return (
    <div className={`rounded-xl border border-gray-100 overflow-hidden ${isPending ? "animate-pulse" : ""}`}>
      <button
        onClick={() => setExpanded(!expanded)}
        className={`w-full flex items-center gap-2 px-3 py-2 ${config.bg} text-left`}
      >
        <Icon size={14} className={config.color} />
        <span className={`text-sm font-medium ${config.color}`}>{config.label}</span>
        {tool === "search_pubmed" && !isPending && result && (
          <span className="text-xs text-blue-400 ml-1">
            {((result.results as unknown[]) || []).length} articles
          </span>
        )}
        {isPending && <span className="text-xs text-gray-400 ml-auto">running...</span>}
        {!isPending && result && (
          expanded ? <ChevronDown size={14} className="ml-auto text-gray-400" /> : <ChevronRight size={14} className="ml-auto text-gray-400" />
        )}
      </button>

      {/* Inline SOC delta bars (always visible when available) */}
      {showSocBars && (
        <div className="px-3 py-2 bg-white border-t border-gray-50">
          {socOrr && <SocDeltaBar label="ORR" reported={socOrr.reported} soc={socOrr.value} unit="%" />}
          {socPfs && <SocDeltaBar label="Median PFS" reported={socPfs.reported} soc={socPfs.value} unit="mo" />}
          {socOs && <SocDeltaBar label="Median OS" reported={socOs.reported} soc={socOs.value} unit="mo" />}
        </div>
      )}

      {/* PubMed results (always visible when available) */}
      {showPubmed && <PubMedResultsView result={result} onBrowse={setBrowseUrl} />}

      {/* Trade result summary */}
      {tool === "execute_trade" && result && !("error" in result) && (() => {
        const t = result.trade as Record<string, unknown>;
        const dir = t?.direction as string;
        const isBullish = dir === "long" || dir === "call";
        const isOpt = dir === "call" || dir === "put";
        return (
          <div className="px-3 py-2 bg-white border-t border-gray-50">
            <div className="flex items-center gap-2">
              <span className={`text-xs font-semibold px-2 py-0.5 rounded ${isBullish ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}`}>
                {dir?.toUpperCase()}
              </span>
              <span className="text-xs text-gray-600">
                {isOpt
                  ? `${(t?.shares as number)?.toLocaleString()} contracts @ $${(t?.price as number)?.toFixed(2)} prem`
                  : `${(t?.shares as number)?.toLocaleString()} shares @ $${(t?.price as number)?.toFixed(2)}`}
              </span>
              <span className="text-xs text-gray-400 ml-auto">
                ${(t?.notional as number)?.toLocaleString()}
              </span>
            </div>
          </div>
        );
      })()}

      {/* Press release button for stock info */}
      {tool === "get_stock_info" && result && (result.press_release_url as string) && (
        <div className="px-3 py-2 bg-white border-t border-gray-50">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setBrowseUrl(result.press_release_url as string);
            }}
            className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md bg-cyan-50 text-cyan-600 hover:bg-cyan-100 transition-colors"
          >
            <Globe size={10} />
            View press release
          </button>
        </div>
      )}

      {/* Expanded raw JSON (for non-pubmed tools, or as fallback) */}
      {expanded && !showPubmed && (
        <div className="px-3 py-2 bg-gray-50 border-t border-gray-100 max-h-64 overflow-auto">
          <div className="text-xs text-gray-400 mb-1">Input:</div>
          <pre className="text-xs text-gray-600 whitespace-pre-wrap mb-2">
            {JSON.stringify(input, null, 2)}
          </pre>
          {result && (
            <>
              <div className="text-xs text-gray-400 mb-1">Result:</div>
              <pre className="text-xs text-gray-600 whitespace-pre-wrap">
                {JSON.stringify(result, null, 2)}
              </pre>
            </>
          )}
        </div>
      )}
      {/* For PubMed, expanded shows raw JSON as fallback */}
      {expanded && showPubmed && (
        <div className="px-3 py-2 bg-gray-50 border-t border-gray-100 max-h-48 overflow-auto">
          <div className="text-xs text-gray-400 mb-1">Raw JSON:</div>
          <pre className="text-xs text-gray-600 whitespace-pre-wrap">
            {JSON.stringify(result, null, 2)}
          </pre>
        </div>
      )}

      {/* Browse modal */}
      {browseUrl && (
        <BrowseModal url={browseUrl} onClose={() => setBrowseUrl(null)} />
      )}
    </div>
  );
}
