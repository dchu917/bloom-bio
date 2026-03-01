/**
 * Comprehensive validation script for the 5 Bloom Bio Trading Arena tools.
 *
 * Run from the `app/` directory:
 *   npx tsx ../scripts/validate_tools.ts
 *
 * (or: npx tsx scripts/validate_tools.ts   if cwd is the repo root)
 */

import { readFileSync } from "fs";
import { join } from "path";
import { handleToolCall, ToolContext } from "../app/src/lib/agent/tools";
import { createPortfolio } from "../app/src/lib/trading/portfolio";
import { CatalystScenario, Trade, Portfolio } from "../app/src/lib/agent/types";

// ── Helpers ────────────────────────────────────────────────────────

let passed = 0;
let failed = 0;
const failures: string[] = [];

function assert(condition: boolean, label: string, detail?: string): void {
  if (condition) {
    console.log(`  PASS  ${label}`);
    passed++;
  } else {
    const msg = detail ? `${label} -- ${detail}` : label;
    console.log(`  FAIL  ${msg}`);
    failed++;
    failures.push(msg);
  }
}

function section(title: string): void {
  console.log(`\n${"=".repeat(70)}`);
  console.log(`  ${title}`);
  console.log("=".repeat(70));
}

// ── Load scenarios ────────────────────────────────────────────────

const scenariosPath = join(process.cwd(), "public", "data", "catalyst_scenarios.json");
const scenarios: CatalystScenario[] = JSON.parse(readFileSync(scenariosPath, "utf-8"));

// ── Build a fresh ToolContext ─────────────────────────────────────

function freshCtx(): ToolContext {
  const trades: Trade[] = [];
  let currentPortfolio = createPortfolio();
  return {
    portfolio: currentPortfolio,
    scenarios,
    onPortfolioUpdate: (p: Portfolio) => {
      currentPortfolio = p;
    },
    onTrade: (t: Trade) => {
      trades.push(t);
    },
  };
}

// ====================================================================
//  1. compare_to_soc
// ====================================================================

section("1. compare_to_soc");

// 1a. NSCLC 2L with reported_orr=35
{
  const ctx = freshCtx();
  const result = handleToolCall(
    "compare_to_soc",
    { disease: "NSCLC", line: "2L", reported_orr: 35 },
    ctx
  ) as Record<string, unknown>;

  const socOrr = result.soc_orr as Record<string, unknown> | null;
  assert(socOrr !== null, "NSCLC 2L: soc_orr is present");
  assert(
    socOrr !== null && typeof socOrr.value === "number" && socOrr.value === 13,
    "NSCLC 2L: soc_orr value = 13",
    `got ${socOrr?.value}`
  );
  assert(
    socOrr !== null && socOrr.delta === 22,
    "NSCLC 2L: delta = 22 (35 - 13)",
    `got ${socOrr?.delta}`
  );

  const pe = result.primary_endpoint as Record<string, unknown> | null;
  assert(pe !== null && pe !== undefined, "NSCLC 2L: primary_endpoint is present");
  assert(
    pe !== null && pe.primary === "OS",
    "NSCLC 2L: primary endpoint is OS",
    `got ${pe?.primary}`
  );
  assert(
    pe !== null && Array.isArray(pe.secondary) && pe.secondary.length > 0,
    "NSCLC 2L: secondary endpoints present",
    `got ${JSON.stringify(pe?.secondary)}`
  );
  assert(
    pe !== null && typeof pe.note === "string" && (pe.note as string).length > 0,
    "NSCLC 2L: note is non-empty string"
  );
}

// 1b. Disease alias: "Pancreatic" -> PDAC data
{
  const ctx = freshCtx();
  const result = handleToolCall(
    "compare_to_soc",
    { disease: "Pancreatic", line: "1L" },
    ctx
  ) as Record<string, unknown>;

  const socOrr = result.soc_orr as Record<string, unknown> | null;
  assert(socOrr !== null, "Pancreatic alias: soc_orr resolved (PDAC data)");
  assert(
    socOrr !== null && typeof socOrr.value === "number" && socOrr.value === 23,
    "Pancreatic alias: soc_orr value = 23 (PDAC 1L)",
    `got ${socOrr?.value}`
  );

  const pe = result.primary_endpoint as Record<string, unknown>;
  assert(
    pe !== null && pe.primary === "OS",
    "Pancreatic alias: primary endpoint = OS (PDAC guidance)",
    `got ${pe?.primary}`
  );
}

