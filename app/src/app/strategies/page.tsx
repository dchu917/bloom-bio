"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Strategy } from "@/lib/agent/types";
import {
  Plus,
  Pencil,
  Trash2,
  Save,
  X,
  BookOpen,
  Copy,
  Check,
  Rocket,
} from "lucide-react";
import { DeployModal } from "@/components/deploy/DeployModal";

const STORAGE_KEY = "bloom-bio-strategies";

function loadStrategies(): Strategy[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveStrategies(strategies: Strategy[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(strategies));
}

function generateId() {
  return `strat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const EXAMPLE_STRATEGIES: Omit<Strategy, "id" | "created_at" | "updated_at">[] = [
  {
    name: "Conservative Value",
    description: "Focus on clear winners with strong statistical evidence. Avoid speculative plays.",
    prompt: `Be extremely conservative. Only go long on stocks where the clinical data shows statistically significant improvement (p<0.01) over SOC on the primary endpoint with ORR delta >10%. For any stock that doesn't meet this bar, either short it or skip it. Never use options — only stock trades. Size positions small ($5-10M each).`,
  },
  {
    name: "Aggressive Options",
    description: "High-conviction options plays for maximum leverage on binary catalysts.",
    prompt: `Use options aggressively. For every stock, take a strong directional view using call or put options. Allocate $8-15M notional per trade. Use calls for any stock beating SOC by >5% ORR and puts for anything missing SOC. This is a binary catalyst strategy — go big or go home. Use at-the-money strikes for maximum delta exposure.`,
  },
  {
    name: "Long/Short Pairs",
    description: "Pair best and worst performers to create market-neutral exposure.",
    prompt: `Run a pairs strategy. Rank all stocks by their clinical data quality vs SOC. Go long the top 3 performers and short the bottom 3. Use equal notional sizing ($10M each) to keep the book roughly market-neutral. Only use stock trades (no options). Focus heavily on the relative quality of data rather than absolute performance.`,
  },
];

const TOOL_COMMANDS = [
  { name: "compare_to_soc", description: "Compare trial results vs standard-of-care benchmarks", params: "disease, line, reported_orr, reported_pfs, reported_os" },
  { name: "search_pubmed", description: "Search PubMed for pre-catalyst publications only", params: "query, max_results" },
  { name: "execute_trade", description: "Execute a stock or options trade", params: "ticker, direction, notional, reasoning, strike" },
  { name: "get_portfolio", description: "Get current portfolio state", params: "" },
  { name: "get_stock_info", description: "Get pre-catalyst stock price and company fundamentals", params: "ticker" },
];

