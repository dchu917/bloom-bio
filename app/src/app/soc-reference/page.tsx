"use client";

import { useState, useMemo } from "react";
import useSWR from "swr";
import {
  ExternalLink,
  ChevronDown,
  ChevronRight,
  Shield,
  ShieldCheck,
  ShieldAlert,
  ShieldQuestion,
  Search,
} from "lucide-react";

interface Source {
  type: string;
  id: string;
  url: string;
  detail: string;
  orr?: number;
  value?: number;
}

interface SocEntry {
  disease: string;
  line: string;
  soc_orr: number;
  soc_description: string;
  confidence: string;
  notes: string;
  sources: Source[];
  n_trials: number;
}

interface EndpointEntry {
  disease: string;
  line: string;
  endpoint_type: string;
  endpoint_label: string;
  unit: string;
  value: number | null;
  soc_description: string;
  confidence: string;
  notes: string;
  sources: Source[];
  n_sources: number;
}

const LINE_COLORS: Record<string, string> = {
  "1L": "bg-emerald-100 text-emerald-800",
  "2L": "bg-blue-100 text-blue-800",
  "2L+": "bg-violet-100 text-violet-800",
  "3L+": "bg-amber-100 text-amber-800",
  Prevention: "bg-teal-100 text-teal-800",
  any: "bg-gray-100 text-gray-600",
};

const CONFIDENCE_CONFIG: Record<string, { icon: typeof ShieldCheck; color: string; bg: string; label: string }> = {
  high: { icon: ShieldCheck, color: "text-emerald-600", bg: "bg-emerald-50", label: "High" },
  medium: { icon: Shield, color: "text-blue-600", bg: "bg-blue-50", label: "Medium" },
  low: { icon: ShieldAlert, color: "text-amber-600", bg: "bg-amber-50", label: "Low" },
  unvalidated: { icon: ShieldQuestion, color: "text-red-500", bg: "bg-red-50", label: "Unvalidated" },
};

const LINE_ORDER: Record<string, number> = { "1L": 0, "2L": 1, "2L+": 2, "3L+": 3, Prevention: 4, any: 5 };

const ONCOLOGY_TABS = [
  { key: "orr", label: "ORR" },
  { key: "median_pfs", label: "PFS" },
  { key: "median_os", label: "OS" },
  { key: "all", label: "All" },
] as const;

type OncologyTab = (typeof ONCOLOGY_TABS)[number]["key"];

const THERAPEUTIC_AREAS = [
  { key: "oncology", label: "Oncology" },
  { key: "immunology", label: "Immunology" },
  { key: "cardiology", label: "Cardiology / Metabolic" },
  { key: "neurology", label: "Neurology / Psychiatry" },
  { key: "infectious", label: "Infectious Disease" },
] as const;

type TherapeuticArea = (typeof THERAPEUTIC_AREAS)[number]["key"];

const AREA_DATA_FILES: Record<string, string> = {
  immunology: "/data/soc_immunology_endpoints.json",
  cardiology: "/data/soc_cardiology_endpoints.json",
  neurology: "/data/soc_neurology_endpoints.json",
  infectious: "/data/soc_infectious_endpoints.json",
};

const fetcher = (url: string) => fetch(url).then((r) => r.json());

function formatValue(value: number, unit: string): string {
  if (unit === "%") return `${value}%`;
  if (unit === "months") return `${value} mo`;
  if (unit === "points") return `${value} pts`;
  if (unit === "hours") return `${value} hrs`;
  if (unit === "hours/day") return `${value} hrs/day`;
  if (unit === "mmHg") return `${value} mmHg`;
  if (unit === "kg") return `${value} kg`;
  if (unit === "rate") return `${value}`;
  if (unit === "cells/uL") return `${value} cells/uL`;
  return `${value} ${unit}`;
}

function OrrBar({ value, max = 80 }: { value: number; max?: number }) {
  const width = Math.min((value / max) * 100, 100);
  const color = value >= 50 ? "bg-emerald-400" : value >= 30 ? "bg-blue-400" : value >= 15 ? "bg-amber-400" : "bg-red-400";
  return (
    <div className="flex items-center gap-2">
      <div className="w-24 h-3 bg-gray-100 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${width}%` }} />
      </div>
      <span className="text-sm font-semibold tabular-nums w-12 text-right">{value}%</span>
    </div>
  );
}