// 1c. Disease alias: "Head and Neck" -> HNSCC
{
  const ctx = freshCtx();
  const result = handleToolCall(
    "compare_to_soc",
    { disease: "Head and Neck", line: "1L" },
    ctx
  ) as Record<string, unknown>;

  const socOrr = result.soc_orr as Record<string, unknown> | null;
  assert(socOrr !== null, "Head and Neck alias: soc_orr resolved (HNSCC data)");
  assert(
    socOrr !== null && typeof socOrr.value === "number" && socOrr.value === 36.7,
    "Head and Neck alias: soc_orr value = 36.7 (HNSCC 1L)",
    `got ${socOrr?.value}`
  );

  const pe = result.primary_endpoint as Record<string, unknown>;
  assert(
    pe !== null && pe.primary === "OS",
    "Head and Neck alias: primary endpoint = OS (HNSCC guidance)",
    `got ${pe?.primary}`
  );
}

// 1d. Unknown disease -> warning
{
  const ctx = freshCtx();
  const result = handleToolCall(
    "compare_to_soc",
    { disease: "Martian Fever", line: "1L" },
    ctx
  ) as Record<string, unknown>;

  assert(
    typeof result.warning === "string" && (result.warning as string).length > 0,
    "Unknown disease: warning message returned",
    `got warning: ${result.warning}`
  );
  assert(
    result.soc_orr === null,
    "Unknown disease: soc_orr is null"
  );
}

// ====================================================================
//  2. search_pubmed
// ====================================================================

section("2. search_pubmed");

// 2a. Search by disease "NSCLC" — should find articles via full-text search
{
  const ctx = freshCtx();
  const result = handleToolCall(
    "search_pubmed",
    { query: "NSCLC" },
    ctx
  ) as Record<string, unknown>;

  const results = result.results as Array<Record<string, unknown>>;
  // "NSCLC" is 5 chars, split into words >2 chars gives ["nsclc"],
  // min(2,1)=1 word needed. Should find articles mentioning NSCLC.
  assert(
    Array.isArray(results) && results.length > 0,
    "search_pubmed 'NSCLC': returned articles",
    `got ${results?.length ?? 0} results`
  );

  if (results && results.length > 0) {
    const first = results[0];
    assert(
      typeof first.pmid === "string" && first.pmid.length > 0,
      "search_pubmed 'NSCLC': article has pmid"
    );
    assert(
      typeof first.title === "string" && first.title.length > 0,
      "search_pubmed 'NSCLC': article has title"
    );
    assert(
      typeof first.authors === "string",
      "search_pubmed 'NSCLC': article has authors field"
    );
    assert(
      typeof first.journal === "string",
      "search_pubmed 'NSCLC': article has journal field"
    );
    assert(
      typeof first.doi === "string",
      "search_pubmed 'NSCLC': article has doi field"
    );
    assert(
      typeof first.pubmed_url === "string" &&
        (first.pubmed_url as string).startsWith("https://pubmed.ncbi.nlm.nih.gov/"),
      "search_pubmed 'NSCLC': article has valid pubmed_url"
    );
    assert(
      typeof first.nct_id === "string" && first.nct_id.length > 0,
      "search_pubmed 'NSCLC': article has nct_id"
    );

    // Verify PMID is a plausible real number (not a scaffold/fake)
    const pmidNum = parseInt(first.pmid as string, 10);
    assert(
      !isNaN(pmidNum) && pmidNum > 1000000 && pmidNum < 99999999,
      "search_pubmed 'NSCLC': PMID is a plausible real number",
      `got ${first.pmid}`
    );
  }
}

// 2b. Search "checkpoint inhibitor" — should find articles via full-text search
{
  const ctx = freshCtx();
  const result = handleToolCall(
    "search_pubmed",
    { query: "checkpoint inhibitor" },
    ctx
  ) as Record<string, unknown>;

  const results = result.results as Array<Record<string, unknown>>;
  assert(
    Array.isArray(results) && results.length > 0,
    "search_pubmed 'checkpoint inhibitor': returned articles",
    `got ${results?.length ?? 0} results`
  );
}

