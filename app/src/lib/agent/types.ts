// ── Catalyst Scenario ──────────────────────────────────────────────

export interface CatalystScenario {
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
  post_price: number; // hidden from agent, used for reward
  market_cap_mm: number;
  catalyst_date: string; // ISO date, e.g. "2026-03-03"
  press_release_summary: string;
  press_release_url?: string;
  difficulty: "easy" | "medium" | "hard";
}

// ── Trading ────────────────────────────────────────────────────────

export type TradeDirection = "long" | "short" | "call" | "put";

export interface Trade {
  id: string;
  scenario_id: string;
  ticker: string;
  direction: TradeDirection;
  shares: number; // shares for stock, contracts for options
  price: number; // stock price for stock trades, premium per contract for options
  strike: number | null; // strike price for options, null for stock trades
  notional: number; // total cost (shares*price for stock, contracts*premium*100 for options)
  reasoning: string;
  timestamp: number;
}

export interface Position {
  ticker: string;
  direction: TradeDirection;
  shares: number; // shares or contracts
  avg_price: number; // entry price or premium
  strike: number | null; // strike for options
  current_price: number; // current stock price
  pnl: number;
}

export interface Portfolio {
  cash: number;
  starting_cash: number;
  positions: Position[];
  trades: Trade[];
  total_pnl: number;
  total_value: number;
}

// ── Strategies ────────────────────────────────────────────────────

export interface Strategy {
  id: string;
  name: string;
  description: string;
  prompt: string; // custom instructions appended to system prompt
  created_at: number;
  updated_at: number;
}

// ── Custom Datasets ──────────────────────────────────────────────

export interface CustomDataset {
  id: string;
  name: string;
  description: string;
  scenario_ids: string[];  // IDs from the master scenario list
  created_at: number;
  updated_at: number;
}

// ── Leaderboard ───────────────────────────────────────────────────

export interface LeaderboardEntry {
  id: string;
  strategy_id: string | null;
  strategy_name: string;
  reward: number; // percentage return
  total_pnl: number;
  total_value: number;
  starting_cash: number;
  trades_count: number;
  trades: Trade[];
  positions: Position[];
  timestamp: number;
}

// ── SSE Events ─────────────────────────────────────────────────────

export type AgentEvent =
  | { type: "thinking"; content: string }
  | { type: "tool_call"; tool: string; input: Record<string, unknown> }
  | { type: "tool_result"; tool: string; result: Record<string, unknown> }
  | { type: "trade"; trade: Trade }
  | { type: "portfolio_update"; portfolio: Portfolio }
  | { type: "scenario_loaded"; scenario: CatalystScenario }
  | { type: "message"; content: string }
  | { type: "message_delta"; content: string }
  | { type: "status"; message: string; turn?: number }
  | { type: "error"; message: string }
  | { type: "done"; final_portfolio: Portfolio; reward: number };