function EndpointBar({ value, unit, max }: { value: number; unit: string; max?: number }) {
  const absValue = Math.abs(value);
  const effectiveMax = max || (unit === "%" ? 100 : unit === "months" ? 36 : absValue * 1.5 || 10);
  const width = Math.min((absValue / effectiveMax) * 100, 100);
  const pct = width / 100;
  const color = pct >= 0.6 ? "bg-emerald-400" : pct >= 0.35 ? "bg-blue-400" : pct >= 0.15 ? "bg-amber-400" : "bg-red-400";
  return (
    <div className="flex items-center gap-2">
      <div className="w-24 h-3 bg-gray-100 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${width}%` }} />
      </div>
      <span className="text-sm font-semibold tabular-nums w-24 text-right">{formatValue(value, unit)}</span>
    </div>
  );
}

function SourceBadge({ source, showValue, unit }: { source: Source; showValue?: boolean; unit?: string }) {
  const typeColors: Record<string, string> = {
    "ClinicalTrials.gov": "bg-indigo-50 text-indigo-700 border-indigo-200",
    PubMed: "bg-green-50 text-green-700 border-green-200",
    Literature: "bg-yellow-50 text-yellow-700 border-yellow-200",
    Web: "bg-gray-50 text-gray-600 border-gray-200",
  };
  const cls = typeColors[source.type] || typeColors.Web;
  const displayValue = showValue ? source.value : source.orr;
  return (
    <div className={`text-xs rounded-md border px-2.5 py-1.5 ${cls}`}>
      <div className="flex items-center gap-1.5">
        <span className="font-medium">{source.type}</span>
        {source.url && (
          <a href={source.url} target="_blank" rel="noopener noreferrer" className="hover:underline inline-flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
            {source.id && <span className="font-mono text-[10px]">{source.id}</span>}
            <ExternalLink size={10} />
          </a>
        )}
        {displayValue !== undefined && displayValue !== null && (
          <span className="font-mono font-semibold ml-1">
            {showValue && unit ? `=${formatValue(displayValue, unit)}` : `ORR=${displayValue}%`}
          </span>
        )}
      </div>
      {source.detail && <p className="mt-0.5 text-[11px] opacity-75 leading-tight line-clamp-2">{source.detail}</p>}
    </div>
  );
}