// ====================================================================
//  3. execute_trade
// ====================================================================

section("3. execute_trade");

const firstScenario = scenarios[0];

// 3a. Long trade: $10M on first ticker
{
  const ctx = freshCtx();
  const result = handleToolCall(
    "execute_trade",
    {
      ticker: firstScenario.ticker,
      direction: "long",
      notional: 10_000_000,
      reasoning: "Validation test: long trade",
    },
    ctx
  ) as Record<string, unknown>;

  assert(result.status === "executed", `Long trade on ${firstScenario.ticker}: executed`);

  const trade = result.trade as Record<string, unknown>;
  assert(trade !== undefined, "Long trade: trade object returned");

  const expectedShares = Math.floor(10_000_000 / firstScenario.pre_price);
  assert(
    trade.shares === expectedShares,
    `Long trade: shares = ${expectedShares}`,
    `got ${trade.shares}`
  );

  const expectedNotional = expectedShares * firstScenario.pre_price;
  assert(
    trade.notional === expectedNotional,
    `Long trade: notional = ${expectedNotional}`,
    `got ${trade.notional}`
  );

  const summary = result.portfolio_summary as Record<string, unknown>;
  assert(
    summary.cash === 100_000_000 - expectedNotional,
    `Long trade: cash updated to ${100_000_000 - expectedNotional}`,
    `got ${summary.cash}`
  );
  assert(
    summary.num_positions === 1,
    "Long trade: 1 position in portfolio",
    `got ${summary.num_positions}`
  );
}

// 3b. Call option trade
{
  const ctx = freshCtx();
  const result = handleToolCall(
    "execute_trade",
    {
      ticker: firstScenario.ticker,
      direction: "call",
      notional: 5_000_000,
      reasoning: "Validation test: call option trade",
    },
    ctx
  ) as Record<string, unknown>;

  assert(result.status === "executed", `Call option on ${firstScenario.ticker}: executed`);

  const trade = result.trade as Record<string, unknown>;
  assert(trade !== undefined, "Call option: trade object returned");

  // Premium = price * 0.08
  const premium = +(firstScenario.pre_price * 0.08).toFixed(2);
  const expectedContracts = Math.floor(5_000_000 / (premium * 100));
  assert(
    trade.contracts === expectedContracts,
    `Call option: contracts = ${expectedContracts}`,
    `got ${trade.contracts}`
  );
  assert(
    trade.premium_per_share === premium,
    `Call option: premium_per_share = ${premium}`,
    `got ${trade.premium_per_share}`
  );
  assert(
    trade.controlling_shares === expectedContracts * 100,
    `Call option: controlling_shares = ${expectedContracts * 100}`,
    `got ${trade.controlling_shares}`
  );
}

// 3c. Insufficient cash
{
  const ctx = freshCtx();
  // First use up most cash
  handleToolCall(
    "execute_trade",
    {
      ticker: firstScenario.ticker,
      direction: "long",
      notional: 99_000_000,
      reasoning: "Use up cash",
    },
    ctx
  );

  // Now try to spend more than remaining
  const result = handleToolCall(
    "execute_trade",
    {
      ticker: firstScenario.ticker,
      direction: "long",
      notional: 50_000_000,
      reasoning: "Should fail — insufficient cash",
    },
    ctx
  ) as Record<string, unknown>;

  assert(
    typeof result.error === "string" && (result.error as string).includes("Insufficient cash"),
    "Insufficient cash: error returned",
    `got: ${result.error}`
  );
}

// 3d. Unknown ticker
{
  const ctx = freshCtx();
  const result = handleToolCall(
    "execute_trade",
    {
      ticker: "ZZZFAKE",
      direction: "long",
      notional: 1_000_000,
      reasoning: "Unknown ticker test",
    },
    ctx
  ) as Record<string, unknown>;

  assert(
    typeof result.error === "string" && (result.error as string).includes("Unknown ticker"),
    "Unknown ticker: error returned",
    `got: ${result.error}`
  );
}

// ====================================================================
//  4. get_portfolio
// ====================================================================

section("4. get_portfolio");

