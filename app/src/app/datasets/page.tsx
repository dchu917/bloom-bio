"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { CatalystScenario, CustomDataset } from "@/lib/agent/types";
import {
  Plus,
  Pencil,
  Trash2,
  Save,
  X,
  Database,
  Copy,
  Search,
  Check,
  ChevronDown,
} from "lucide-react";

// ── Custom Dropdown ─────────────────────────────────────────────────

function Dropdown({
  value,
  options,
  onChange,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm hover:border-gray-300 transition-colors"
      >
        <span className="text-gray-700">{selected?.label ?? value}</span>
        <ChevronDown size={12} className={`text-gray-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute top-full left-0 mt-1 min-w-full w-max bg-white rounded-xl border border-gray-200 shadow-lg z-50 overflow-hidden">
          {options.map((opt) => (
            <button
              key={opt.value}
              onClick={() => { onChange(opt.value); setOpen(false); }}
              className={`w-full text-left px-3 py-2 text-sm transition-colors ${
                value === opt.value
                  ? "bg-emerald-50 text-emerald-700 font-medium"
                  : "text-gray-700 hover:bg-gray-50"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const STORAGE_KEY = "bloom-bio-datasets";

function loadDatasets(): CustomDataset[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveDatasets(datasets: CustomDataset[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(datasets));
}

function generateId() {
  return `ds-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// ── Scenario Picker (step 2 of create/edit) ──────────────────────────

function ScenarioPicker({
  allScenarios,
  selected,
  onToggle,
}: {
  allScenarios: CatalystScenario[];
  selected: Set<string>;
  onToggle: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [phaseFilter, setPhaseFilter] = useState<string>("all");
  const [difficultyFilter, setDifficultyFilter] = useState<string>("all");
  const [mcapFilter, setMcapFilter] = useState<string>("all");

  const phases = useMemo(
    () => Array.from(new Set(allScenarios.map((s) => s.phase))).sort(),
    [allScenarios]
  );

  const filtered = useMemo(() => {
    return allScenarios.filter((s) => {
      if (
        search &&
        !s.ticker.toLowerCase().includes(search.toLowerCase()) &&
        !s.company.toLowerCase().includes(search.toLowerCase()) &&
        !s.disease.toLowerCase().includes(search.toLowerCase()) &&
        !s.drug_name.toLowerCase().includes(search.toLowerCase())
      )
        return false;
      if (phaseFilter !== "all" && s.phase !== phaseFilter) return false;
      if (difficultyFilter !== "all" && s.difficulty !== difficultyFilter) return false;
      if (mcapFilter !== "all") {
        const mcap = s.market_cap_mm;
        if (mcapFilter === "micro" && mcap >= 300) return false;
        if (mcapFilter === "small" && (mcap < 300 || mcap >= 2000)) return false;
        if (mcapFilter === "mid" && (mcap < 2000 || mcap >= 10000)) return false;
        if (mcapFilter === "large" && mcap < 10000) return false;
      }
      return true;
    });
  }, [allScenarios, search, phaseFilter, difficultyFilter, mcapFilter]);

  return (
    <div>
      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ticker, company, disease, drug..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
          />
        </div>
        <Dropdown
          value={phaseFilter}
          onChange={setPhaseFilter}
          options={[
            { value: "all", label: "All Phases" },
            ...phases.map((p) => ({ value: p, label: p })),
          ]}
        />
        <Dropdown
          value={difficultyFilter}
          onChange={setDifficultyFilter}
          options={[
            { value: "all", label: "All Difficulties" },
            { value: "easy", label: "Easy" },
            { value: "medium", label: "Medium" },
            { value: "hard", label: "Hard" },
          ]}
        />
        <Dropdown
          value={mcapFilter}
          onChange={setMcapFilter}
          options={[
            { value: "all", label: "All Market Caps" },
            { value: "micro", label: "Micro (<$300M)" },
            { value: "small", label: "Small ($300M–$2B)" },
            { value: "mid", label: "Mid ($2B–$10B)" },
            { value: "large", label: "Large (>$10B)" },
          ]}
        />
      </div>

      {/* Selection summary */}
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs text-gray-500">
          {filtered.length} scenarios shown &middot;{" "}
          <span className="font-medium text-emerald-600">{selected.size} selected</span>
        </span>
        <div className="flex items-center gap-2">
          <button
            onClick={() => filtered.forEach((s) => { if (!selected.has(s.id)) onToggle(s.id); })}
            className="text-xs text-emerald-600 hover:text-emerald-700 font-medium"
          >
            Select visible
          </button>
          <span className="text-gray-300">|</span>
          <button
            onClick={() => filtered.forEach((s) => { if (selected.has(s.id)) onToggle(s.id); })}
            className="text-xs text-gray-500 hover:text-gray-700 font-medium"
          >
            Deselect visible
          </button>
        </div>
      </div>

      {/* Scenario table */}
      <div className="border border-gray-200 rounded-xl overflow-hidden max-h-[400px] overflow-y-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-gray-50 z-10">
            <tr className="text-left text-xs text-gray-500 font-medium">
              <th className="px-3 py-2 w-10"></th>
              <th className="px-3 py-2">Ticker</th>
              <th className="px-3 py-2">Company</th>
              <th className="px-3 py-2">Disease</th>
              <th className="px-3 py-2">Phase</th>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">MCap</th>
              <th className="px-3 py-2">Difficulty</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((s) => {
              const isSelected = selected.has(s.id);
              return (
                <tr
                  key={s.id}
                  onClick={() => onToggle(s.id)}
                  className={`cursor-pointer border-t border-gray-50 transition-colors ${
                    isSelected ? "bg-emerald-50" : "hover:bg-gray-50"
                  }`}
                >
                  <td className="px-3 py-2">
                    <div
                      className={`w-4 h-4 rounded border flex items-center justify-center ${
                        isSelected
                          ? "bg-emerald-600 border-emerald-600"
                          : "border-gray-300"
                      }`}
                    >
                      {isSelected && <Check size={10} className="text-white" />}
                    </div>
                  </td>
                  <td className="px-3 py-2 font-mono font-medium text-gray-900">{s.ticker}</td>
                  <td className="px-3 py-2 text-gray-700 truncate max-w-[180px]">{s.company}</td>
                  <td className="px-3 py-2 text-gray-600">{s.disease}</td>
                  <td className="px-3 py-2 text-gray-600">{s.phase}</td>
                  <td className="px-3 py-2 text-gray-500 font-mono text-xs">{s.catalyst_date}</td>
                  <td className="px-3 py-2 text-gray-500 text-xs">
                    {s.market_cap_mm >= 1000
                      ? `$${(s.market_cap_mm / 1000).toFixed(1)}B`
                      : `$${s.market_cap_mm.toFixed(0)}M`}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-medium ${
                        s.difficulty === "easy"
                          ? "bg-green-100 text-green-700"
                          : s.difficulty === "medium"
                          ? "bg-yellow-100 text-yellow-700"
                          : "bg-red-100 text-red-700"
                      }`}
                    >
                      {s.difficulty}
                    </span>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-gray-400 text-xs">
                  No scenarios match your filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Dataset Form (create/edit) ──────────────────────────────────────

function DatasetForm({
  initial,
  allScenarios,
  onSave,
  onCancel,
}: {
  initial?: CustomDataset;
  allScenarios: CatalystScenario[];
  onSave: (data: { name: string; description: string; scenario_ids: string[] }) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name || "");
  const [description, setDescription] = useState(initial?.description || "");
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(initial?.scenario_ids || [])
  );

  const handleToggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-6 space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Dataset Name
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g., Oncology Phase 3 Hard"
          className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Description
        </label>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Brief description of this trial group"
          className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
        />
      </div>

      {/* Scenario picker */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Select Scenarios
        </label>
        <ScenarioPicker
          allScenarios={allScenarios}
          selected={selected}
          onToggle={handleToggle}
        />
      </div>

      <div className="flex items-center gap-2 pt-2">
        <button
          onClick={() => {
            if (!name.trim() || selected.size === 0) return;
            onSave({
              name: name.trim(),
              description: description.trim(),
              scenario_ids: Array.from(selected),
            });
          }}
          disabled={!name.trim() || selected.size === 0}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <Save size={14} />
          {initial ? "Update Dataset" : "Save Dataset"}
        </button>
        <button
          onClick={onCancel}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-gray-100 text-gray-600 text-sm font-medium hover:bg-gray-200 transition-colors"
        >
          <X size={14} />
          Cancel
        </button>
        {selected.size > 0 && (
          <span className="text-xs text-gray-500 ml-2">
            {selected.size} scenario{selected.size !== 1 ? "s" : ""} selected
          </span>
        )}
      </div>
    </div>
  );
}

// ── Dataset Card ────────────────────────────────────────────────────

function DatasetCard({
  dataset,
  onEdit,
  onDelete,
  onDuplicate,
}: {
  dataset: CustomDataset;
  onEdit: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
}) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-5 hover:border-gray-200 transition-colors">
      <div className="flex items-start justify-between mb-2">
        <div>
          <h3 className="text-sm font-semibold text-gray-900">{dataset.name}</h3>
          {dataset.description && (
            <p className="text-xs text-gray-500 mt-0.5">{dataset.description}</p>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={onDuplicate}
            className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
            title="Duplicate"
          >
            <Copy size={14} />
          </button>
          <button
            onClick={onEdit}
            className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
            title="Edit"
          >
            <Pencil size={14} />
          </button>
          <button
            onClick={onDelete}
            className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-600 transition-colors"
            title="Delete"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-medium">
          <Database size={12} />
          {dataset.scenario_ids.length} trial{dataset.scenario_ids.length !== 1 ? "s" : ""}
        </span>
      </div>
      <div className="mt-2 text-xs text-gray-400">
        Updated{" "}
        {new Date(dataset.updated_at).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        })}
      </div>
    </div>
  );
}

// ── Main Page ───────────────────────────────────────────────────────

export default function DatasetsPage() {
  const [datasets, setDatasets] = useState<CustomDataset[]>([]);
  const [allScenarios, setAllScenarios] = useState<CatalystScenario[] | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [loaded, setLoaded] = useState(false);

  // Load datasets from localStorage and scenarios from JSON
  useEffect(() => {
    setDatasets(loadDatasets());
    setLoaded(true);
    fetch("/data/bta_scenarios.json")
      .then((r) => r.json())
      .then(setAllScenarios)
      .catch(() => setAllScenarios([]));
  }, []);

  const persist = useCallback((updated: CustomDataset[]) => {
    setDatasets(updated);
    saveDatasets(updated);
  }, []);

  const handleCreate = (data: { name: string; description: string; scenario_ids: string[] }) => {
    const now = Date.now();
    const newDataset: CustomDataset = {
      id: generateId(),
      ...data,
      created_at: now,
      updated_at: now,
    };
    persist([newDataset, ...datasets]);
    setIsCreating(false);
  };

  const handleUpdate = (id: string, data: { name: string; description: string; scenario_ids: string[] }) => {
    persist(
      datasets.map((d) =>
        d.id === id ? { ...d, ...data, updated_at: Date.now() } : d
      )
    );
    setEditingId(null);
  };

  const handleDelete = (id: string) => {
    persist(datasets.filter((d) => d.id !== id));
  };

  const handleDuplicate = (dataset: CustomDataset) => {
    const now = Date.now();
    const dup: CustomDataset = {
      id: generateId(),
      name: `${dataset.name} (copy)`,
      description: dataset.description,
      scenario_ids: [...dataset.scenario_ids],
      created_at: now,
      updated_at: now,
    };
    persist([dup, ...datasets]);
  };

  if (!loaded || !allScenarios) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-gray-400 text-sm">Loading...</div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-display text-4xl text-gray-900 mb-2">Datasets</h1>
        <p className="text-sm text-gray-500">
          Create custom trial groups by hand-picking scenarios. Use them in the Trading Arena to run any number of trials.
        </p>
      </div>

      {/* Action bar */}
      <div className="flex items-center gap-3 mb-6">
        <button
          onClick={() => {
            setIsCreating(true);
            setEditingId(null);
          }}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors"
        >
          <Plus size={14} />
          New Dataset
        </button>
      </div>

      {/* Create form */}
      {isCreating && (
        <div className="mb-6">
          <DatasetForm
            allScenarios={allScenarios}
            onSave={handleCreate}
            onCancel={() => setIsCreating(false)}
          />
        </div>
      )}

      {/* Dataset list */}
      {datasets.length > 0 ? (
        <div className="space-y-4">
          {datasets.map((dataset) =>
            editingId === dataset.id ? (
              <DatasetForm
                key={dataset.id}
                initial={dataset}
                allScenarios={allScenarios}
                onSave={(data) => handleUpdate(dataset.id, data)}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <DatasetCard
                key={dataset.id}
                dataset={dataset}
                onEdit={() => {
                  setEditingId(dataset.id);
                  setIsCreating(false);
                }}
                onDelete={() => handleDelete(dataset.id)}
                onDuplicate={() => handleDuplicate(dataset)}
              />
            )
          )}
        </div>
      ) : (
        !isCreating && (
          <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center">
            <Database size={32} className="mx-auto text-gray-300 mb-3" />
            <h3 className="text-sm font-semibold text-gray-900 mb-1">
              No custom datasets yet
            </h3>
            <p className="text-xs text-gray-500 mb-4">
              Create a dataset to hand-pick which trials to run in the Trading Arena.
            </p>
          </div>
        )
      )}
    </div>
  );
}
