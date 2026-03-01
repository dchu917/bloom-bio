"use client";

import { useState, useMemo } from "react";
import useSWR from "swr";
import {
  Search,
  ChevronDown,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  ExternalLink,
  FlaskConical,
  FileText,
  Play,
} from "lucide-react";
import { SandboxBrowserModal } from "@/components/sandbox/SandboxBrowserModal";

interface PatentInfo {
  patent_no: string;
  url: string;
  expiry: string;
  type: string;
}

interface PurpleBookInfo {
  bla_number: string;
  proprietary_name: string;
  proper_name: string;
  applicant: string;
  approval_date: string;
  exclusivity_expiry: string;
  orphan_exclusivity_expiry: string;
  url: string;
}

interface DrugPatentEntry {
  drug_name: string;
  company: string;
  orange_book_patents: PatentInfo[];
  google_patents_url: string;
  purple_book?: PurpleBookInfo;
}

interface CatalystScenario {
  id: string;
  ticker: string;
  company: string;
  disease: string;
  line: string;
  phase: string;
  trial_name: string;
  drug_name: string;
  mechanism: string;
  reported_orr: number;
  reported_median_pfs: number | null;
  reported_median_os: number | null;
  pre_price: number;
  post_price: number;
  market_cap_mm: number;
  catalyst_date: string;
  press_release_summary: string;
  press_release_url?: string;
  difficulty: "easy" | "medium" | "hard";
  // BTA-specific fields
  bta_type?: string;
  bta_indication_detail?: string;
  bta_percent_change?: number;
  bta_nct_id?: string;
  bta_sentiment?: string;
  bta_dataset?: string;
}

const fetcher = (url: string) => fetch(url).then((r) => r.json());

const DIFFICULTY_COLORS: Record<string, string> = {
  easy: "bg-emerald-50 text-emerald-700",
  medium: "bg-amber-50 text-amber-700",
  hard: "bg-red-50 text-red-700",
};

const TYPE_LABELS: Record<string, { label: string; color: string }> = {
  fda_approval: { label: "FDA Approval", color: "bg-emerald-50 text-emerald-700" },
  fda_rejection: { label: "FDA Rejection", color: "bg-red-50 text-red-700" },
  phase3_positive: { label: "Ph3 Positive", color: "bg-emerald-50 text-emerald-700" },
  phase3_negative: { label: "Ph3 Negative", color: "bg-red-50 text-red-700" },
  phase2_positive: { label: "Ph2 Positive", color: "bg-blue-50 text-blue-700" },
  phase2_negative: { label: "Ph2 Negative", color: "bg-orange-50 text-orange-700" },
  topline_positive: { label: "Topline +", color: "bg-emerald-50 text-emerald-700" },
  topline_negative: { label: "Topline -", color: "bg-red-50 text-red-700" },
};

interface DatasetTab {
  id: string;
  label: string;
  url: string;
  count?: number;
}

const DATASET_TABS: DatasetTab[] = [
  { id: "bta-full", label: "All Trials (655)", url: "/data/bta_scenarios.json" },
  { id: "bta-2023", label: "2023 (125)", url: "/data/bta_scenarios_2023.json" },
  { id: "bta-oncology", label: "Oncology (389)", url: "/data/bta_scenarios_oncology.json" },
  { id: "bta-50", label: "Curated 50", url: "/data/bta_scenarios_50.json" },
  { id: "original", label: "Demo", url: "/data/catalyst_scenarios.json" },
];