{
  const ctx = freshCtx();

  // Execute two trades
  handleToolCall(
    "execute_trade",
    {
      ticker: firstScenario.ticker,
      direction: "long",
      notional: 10_000_000,
      reasoning: "Trade 1 for portfolio test",
    },
    ctx
  );

  const secondScenario = scenarios.length > 1 ? scenarios[1] : scenarios[0];
  handleToolCall(
    "execute_trade",
    {
      ticker: secondScenario.ticker,
      direction: "long",
      notional: 5_000_000,
      reasoning: "Trade 2 for portfolio test",
    },
    ctx
  );

  const result = handleToolCall("get_portfolio", {}, ctx) as Record<string, unknown>;

  assert(
    typeof result.cash === "number" && (result.cash as number) < 100_000_000,
    "get_portfolio: cash decreased after trades",
    `cash = ${result.cash}`
  );

  const positions = result.positions as Array<Record<string, unknown>>;
  const expectedPositions = firstScenario.ticker === secondScenario.ticker ? 1 : 2;
  assert(
    Array.isArray(positions) && positions.length === expectedPositions,
    `get_portfolio: ${expectedPositions} position(s)`,
    `got ${positions?.length}`
  );

  assert(
    typeof result.total_value === "number" && (result.total_value as number) > 0,
    "get_portfolio: total_value > 0",
    `total_value = ${result.total_value}`
  );

  assert(
    result.total_trades === 2,
    "get_portfolio: total_trades = 2",
    `got ${result.total_trades}`
  );

  assert(
    result.starting_cash === 100_000_000,
    "get_portfolio: starting_cash = 100M",
    `got ${result.starting_cash}`
  );
}

// ====================================================================
//  5. get_stock_info
// ====================================================================

section("5. get_stock_info");

// 5a. Valid ticker
{
  const ctx = freshCtx();
  const result = handleToolCall(
    "get_stock_info",
    { ticker: firstScenario.ticker },
    ctx
  ) as Record<string, unknown>;

  assert(
    result.ticker === firstScenario.ticker,
    `get_stock_info: ticker = ${firstScenario.ticker}`
  );
  assert(
    result.current_price === firstScenario.pre_price,
    `get_stock_info: current_price = ${firstScenario.pre_price}`,
    `got ${result.current_price}`
  );
  assert(
    result.market_cap_mm === firstScenario.market_cap_mm,
    `get_stock_info: market_cap_mm = ${firstScenario.market_cap_mm}`,
    `got ${result.market_cap_mm}`
  );
  assert(
    result.disease === firstScenario.disease,
    `get_stock_info: disease = ${firstScenario.disease}`,
    `got ${result.disease}`
  );
  assert(
    typeof result.company === "string" && (result.company as string).length > 0,
    "get_stock_info: company present"
  );
  assert(
    typeof result.mechanism === "string" && (result.mechanism as string).length > 0,
    "get_stock_info: mechanism present"
  );
}

// 5b. Unknown ticker
{
  const ctx = freshCtx();
  const result = handleToolCall(
    "get_stock_info",
    { ticker: "ZZZFAKE" },
    ctx
  ) as Record<string, unknown>;

  assert(
    typeof result.error === "string" && (result.error as string).includes("Unknown ticker"),
    "get_stock_info unknown ticker: error returned",
    `got: ${result.error}`
  );

  const available = result.available_tickers as Array<Record<string, unknown>>;
  assert(
    Array.isArray(available) && available.length > 0,
    "get_stock_info unknown ticker: available_tickers list present",
    `got ${available?.length ?? 0} tickers`
  );

  // Each available ticker entry should have ticker and company
  if (available && available.length > 0) {
    assert(
      typeof available[0].ticker === "string",
      "get_stock_info unknown ticker: available_tickers[0] has ticker"
    );
    assert(
      typeof available[0].company === "string",
      "get_stock_info unknown ticker: available_tickers[0] has company"
    );
  }
}

// ====================================================================
//  Summary
// ====================================================================

console.log(`\n${"=".repeat(70)}`);
console.log(`  RESULTS: ${passed} passed, ${failed} failed out of ${passed + failed} tests`);
console.log("=".repeat(70));

if (failed > 0) {
  console.log("\nFailed tests:");
  for (const f of failures) {
    console.log(`  - ${f}`);
  }
  process.exit(1);
} else {
  console.log("\nAll tests passed.");
  process.exit(0);
}
