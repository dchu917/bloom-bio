"use client";

import { useState } from "react";
import useSWR from "swr";
import { Search, ChevronDown, ChevronRight } from "lucide-react";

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
  market_cap_mm: number;
  catalyst_date: string;
  press_release_summary: string;
  difficulty: "easy" | "medium" | "hard";
}

const fetcher = (url: string) => fetch(url).then((r) => r.json());

const DIFFICULTY_COLORS: Record<string, string> = {
  easy: "bg-emerald-50 text-emerald-700",
  medium: "bg-amber-50 text-amber-700",
  hard: "bg-red-50 text-red-700",
};

const PHASE_COLORS: Record<string, string> = {
  "Phase 2": "bg-blue-50 text-blue-700",
  "Phase 3": "bg-purple-50 text-purple-700",
};

function ScenarioCard({
  scenario,
}: {
  scenario: CatalystScenario;
}) {
  const [expanded, setExpanded] = useState(false);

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
            <span className="text-sm text-gray-500">{scenario.company}</span>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${DIFFICULTY_COLORS[scenario.difficulty]}`}
            >
              {scenario.difficulty}
            </span>
            <span
              className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${PHASE_COLORS[scenario.phase] ?? "bg-gray-50 text-gray-600"}`}
            >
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
          <span>
            <span className="text-gray-400">Mechanism:</span>{" "}
            {scenario.mechanism}
          </span>
        </div>

        <div className="mt-3 flex gap-4">
          <div className="bg-gray-50 rounded-lg px-3 py-2 text-center min-w-[80px]">
            <div className="text-xs text-gray-400">ORR</div>
            <div className="text-sm font-semibold text-gray-900">
              {scenario.reported_orr}%
            </div>
          </div>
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
            <div className="text-xs text-gray-400">Price</div>
            <div className="text-sm font-semibold text-gray-900">
              ${scenario.pre_price.toFixed(2)}
            </div>
          </div>
          <div className="bg-gray-50 rounded-lg px-3 py-2 text-center min-w-[80px]">
            <div className="text-xs text-gray-400">MCap</div>
            <div className="text-sm font-semibold text-gray-900">
              ${scenario.market_cap_mm >= 1000 ? `${(scenario.market_cap_mm / 1000).toFixed(1)}B` : `${scenario.market_cap_mm}M`}
            </div>
          </div>
        </div>
      </button>

      {expanded && (
        <div className="px-5 pb-5 border-t border-gray-50">
          <div className="mt-4">
            <h4 className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-2">
              Press Release
            </h4>
            <p className="text-sm text-gray-600 leading-relaxed">
              {scenario.press_release_summary}
            </p>
          </div>
          <div className="mt-3 flex gap-4 text-xs text-gray-400">
            <span>Trial: {scenario.trial_name}</span>
            <span>Catalyst: {scenario.catalyst_date}</span>
            <span>ID: {scenario.id}</span>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ClinicalTrialsPage() {
  const { data: scenarios } = useSWR<CatalystScenario[]>(
    "/data/catalyst_scenarios.json",
    fetcher
  );
  const [search, setSearch] = useState("");
  const [difficultyFilter, setDifficultyFilter] = useState<string>("all");

  const filtered = (scenarios ?? []).filter((s) => {
    const matchesSearch =
      !search ||
      s.ticker.toLowerCase().includes(search.toLowerCase()) ||
      s.company.toLowerCase().includes(search.toLowerCase()) ||
      s.disease.toLowerCase().includes(search.toLowerCase()) ||
      s.drug_name.toLowerCase().includes(search.toLowerCase()) ||
      s.mechanism.toLowerCase().includes(search.toLowerCase());
    const matchesDifficulty =
      difficultyFilter === "all" || s.difficulty === difficultyFilter;
    return matchesSearch && matchesDifficulty;
  });

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-display text-4xl text-gray-900 mb-2">
          Clinical Trials
        </h1>
        <p className="text-sm text-gray-500">
          Catalyst scenarios with trial data, press releases, and stock information. These are the scenarios the agent evaluates in the Trading Arena.
        </p>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 mb-6">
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
        <div className="flex gap-4 mb-6">
          <div className="bg-white rounded-xl border border-gray-100 px-4 py-3 text-center">
            <div className="text-2xl font-semibold text-gray-900">{scenarios.length}</div>
            <div className="text-xs text-gray-400">Stocks</div>
          </div>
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
        </div>
      )}

      {/* Scenario list */}
      <div className="space-y-3">
        {filtered.map((scenario) => (
          <ScenarioCard key={scenario.id} scenario={scenario} />
        ))}
        {filtered.length === 0 && scenarios && (
          <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center">
            <p className="text-sm text-gray-500">No scenarios match your filters.</p>
          </div>
        )}
      </div>
    </div>
  );
}