function StrategyForm({
  initial,
  onSave,
  onCancel,
}: {
  initial?: Strategy;
  onSave: (data: { name: string; description: string; prompt: string }) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name || "");
  const [description, setDescription] = useState(initial?.description || "");
  const [prompt, setPrompt] = useState(initial?.prompt || "");

  // Autocomplete state
  const [showAutocomplete, setShowAutocomplete] = useState(false);
  const [autocompleteFilter, setAutocompleteFilter] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [slashStart, setSlashStart] = useState(-1);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const filteredTools = TOOL_COMMANDS.filter((t) =>
    t.name.toLowerCase().includes(autocompleteFilter.toLowerCase())
  );

  const insertTool = (toolName: string) => {
    const before = prompt.slice(0, slashStart);
    const after = prompt.slice(slashStart + 1 + autocompleteFilter.length);
    setPrompt(before + toolName + after);
    setShowAutocomplete(false);
    setAutocompleteFilter("");
    setSlashStart(-1);
    // Re-focus textarea after insert
    setTimeout(() => {
      const ta = textareaRef.current;
      if (ta) {
        ta.focus();
        const cursor = before.length + toolName.length;
        ta.setSelectionRange(cursor, cursor);
      }
    }, 0);
  };

  const handlePromptChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    const cursor = e.target.selectionStart ?? value.length;
    setPrompt(value);

    // Detect `/` at start of word (after space, newline, or at position 0)
    const textBeforeCursor = value.slice(0, cursor);
    const lastSlash = textBeforeCursor.lastIndexOf("/");
    if (lastSlash >= 0 && (lastSlash === 0 || /\s/.test(value[lastSlash - 1]))) {
      const filterText = textBeforeCursor.slice(lastSlash + 1);
      // Only show autocomplete if no space after the slash (still typing the command)
      if (!/\s/.test(filterText)) {
        setSlashStart(lastSlash);
        setAutocompleteFilter(filterText);
        setSelectedIndex(0);
        setShowAutocomplete(true);
        return;
      }
    }
    setShowAutocomplete(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!showAutocomplete || filteredTools.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % filteredTools.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filteredTools.length) % filteredTools.length);
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      insertTool(filteredTools[selectedIndex].name);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setShowAutocomplete(false);
    }
  };

  // Dismiss on outside click
  useEffect(() => {
    if (!showAutocomplete) return;
    const handler = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node) &&
        textareaRef.current &&
        !textareaRef.current.contains(e.target as Node)
      ) {
        setShowAutocomplete(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showAutocomplete]);

  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-6 space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Strategy Name
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g., Conservative Value"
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
          placeholder="Brief description of the strategy approach"
          className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
        />
      </div>
      <div className="relative">
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Strategy Prompt
        </label>
        <p className="text-xs text-gray-400 mb-2">
          Custom instructions appended to the agent&apos;s system prompt. Type <kbd className="px-1 py-0.5 bg-gray-100 rounded text-[10px] font-mono">/</kbd> to insert a tool reference.
        </p>
        <textarea
          ref={textareaRef}
          value={prompt}
          onChange={handlePromptChange}
          onKeyDown={handleKeyDown}
          rows={6}
          placeholder="e.g., Focus on options for high-conviction plays. Type / to insert tool names..."
          className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 resize-y"
        />
        {showAutocomplete && filteredTools.length > 0 && (
          <div
            ref={dropdownRef}
            className="absolute left-0 right-0 mt-1 bg-white rounded-xl border border-gray-200 shadow-lg z-20 overflow-hidden"
          >
            <div className="px-3 py-1.5 border-b border-gray-100">
              <span className="text-[10px] font-medium text-gray-400 uppercase tracking-wider">Tools</span>
            </div>
            {filteredTools.map((tool, i) => (
              <button
                key={tool.name}
                onClick={() => insertTool(tool.name)}
                onMouseEnter={() => setSelectedIndex(i)}
                className={`w-full text-left px-3 py-2 flex items-start gap-3 transition-colors ${
                  i === selectedIndex ? "bg-emerald-50" : "hover:bg-gray-50"
                }`}
              >
                <code className="text-xs font-mono font-semibold text-emerald-700 whitespace-nowrap mt-0.5">
                  {tool.name}
                </code>
                <div className="min-w-0">
                  <p className="text-xs text-gray-600 truncate">{tool.description}</p>
                  {tool.params && (
                    <p className="text-[10px] text-gray-400 font-mono truncate">{tool.params}</p>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex items-center gap-2 pt-2">
        <button
          onClick={() => {
            if (!name.trim() || !prompt.trim()) return;
            onSave({ name: name.trim(), description: description.trim(), prompt: prompt.trim() });
          }}
          disabled={!name.trim() || !prompt.trim()}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <Save size={14} />
          {initial ? "Update Strategy" : "Save Strategy"}
        </button>
        <button
          onClick={onCancel}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-gray-100 text-gray-600 text-sm font-medium hover:bg-gray-200 transition-colors"
        >
          <X size={14} />
          Cancel
        </button>
      </div>
    </div>
  );
}

function StrategyCard({
  strategy,
  onEdit,
  onDelete,
  onDuplicate,
  onDeploy,
}: {
  strategy: Strategy;
  onEdit: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onDeploy: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopyPrompt = () => {
    navigator.clipboard.writeText(strategy.prompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-5 hover:border-gray-200 transition-colors">
      <div className="flex items-start justify-between mb-2">
        <div>
          <h3 className="text-sm font-semibold text-gray-900">{strategy.name}</h3>
          {strategy.description && (
            <p className="text-xs text-gray-500 mt-0.5">{strategy.description}</p>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={handleCopyPrompt}
            className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
            title="Copy prompt"
          >
            {copied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
          </button>
          <button
            onClick={onDuplicate}
            className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
            title="Duplicate"
          >
            <BookOpen size={14} />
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
      <div className="mt-3 bg-gray-50 rounded-lg p-3">
        <pre className="text-xs text-gray-600 whitespace-pre-wrap font-mono leading-relaxed">
          {strategy.prompt}
        </pre>
      </div>
      <div className="mt-3 flex items-center justify-between">
        <button
          onClick={onDeploy}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-medium hover:bg-emerald-100 transition-colors"
        >
          <Rocket size={12} />
          Deploy Live
        </button>
        <span className="text-xs text-gray-400">
          Updated {new Date(strategy.updated_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
        </span>
      </div>
    </div>
  );
}

export default function StrategiesPage() {
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [deployingStrategy, setDeployingStrategy] = useState<Strategy | null>(null);

  useEffect(() => {
    setStrategies(loadStrategies());
    setLoaded(true);
  }, []);

  const persist = useCallback((updated: Strategy[]) => {
    setStrategies(updated);
    saveStrategies(updated);
  }, []);

  const handleCreate = (data: { name: string; description: string; prompt: string }) => {
    const now = Date.now();
    const newStrategy: Strategy = {
      id: generateId(),
      ...data,
      created_at: now,
      updated_at: now,
    };
    persist([newStrategy, ...strategies]);
    setIsCreating(false);
  };

  const handleUpdate = (id: string, data: { name: string; description: string; prompt: string }) => {
    persist(
      strategies.map((s) =>
        s.id === id ? { ...s, ...data, updated_at: Date.now() } : s
      )
    );
    setEditingId(null);
  };

  const handleDelete = (id: string) => {
    persist(strategies.filter((s) => s.id !== id));
  };

  const handleDuplicate = (strategy: Strategy) => {
    const now = Date.now();
    const dup: Strategy = {
      id: generateId(),
      name: `${strategy.name} (copy)`,
      description: strategy.description,
      prompt: strategy.prompt,
      created_at: now,
      updated_at: now,
    };
    persist([dup, ...strategies]);
  };

  const handleLoadExample = (example: typeof EXAMPLE_STRATEGIES[number]) => {
    const now = Date.now();
    const newStrategy: Strategy = {
      id: generateId(),
      ...example,
      created_at: now,
      updated_at: now,
    };
    persist([newStrategy, ...strategies]);
  };

  if (!loaded) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-gray-400 text-sm">Loading...</div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-display text-4xl text-gray-900 mb-2">Strategies</h1>
        <p className="text-sm text-gray-500">
          Create and manage trading strategies. Each strategy defines custom instructions for the agent&apos;s decision-making.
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
          New Strategy
        </button>
      </div>

      {/* Create form */}
      {isCreating && (
        <div className="mb-6">
          <StrategyForm
            onSave={handleCreate}
            onCancel={() => setIsCreating(false)}
          />
        </div>
      )}

      {/* Strategy list */}
      {strategies.length > 0 ? (
        <div className="space-y-4">
          {strategies.map((strategy) =>
            editingId === strategy.id ? (
              <StrategyForm
                key={strategy.id}
                initial={strategy}
                onSave={(data) => handleUpdate(strategy.id, data)}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <StrategyCard
                key={strategy.id}
                strategy={strategy}
                onEdit={() => {
                  setEditingId(strategy.id);
                  setIsCreating(false);
                }}
                onDelete={() => handleDelete(strategy.id)}
                onDuplicate={() => handleDuplicate(strategy)}
                onDeploy={() => setDeployingStrategy(strategy)}
              />
            )
          )}
        </div>
      ) : (
        !isCreating && (
          <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center">
            <BookOpen size={32} className="mx-auto text-gray-300 mb-3" />
            <h3 className="text-sm font-semibold text-gray-900 mb-1">
              No strategies yet
            </h3>
            <p className="text-xs text-gray-500 mb-4">
              Create a custom strategy or load an example to get started.
            </p>
          </div>
        )
      )}

      {/* Example strategies */}
      <div className="mt-8">
        <h2 className="text-sm font-semibold text-gray-900 mb-3">
          Example Strategies
        </h2>
        <p className="text-xs text-gray-500 mb-4">
          Click to add an example strategy to your collection.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {EXAMPLE_STRATEGIES.map((example, i) => (
            <button
              key={i}
              onClick={() => handleLoadExample(example)}
              className="text-left bg-gray-50 rounded-xl border border-gray-100 p-4 hover:border-gray-200 hover:bg-gray-100/50 transition-all group"
            >
              <div className="flex items-center gap-2 mb-1">
                <Plus
                  size={12}
                  className="text-gray-400 group-hover:text-emerald-500 transition-colors"
                />
                <span className="text-sm font-semibold text-gray-900">
                  {example.name}
                </span>
              </div>
              <p className="text-xs text-gray-500">{example.description}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Deploy modal */}
      {deployingStrategy && (
        <DeployModal
          strategy={deployingStrategy}
          onClose={() => setDeployingStrategy(null)}
        />
      )}
    </div>
  );
}