function DiseaseGroup({ disease, entries, isExpanded, onToggle }: { disease: string; entries: SocEntry[]; isExpanded: boolean; onToggle: () => void }) {
  const maxOrr = Math.max(...entries.map((e) => e.soc_orr));
  const totalTrials = entries.reduce((sum, e) => sum + e.n_trials, 0);
  return (
    <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
      <button onClick={onToggle} className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-gray-50 transition-colors">
        <div className="flex items-center gap-3">
          {isExpanded ? <ChevronDown size={16} className="text-gray-400" /> : <ChevronRight size={16} className="text-gray-400" />}
          <h3 className="font-semibold text-gray-900">{disease}</h3>
          <span className="text-xs text-gray-400">{entries.length} line{entries.length > 1 ? "s" : ""} &middot; {totalTrials} trial{totalTrials !== 1 ? "s" : ""}</span>
        </div>
        <div className="flex items-center gap-3">
          {entries.map((e) => (
            <span key={e.line} className={`text-xs px-2 py-0.5 rounded-full font-medium ${LINE_COLORS[e.line] || LINE_COLORS.any}`}>{e.line}: {e.soc_orr}%</span>
          ))}
        </div>
      </button>
      {isExpanded && (
        <div className="border-t border-gray-100">
          {entries.map((entry) => {
            const conf = CONFIDENCE_CONFIG[entry.confidence] || CONFIDENCE_CONFIG.unvalidated;
            const ConfIcon = conf.icon;
            return (
              <div key={`${entry.disease}-${entry.line}`} className="px-5 py-4 border-b border-gray-50 last:border-b-0">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${LINE_COLORS[entry.line] || LINE_COLORS.any}`}>{entry.line}</span>
                      <span className="text-sm text-gray-600">{entry.soc_description}</span>
                      <span className={`inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded ${conf.bg} ${conf.color}`}>
                        <ConfIcon size={11} />{entry.sources.length} source{entry.sources.length !== 1 ? "s" : ""}
                      </span>
                      {entry.n_trials > 0 && <span className="text-xs text-gray-400">{entry.n_trials} trial{entry.n_trials !== 1 ? "s" : ""} benchmarked</span>}
                    </div>
                    <OrrBar value={entry.soc_orr} max={maxOrr * 1.3 || 80} />
                    {entry.notes && <p className="text-xs text-gray-500 mt-2 leading-relaxed">{entry.notes}</p>}
                  </div>
                </div>
                {entry.sources.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {entry.sources.map((src, i) => <SourceBadge key={i} source={src} />)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function EndpointDiseaseGroup({ disease, entries, isExpanded, onToggle }: { disease: string; entries: EndpointEntry[]; isExpanded: boolean; onToggle: () => void }) {
  const lineEntries = entries.reduce((acc, e) => { if (!acc[e.line]) acc[e.line] = []; acc[e.line].push(e); return acc; }, {} as Record<string, EndpointEntry[]>);
  const maxByUnit = entries.reduce((acc, e) => {
    if (e.value !== null) {
      const abs = Math.abs(e.value);
      acc[e.unit] = Math.max(acc[e.unit] || 0, abs);
    }
    return acc;
  }, {} as Record<string, number>);

  return (
    <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
      <button onClick={onToggle} className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-gray-50 transition-colors">
        <div className="flex items-center gap-3">
          {isExpanded ? <ChevronDown size={16} className="text-gray-400" /> : <ChevronRight size={16} className="text-gray-400" />}
          <h3 className="font-semibold text-gray-900">{disease}</h3>
          <span className="text-xs text-gray-400">{entries.length} endpoint{entries.length > 1 ? "s" : ""}</span>
        </div>
        <div className="flex items-center gap-3 flex-wrap justify-end">
          {Object.entries(lineEntries).sort(([a], [b]) => (LINE_ORDER[a] ?? 5) - (LINE_ORDER[b] ?? 5)).map(([line, eps]) => {
            const shown = eps.slice(0, 2);
            const rest = eps.length - shown.length;
            return (
              <span key={line} className={`text-xs px-2 py-0.5 rounded-full font-medium ${LINE_COLORS[line] || LINE_COLORS.any}`}>
                {line}: {shown.map((e) => {
                  const label = e.endpoint_label.replace("Median ", "");
                  const short = label.length > 20 ? label.slice(0, 18) + "…" : label;
                  return e.value !== null ? `${short} ${formatValue(e.value, e.unit)}` : short;
                }).join(", ")}
                {rest > 0 ? ` +${rest}` : ""}
              </span>
            );
          })}
        </div>
      </button>
      {isExpanded && (
        <div className="border-t border-gray-100">
          {entries.map((entry, idx) => {
            const conf = CONFIDENCE_CONFIG[entry.confidence] || CONFIDENCE_CONFIG.unvalidated;
            const ConfIcon = conf.icon;
            const maxVal = (maxByUnit[entry.unit] || 10) * 1.3;
            return (
              <div key={`${entry.disease}-${entry.line}-${entry.endpoint_type}-${idx}`} className="px-5 py-4 border-b border-gray-50 last:border-b-0">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${LINE_COLORS[entry.line] || LINE_COLORS.any}`}>{entry.line}</span>
                      <span className="text-xs px-2 py-0.5 rounded-full font-semibold bg-purple-100 text-purple-800">{entry.endpoint_label}</span>
                      <span className="text-sm text-gray-600">{entry.soc_description}</span>
                      <span className={`inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded ${conf.bg} ${conf.color}`}>
                        <ConfIcon size={11} />{entry.n_sources} source{entry.n_sources !== 1 ? "s" : ""}
                      </span>
                    </div>
                    {entry.value !== null && <EndpointBar value={entry.value} unit={entry.unit} max={maxVal} />}
                    {entry.notes && <p className="text-xs text-gray-500 mt-2 leading-relaxed">{entry.notes}</p>}
                  </div>
                </div>
                {entry.sources.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {entry.sources.map((src, i) => <SourceBadge key={i} source={src} showValue={true} unit={entry.unit} />)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function SocReferencePage() {
  const [activeArea, setActiveArea] = useState<TherapeuticArea>("oncology");
  const [search, setSearch] = useState("");
  const [expandedDiseases, setExpandedDiseases] = useState<Set<string>>(new Set());
  const [lineFilter, setLineFilter] = useState<string>("all");
  const [confFilter, setConfFilter] = useState<string>("all");
  const [activeTab, setActiveTab] = useState<OncologyTab>("orr");
  const [endpointFilter, setEndpointFilter] = useState<string>("all");

  const isOncology = activeArea === "oncology";

  const { data: orrData, error: orrError, isLoading: orrLoading } = useSWR<SocEntry[]>(isOncology ? "/data/soc_orr_reference.json" : null, fetcher);
  const { data: epData, error: epError, isLoading: epLoading } = useSWR<EndpointEntry[]>(isOncology ? "/data/soc_endpoints_reference.json" : null, fetcher);
  const { data: areaData, error: areaError, isLoading: areaLoading } = useSWR<EndpointEntry[]>(!isOncology ? AREA_DATA_FILES[activeArea] : null, fetcher);

  const isOrrTab = isOncology && activeTab === "orr";
  const isLoading = isOncology ? (isOrrTab ? orrLoading : epLoading) : areaLoading;
  const error = isOncology ? (isOrrTab ? orrError : epError) : areaError;

  const areaEndpointTypes = useMemo(() => {
    if (!areaData) return [];
    const seen = new Set<string>();
    const types: { key: string; label: string }[] = [];
    for (const e of areaData) {
      if (!seen.has(e.endpoint_type)) {
        seen.add(e.endpoint_type);
        types.push({ key: e.endpoint_type, label: e.endpoint_label.length > 30 ? e.endpoint_label.slice(0, 28) + "…" : e.endpoint_label });
      }
    }
    return types;
  }, [areaData]);

  const availableLines = useMemo(() => {
    if (!areaData) return [];
    return [...new Set(areaData.map((e) => e.line))].sort((a, b) => (LINE_ORDER[a] ?? 99) - (LINE_ORDER[b] ?? 99));
  }, [areaData]);

  const orrGrouped = useMemo(() => {
    if (!orrData) return {};
    const groups: Record<string, SocEntry[]> = {};
    for (const entry of orrData) {
      if (search && !entry.disease.toLowerCase().includes(search.toLowerCase()) && !entry.soc_description.toLowerCase().includes(search.toLowerCase())) continue;
      if (lineFilter !== "all" && entry.line !== lineFilter) continue;
      if (confFilter !== "all" && entry.confidence !== confFilter) continue;
      if (!groups[entry.disease]) groups[entry.disease] = [];
      groups[entry.disease].push(entry);
    }
    for (const disease of Object.keys(groups)) {
      groups[disease].sort((a, b) => (LINE_ORDER[a.line] ?? 5) - (LINE_ORDER[b.line] ?? 5));
    }
    return groups;
  }, [orrData, search, lineFilter, confFilter]);

  const epGrouped = useMemo(() => {
    if (!epData) return {};
    const groups: Record<string, EndpointEntry[]> = {};
    for (const entry of epData) {
      if (activeTab !== "all" && activeTab !== "orr" && entry.endpoint_type !== activeTab) continue;
      if (search && !entry.disease.toLowerCase().includes(search.toLowerCase()) && !entry.soc_description.toLowerCase().includes(search.toLowerCase())) continue;
      if (lineFilter !== "all" && entry.line !== lineFilter) continue;
      if (confFilter !== "all" && entry.confidence !== confFilter) continue;
      if (!groups[entry.disease]) groups[entry.disease] = [];
      groups[entry.disease].push(entry);
    }
    for (const disease of Object.keys(groups)) {
      groups[disease].sort((a, b) => {
        const lineDiff = (LINE_ORDER[a.line] ?? 5) - (LINE_ORDER[b.line] ?? 5);
        if (lineDiff !== 0) return lineDiff;
        return a.endpoint_type.localeCompare(b.endpoint_type);
      });
    }
    return groups;
  }, [epData, search, lineFilter, confFilter, activeTab]);

  const areaGrouped = useMemo(() => {
    if (!areaData) return {};
    const groups: Record<string, EndpointEntry[]> = {};
    for (const entry of areaData) {
      if (endpointFilter !== "all" && entry.endpoint_type !== endpointFilter) continue;
      if (search && !entry.disease.toLowerCase().includes(search.toLowerCase()) && !entry.soc_description.toLowerCase().includes(search.toLowerCase())) continue;
      if (lineFilter !== "all" && entry.line !== lineFilter) continue;
      if (confFilter !== "all" && entry.confidence !== confFilter) continue;
      if (!groups[entry.disease]) groups[entry.disease] = [];
      groups[entry.disease].push(entry);
    }
    for (const disease of Object.keys(groups)) {
      groups[disease].sort((a, b) => {
        const lineDiff = (LINE_ORDER[a.line] ?? 5) - (LINE_ORDER[b.line] ?? 5);
        if (lineDiff !== 0) return lineDiff;
        return a.endpoint_type.localeCompare(b.endpoint_type);
      });
    }
    return groups;
  }, [areaData, search, lineFilter, confFilter, endpointFilter]);

  const grouped = isOncology ? (isOrrTab ? orrGrouped : epGrouped) : areaGrouped;

  const stats = useMemo(() => {
    const empty = { total: 0, diseases: 0, high: 0, medium: 0, low: 0, sources: 0 };
    if (isOncology) {
      if (isOrrTab) {
        if (!orrData) return empty;
        return { total: orrData.length, diseases: new Set(orrData.map((e) => e.disease)).size, high: orrData.filter((e) => e.confidence === "high").length, medium: orrData.filter((e) => e.confidence === "medium").length, low: orrData.filter((e) => e.confidence === "low").length, sources: orrData.reduce((s, e) => s + e.n_trials, 0) };
      }
      if (!epData) return empty;
      const filtered = activeTab === "all" ? epData : epData.filter((e) => e.endpoint_type === activeTab);
      return { total: filtered.length, diseases: new Set(filtered.map((e) => e.disease)).size, high: filtered.filter((e) => e.confidence === "high").length, medium: filtered.filter((e) => e.confidence === "medium").length, low: filtered.filter((e) => e.confidence === "low").length, sources: filtered.reduce((s, e) => s + e.n_sources, 0) };
    }
    if (!areaData) return empty;
    const filtered = endpointFilter === "all" ? areaData : areaData.filter((e) => e.endpoint_type === endpointFilter);
    return { total: filtered.length, diseases: new Set(filtered.map((e) => e.disease)).size, high: filtered.filter((e) => e.confidence === "high").length, medium: filtered.filter((e) => e.confidence === "medium").length, low: filtered.filter((e) => e.confidence === "low").length, sources: filtered.reduce((s, e) => s + e.n_sources, 0) };
  }, [orrData, epData, areaData, isOncology, isOrrTab, activeTab, endpointFilter]);

  const toggleDisease = (disease: string) => {
    setExpandedDiseases((prev) => { const next = new Set(prev); if (next.has(disease)) next.delete(disease); else next.add(disease); return next; });
  };
  const expandAll = () => setExpandedDiseases(new Set(Object.keys(grouped)));
  const collapseAll = () => setExpandedDiseases(new Set());

  const handleAreaChange = (area: TherapeuticArea) => {
    setActiveArea(area);
    setExpandedDiseases(new Set());
    setSearch("");
    setLineFilter("all");
    setConfFilter("all");
    setEndpointFilter("all");
    setActiveTab("orr");
  };

  if (error) return <div className="text-red-600 p-8">Failed to load SOC reference data.</div>;

  const areaLabel = THERAPEUTIC_AREAS.find((a) => a.key === activeArea)?.label || "Oncology";

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Standard of Care Reference</h1>
        <p className="text-sm text-gray-500 mt-1">
          Baseline {areaLabel.toLowerCase()} endpoints for standard-of-care treatments across {isOncology ? "cancer types" : "disease areas"} and lines of therapy. Validated against ClinicalTrials.gov and PubMed.
        </p>
      </div>

      <div className="flex gap-1 mb-4 bg-gray-100 rounded-lg p-1 w-fit">
        {THERAPEUTIC_AREAS.map((area) => (
          <button key={area.key} onClick={() => handleAreaChange(area.key)} className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${activeArea === area.key ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"}`}>
            {area.label}
          </button>
        ))}
      </div>

      {isOncology && (
        <div className="flex gap-1 mb-4 bg-gray-100 rounded-lg p-1 w-fit">
          {ONCOLOGY_TABS.map((tab) => (
            <button key={tab.key} onClick={() => { setActiveTab(tab.key); setExpandedDiseases(new Set()); }} className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${activeTab === tab.key ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"}`}>
              {tab.label}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-4 gap-3 mb-6">
        <div className="bg-white rounded-2xl border border-gray-100 px-4 py-3">
          <p className="text-2xl font-bold text-gray-900">{stats.diseases}</p>
          <p className="text-xs text-gray-500">{isOncology ? "Cancer Types" : "Disease Areas"}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 px-4 py-3">
          <p className="text-2xl font-bold text-gray-900">{stats.total}</p>
          <p className="text-xs text-gray-500">{isOrrTab ? "Disease / Line Combos" : "Endpoint Entries"}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 px-4 py-3">
          <div className="flex items-center gap-2">
            <p className="text-2xl font-bold text-emerald-600">{stats.high}</p>
            <p className="text-lg text-gray-400">/</p>
            <p className="text-2xl font-bold text-blue-600">{stats.medium}</p>
            <p className="text-lg text-gray-400">/</p>
            <p className="text-2xl font-bold text-amber-600">{stats.low}</p>
          </div>
          <p className="text-xs text-gray-500">Well-sourced / Moderate / Limited</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 px-4 py-3">
          <p className="text-2xl font-bold text-gray-900">{stats.sources}</p>
          <p className="text-xs text-gray-500">{isOrrTab ? "Trials Benchmarked" : "Total Sources"}</p>
        </div>
      </div>

      <div className="flex items-center gap-3 mb-4">
        <div className="relative flex-1 max-w-xs">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input type="text" placeholder="Search disease or treatment..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-9 pr-3 py-2 text-sm border border-gray-100 rounded-2xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-200" />
        </div>
        {!isOncology && areaEndpointTypes.length > 0 && (
          <select value={endpointFilter} onChange={(e) => setEndpointFilter(e.target.value)} className="text-sm border border-gray-100 rounded-2xl px-3 py-2 bg-white">
            <option value="all">All Endpoints</option>
            {areaEndpointTypes.map((t) => (
              <option key={t.key} value={t.key}>{t.label}</option>
            ))}
          </select>
        )}
        <select value={lineFilter} onChange={(e) => setLineFilter(e.target.value)} className="text-sm border border-gray-100 rounded-2xl px-3 py-2 bg-white">
          <option value="all">All Lines</option>
          {isOncology ? (
            <>
              <option value="1L">1L (First-line)</option>
              <option value="2L">2L (Second-line)</option>
              <option value="3L+">3L+ (Third-line+)</option>
              <option value="any">Any line</option>
            </>
          ) : (
            availableLines.map((line) => (
              <option key={line} value={line}>{line}</option>
            ))
          )}
        </select>
        <select value={confFilter} onChange={(e) => setConfFilter(e.target.value)} className="text-sm border border-gray-100 rounded-2xl px-3 py-2 bg-white">
          <option value="all">All Confidence</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
          <option value="unvalidated">Unvalidated</option>
        </select>
        <div className="flex gap-1 ml-auto">
          <button onClick={expandAll} className="text-xs text-blue-600 hover:text-blue-800 px-2 py-1">Expand all</button>
          <button onClick={collapseAll} className="text-xs text-gray-500 hover:text-gray-700 px-2 py-1">Collapse all</button>
        </div>
      </div>

      {isLoading && <div className="text-center py-12 text-gray-400">Loading...</div>}

      <div className="space-y-2">
        {isOrrTab
          ? Object.entries(orrGrouped).sort(([a], [b]) => a.localeCompare(b)).map(([disease, entries]) => (
              <DiseaseGroup key={disease} disease={disease} entries={entries as SocEntry[]} isExpanded={expandedDiseases.has(disease)} onToggle={() => toggleDisease(disease)} />
            ))
          : Object.entries(isOncology ? epGrouped : areaGrouped).sort(([a], [b]) => a.localeCompare(b)).map(([disease, entries]) => (
              <EndpointDiseaseGroup key={disease} disease={disease} entries={entries as EndpointEntry[]} isExpanded={expandedDiseases.has(disease)} onToggle={() => toggleDisease(disease)} />
            ))}
      </div>

      {!isLoading && Object.keys(grouped).length === 0 && <div className="text-center py-12 text-gray-400">No matching entries found.</div>}

      <div className="mt-8 bg-gray-50 rounded-2xl border border-gray-100 p-5">
        <h3 className="text-sm font-semibold text-gray-700 mb-2">Methodology</h3>
        <p className="text-xs text-gray-500 leading-relaxed">
          SOC values represent expected outcomes for standard-of-care treatment in each disease and line of therapy setting.{" "}
          {isOncology ? (
            isOrrTab ? <>ORR = objective response rate (CR + PR by RECIST v1.1).</> : <>OS = overall survival, PFS = progression-free survival, DoR = duration of response, DCR = disease control rate.</>
          ) : (
            <>Endpoint values represent clinically validated benchmarks from pivotal Phase 3 trials and meta-analyses in {areaLabel.toLowerCase()}.</>
          )}{" "}
          Values were validated against: (1) control arm data from completed Phase 3 trials on ClinicalTrials.gov, (2) pooled estimates from PubMed meta-analyses, and (3) published literature and treatment guidelines.
          Confidence levels reflect source concordance: <strong>High</strong> = multiple concordant sources, <strong>Medium</strong> = single source or moderate disagreement, <strong>Low</strong> = limited data or large disagreement.
        </p>
      </div>
    </div>
  );
}