function formatDate(iso: string): string {
  return new Date(iso + "T00:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function ScenarioCard({ scenario, patents, onBrowseAgent }: { scenario: CatalystScenario; patents?: DrugPatentEntry; onBrowseAgent?: (scenario: CatalystScenario) => void }) {
  const [expanded, setExpanded] = useState(false);
  const isBta = !!scenario.bta_type;
  const pctChange = scenario.bta_percent_change ?? 0;
  const isPositive = pctChange > 0;
  const typeInfo = scenario.bta_type ? TYPE_LABELS[scenario.bta_type] : null;

  return (
    <div className="bg-white rounded-2xl border border-gray-100 hover:border-gray-200 transition-colors">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full text-left p-5"
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="text-lg font-semibold text-gray-900 font-mono">
              {scenario.ticker}
            </div>
            <span className="text-sm text-gray-500 truncate max-w-[200px]">
              {scenario.company}
            </span>
            {isBta && pctChange !== 0 && (
              <span
                className={`flex items-center gap-0.5 text-sm font-bold ${
                  isPositive ? "text-emerald-600" : "text-red-600"
                }`}
              >
                {isPositive ? (
                  <TrendingUp size={14} />
                ) : (
                  <TrendingDown size={14} />
                )}
                {isPositive ? "+" : ""}
                {pctChange.toFixed(1)}%
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {typeInfo && (
              <span
                className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${typeInfo.color}`}
              >
                {typeInfo.label}
              </span>
            )}
            <span
              className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${DIFFICULTY_COLORS[scenario.difficulty]}`}
            >
              {scenario.difficulty}
            </span>
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-gray-50 text-gray-600">
              {scenario.phase}
            </span>
            {expanded ? (
              <ChevronDown size={14} className="text-gray-400" />
            ) : (
              <ChevronRight size={14} className="text-gray-400" />
            )}
          </div>
        </div>

        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-xs text-gray-500">
          <span>
            <span className="text-gray-400">Disease:</span> {scenario.disease}
          </span>
          <span>
            <span className="text-gray-400">Line:</span> {scenario.line}
          </span>
          <span>
            <span className="text-gray-400">Drug:</span> {scenario.drug_name}
          </span>
          {scenario.mechanism && (
            <span>
              <span className="text-gray-400">Mechanism:</span>{" "}
              {scenario.mechanism}
            </span>
          )}
          {isBta && scenario.bta_indication_detail && (
            <span>
              <span className="text-gray-400">Indication:</span>{" "}
              {scenario.bta_indication_detail}
            </span>
          )}
          <span>
            <span className="text-gray-400">Date:</span>{" "}
            {formatDate(scenario.catalyst_date)}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap gap-3">
          {isBta && pctChange !== 0 && (
            <div
              className={`rounded-lg px-3 py-2 text-center min-w-[80px] ${
                isPositive ? "bg-emerald-50" : "bg-red-50"
              }`}
            >
              <div className="text-xs text-gray-400">Move</div>
              <div
                className={`text-sm font-semibold ${
                  isPositive ? "text-emerald-700" : "text-red-700"
                }`}
              >
                {isPositive ? "+" : ""}
                {pctChange.toFixed(1)}%
              </div>
            </div>
          )}
          <div className="bg-gray-50 rounded-lg px-3 py-2 text-center min-w-[80px]">
            <div className="text-xs text-gray-400">Price</div>
            <div className="text-sm font-semibold text-gray-900">
              ${scenario.pre_price.toFixed(2)}
            </div>
          </div>
          {isBta && scenario.post_price > 0 && (
            <div className="bg-gray-50 rounded-lg px-3 py-2 text-center min-w-[80px]">
              <div className="text-xs text-gray-400">Post</div>
              <div className="text-sm font-semibold text-gray-900">
                ${scenario.post_price.toFixed(2)}
              </div>
            </div>
          )}
          {scenario.reported_orr > 0 && (
            <div className="bg-gray-50 rounded-lg px-3 py-2 text-center min-w-[80px]">
              <div className="text-xs text-gray-400">ORR</div>
              <div className="text-sm font-semibold text-gray-900">
                {scenario.reported_orr}%
              </div>
            </div>
          )}
          {scenario.reported_median_pfs != null && (
            <div className="bg-gray-50 rounded-lg px-3 py-2 text-center min-w-[80px]">
              <div className="text-xs text-gray-400">mPFS</div>
              <div className="text-sm font-semibold text-gray-900">
                {scenario.reported_median_pfs} mo
              </div>
            </div>
          )}
          {scenario.reported_median_os != null && (
            <div className="bg-gray-50 rounded-lg px-3 py-2 text-center min-w-[80px]">
              <div className="text-xs text-gray-400">mOS</div>
              <div className="text-sm font-semibold text-gray-900">
                {scenario.reported_median_os} mo
              </div>
            </div>
          )}
          <div className="bg-gray-50 rounded-lg px-3 py-2 text-center min-w-[80px]">
            <div className="text-xs text-gray-400">MCap</div>
            <div className="text-sm font-semibold text-gray-900">
              {scenario.market_cap_mm >= 1000
                ? `$${(scenario.market_cap_mm / 1000).toFixed(1)}B`
                : `$${scenario.market_cap_mm.toFixed(0)}M`}
            </div>
          </div>
        </div>
      </button>

      {expanded && (
        <div className="px-5 pb-5 border-t border-gray-50">
          <div className="mt-4">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-medium text-gray-400 uppercase tracking-wider">
                Press Release
              </h4>
              {scenario.press_release_url && (
                <a
                  href={scenario.press_release_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 text-xs text-blue-500 hover:text-blue-700 font-medium"
                  onClick={(e) => e.stopPropagation()}
                >
                  <ExternalLink size={10} />
                  View Source
                </a>
              )}
            </div>
            <p className="text-sm text-gray-600 leading-relaxed">
              {scenario.press_release_summary}
            </p>
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-gray-400">
            {scenario.trial_name && (
              <span className="max-w-sm truncate">
                Trial: {scenario.trial_name}
              </span>
            )}
            <span>Catalyst: {formatDate(scenario.catalyst_date)}</span>
            {scenario.bta_nct_id && (
              <a
                href={`https://clinicaltrials.gov/study/${scenario.bta_nct_id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 text-blue-500 hover:text-blue-700"
                onClick={(e) => e.stopPropagation()}
              >
                <ExternalLink size={10} />
                {scenario.bta_nct_id}
              </a>
            )}
            {patents?.google_patents_url && (
              <a
                href={patents.google_patents_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 text-blue-500 hover:text-blue-700"
                onClick={(e) => e.stopPropagation()}
              >
                <FileText size={10} />
                Search Patents
              </a>
            )}
            {onBrowseAgent && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onBrowseAgent(scenario);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors text-xs font-medium"
              >
                <Play size={12} />
                Browse with Agent
              </button>
            )}
          </div>

          {/* Orange Book Patents */}
          {patents?.orange_book_patents && patents.orange_book_patents.length > 0 && (
            <div className="mt-4">
              <h4 className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-2">
                FDA Orange Book Patents ({patents.orange_book_patents.length})
              </h4>
              <div className="flex flex-wrap gap-2">
                {patents.orange_book_patents.map((pat) => (
                  <a
                    key={pat.patent_no}
                    href={pat.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 transition-colors text-xs"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <FileText size={10} className="text-blue-500" />
                    <span className="font-mono text-blue-700">US{pat.patent_no}</span>
                    <span className="text-blue-400">
                      {pat.type === "substance + product" ? "S+P" :
                       pat.type === "substance" ? "S" :
                       pat.type === "product" ? "P" :
                       pat.type === "method of use" ? "MoU" : ""}
                    </span>
                    {pat.expiry && (
                      <span className="text-gray-400">
                        exp {pat.expiry.replace(/\s+/g, " ")}
                      </span>
                    )}
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Purple Book (Biologics) */}
          {patents?.purple_book && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <a
                href={patents.purple_book.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 transition-colors"
                onClick={(e) => e.stopPropagation()}
              >
                <ExternalLink size={10} className="text-purple-500" />
                <span className="text-purple-700 font-medium">
                  BLA {patents.purple_book.bla_number}
                </span>
                <span className="text-purple-400">
                  {patents.purple_book.proprietary_name}
                </span>
              </a>
              {patents.purple_book.exclusivity_expiry && (
                <span className="text-gray-400">
                  Exclusivity exp: {patents.purple_book.exclusivity_expiry}
                </span>
              )}
              {patents.purple_book.orphan_exclusivity_expiry && (
                <span className="text-gray-400">
                  Orphan exp: {patents.purple_book.orphan_exclusivity_expiry}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ClinicalTrialsPage() {
  const [activeTab, setActiveTab] = useState("bta-full");
  const activeDataset = DATASET_TABS.find((t) => t.id === activeTab) ?? DATASET_TABS[0];

  const { data: scenarios } = useSWR<CatalystScenario[]>(
    activeDataset.url,
    fetcher
  );
  const { data: patentIndex } = useSWR<Record<string, DrugPatentEntry>>(
    "/data/drug_patents.json",
    fetcher
  );
  const { data: pubmedByNct } = useSWR<Record<string, { pmids: string[] }>>(
    "/data/pubmed_by_nct.json",
    fetcher
  );
  const [sandboxScenario, setSandboxScenario] = useState<CatalystScenario | null>(null);
  const [search, setSearch] = useState("");
  const [difficultyFilter, setDifficultyFilter] = useState<string>("all");
  const [diseaseFilter, setDiseaseFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");

  // Unique diseases for filter
  const diseases = useMemo(() => {
    if (!scenarios) return [];
    const set = new Set(scenarios.map((s) => s.disease));
    return [...set].sort();
  }, [scenarios]);

  // Unique catalyst types for filter
  const catalystTypes = useMemo(() => {
    if (!scenarios) return [];
    const set = new Set(scenarios.filter((s) => s.bta_type).map((s) => s.bta_type!));
    return [...set].sort();
  }, [scenarios]);

  const filtered = useMemo(() => {
    return (scenarios ?? []).filter((s) => {
      const matchesSearch =
        !search ||
        s.ticker.toLowerCase().includes(search.toLowerCase()) ||
        s.company.toLowerCase().includes(search.toLowerCase()) ||
        s.disease.toLowerCase().includes(search.toLowerCase()) ||
        s.drug_name.toLowerCase().includes(search.toLowerCase()) ||
        (s.bta_indication_detail ?? "").toLowerCase().includes(search.toLowerCase()) ||
        (s.mechanism ?? "").toLowerCase().includes(search.toLowerCase());
      const matchesDifficulty =
        difficultyFilter === "all" || s.difficulty === difficultyFilter;
      const matchesDisease =
        diseaseFilter === "all" || s.disease === diseaseFilter;
      const matchesType =
        typeFilter === "all" || s.bta_type === typeFilter;
      return matchesSearch && matchesDifficulty && matchesDisease && matchesType;
    });
  }, [scenarios, search, difficultyFilter, diseaseFilter, typeFilter]);

  const isBta = activeTab !== "original";

  // Stats
  const posCount = isBta
    ? (scenarios ?? []).filter((s) => (s.bta_percent_change ?? 0) > 0).length
    : 0;
  const negCount = isBta
    ? (scenarios ?? []).filter((s) => (s.bta_percent_change ?? 0) < 0).length
    : 0;

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-display text-4xl text-gray-900 mb-2">
          Clinical Trials
        </h1>
        <p className="text-sm text-gray-500">
          Biotech catalyst scenarios with trial data, price movements, and SOC
          classification. Data sourced from{" "}
          <a
            href="https://www.biotradingarena.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-500 hover:text-blue-700"
          >
            BioTradingArena
          </a>
          .
        </p>
      </div>

      {/* Dataset Tabs */}
      <div className="flex gap-1 mb-6 border-b border-gray-100">
        {DATASET_TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => {
              setActiveTab(tab.id);
              setSearch("");
              setDifficultyFilter("all");
              setDiseaseFilter("all");
              setTypeFilter("all");
            }}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
              activeTab === tab.id
                ? "border-gray-900 text-gray-900"
                : "border-transparent text-gray-400 hover:text-gray-600"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <div className="relative flex-1 max-w-xs">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ticker, disease, drug..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
          />
        </div>

        {/* Disease dropdown */}
        {diseases.length > 0 && (
          <select
            value={diseaseFilter}
            onChange={(e) => setDiseaseFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-gray-200 text-xs text-gray-600 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="all">All Diseases</option>
            {diseases.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        )}

        {/* Type dropdown (BTA only) */}
        {isBta && catalystTypes.length > 0 && (
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-gray-200 text-xs text-gray-600 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="all">All Types</option>
            {catalystTypes.map((t) => (
              <option key={t} value={t}>
                {TYPE_LABELS[t]?.label ?? t}
              </option>
            ))}
          </select>
        )}

        {/* Difficulty pills */}
        <div className="flex gap-1">
          {["all", "easy", "medium", "hard"].map((d) => (
            <button
              key={d}
              onClick={() => setDifficultyFilter(d)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                difficultyFilter === d
                  ? "bg-gray-900 text-white"
                  : "bg-gray-100 text-gray-500 hover:bg-gray-200"
              }`}
            >
              {d === "all" ? "All" : d.charAt(0).toUpperCase() + d.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Stats */}
      {scenarios && (
        <div className="flex flex-wrap gap-3 mb-6">
          <div className="bg-white rounded-xl border border-gray-100 px-4 py-3 text-center">
            <div className="text-2xl font-semibold text-gray-900">
              {filtered.length}
              {filtered.length !== scenarios.length && (
                <span className="text-sm text-gray-400 font-normal">
                  /{scenarios.length}
                </span>
              )}
            </div>
            <div className="text-xs text-gray-400">Catalysts</div>
          </div>
          <div className="bg-white rounded-xl border border-gray-100 px-4 py-3 text-center">
            <div className="text-2xl font-semibold text-gray-900">
              {new Set(scenarios.map((s) => s.disease)).size}
            </div>
            <div className="text-xs text-gray-400">Diseases</div>
          </div>
          {isBta ? (
            <>
              <div className="bg-white rounded-xl border border-gray-100 px-4 py-3 text-center">
                <div className="text-2xl font-semibold text-emerald-600">
                  {posCount}
                </div>
                <div className="text-xs text-gray-400">Positive</div>
              </div>
              <div className="bg-white rounded-xl border border-gray-100 px-4 py-3 text-center">
                <div className="text-2xl font-semibold text-red-600">
                  {negCount}
                </div>
                <div className="text-xs text-gray-400">Negative</div>
              </div>
            </>
          ) : (
            <>
              <div className="bg-white rounded-xl border border-gray-100 px-4 py-3 text-center">
                <div className="text-2xl font-semibold text-emerald-600">
                  {scenarios.filter((s) => s.difficulty === "easy").length}
                </div>
                <div className="text-xs text-gray-400">Easy</div>
              </div>
              <div className="bg-white rounded-xl border border-gray-100 px-4 py-3 text-center">
                <div className="text-2xl font-semibold text-amber-600">
                  {scenarios.filter((s) => s.difficulty === "medium").length}
                </div>
                <div className="text-xs text-gray-400">Medium</div>
              </div>
              <div className="bg-white rounded-xl border border-gray-100 px-4 py-3 text-center">
                <div className="text-2xl font-semibold text-red-600">
                  {scenarios.filter((s) => s.difficulty === "hard").length}
                </div>
                <div className="text-xs text-gray-400">Hard</div>
              </div>
            </>
          )}
          <div className="bg-white rounded-xl border border-gray-100 px-4 py-3 text-center">
            <div className="text-2xl font-semibold text-gray-900">
              {new Set(scenarios.map((s) => s.ticker)).size}
            </div>
            <div className="text-xs text-gray-400">Tickers</div>
          </div>
        </div>
      )}

      {/* Scenario list */}
      <div className="space-y-3">
        {filtered.map((scenario) => (
          <ScenarioCard key={scenario.id} scenario={scenario} patents={patentIndex?.[scenario.id]} onBrowseAgent={setSandboxScenario} />
        ))}
        {filtered.length === 0 && scenarios && (
          <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center">
            <div className="flex justify-center mb-3">
              <FlaskConical size={24} className="text-gray-300" />
            </div>
            <p className="text-sm text-gray-500">
              No catalysts match your filters.
            </p>
          </div>
        )}
        {!scenarios && (
          <div className="flex items-center justify-center h-64">
            <div className="text-gray-400 text-sm">Loading catalysts...</div>
          </div>
        )}
      </div>

      {/* Sandbox Browser Modal */}
      {sandboxScenario && (
        <SandboxBrowserModal
          scenarioId={sandboxScenario.id}
          ticker={sandboxScenario.ticker}
          company={sandboxScenario.company}
          urls={collectUrls(sandboxScenario, pubmedByNct)}
          onClose={() => setSandboxScenario(null)}
        />
      )}
    </div>
  );
}

function collectUrls(
  scenario: CatalystScenario,
  pubmedByNct?: Record<string, { pmids: string[] }>
): string[] {
  const urls: string[] = [];
  if (scenario.bta_nct_id) {
    urls.push(`https://clinicaltrials.gov/study/${scenario.bta_nct_id}`);
  }
  if (scenario.press_release_url) {
    urls.push(scenario.press_release_url);
  }
  if (scenario.bta_nct_id && pubmedByNct?.[scenario.bta_nct_id]) {
    const pmids = pubmedByNct[scenario.bta_nct_id].pmids.slice(0, 5);
    for (const pmid of pmids) {
      urls.push(`https://pubmed.ncbi.nlm.nih.gov/${pmid}/`);
    }
  }
  return urls;
}
