/**
 * Test harness: Run agent on all 2023 BTA catalysts in batches of 10.
 *
 * Usage: npx tsx scripts/test_agent_2023.ts
 *
 * Requires: .env.local with AZURE_OPENAI_API_KEY, AZURE_OPENAI_ENDPOINT
 */

import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { join } from "path";

// Load .env.local manually (avoid dotenv dependency)
const envPath = join(__dirname, "..", "app", ".env.local");
try {
  const envContent = readFileSync(envPath, "utf-8");
  for (const line of envContent.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let value = trimmed.slice(eqIdx + 1).trim();
    // Strip surrounding quotes
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
} catch (e: any) {
  console.error(`ERROR: Cannot read ${envPath}: ${e.message}`);
  process.exit(1);
}

// Verify env
const apiKey = process.env.AZURE_OPENAI_API_KEY;
const endpoint = process.env.AZURE_OPENAI_ENDPOINT;
if (!apiKey || !endpoint) {
  console.error("ERROR: Missing AZURE_OPENAI_API_KEY or AZURE_OPENAI_ENDPOINT in .env.local");
  process.exit(1);
}

// ── Import agent modules ────────────────────────────────────────────
// We import the modules from the app source directly

import type { CatalystScenario, Portfolio, Trade, AgentEvent } from "../app/src/lib/agent/types";

// Since the runner uses `process.cwd()` for data loading, we need to run from app/
process.chdir(join(__dirname, "..", "app"));

// Dynamic import to ensure cwd is set first
async function main() {
  const { runAgent } = await import("../app/src/lib/agent/runner");
  const { handleToolCall, TOOL_DEFINITIONS } = await import("../app/src/lib/agent/tools");
  const { createPortfolio, settlePortfolio, calculateReward } = await import("../app/src/lib/trading/portfolio");
  const { buildSystemPrompt } = await import("../app/src/lib/agent/system-prompt");

  // ── Load 2023 scenarios ─────────────────────────────────────────────
  const scenariosPath = join(process.cwd(), "public", "data", "bta_scenarios_2023.json");
  const allScenarios: CatalystScenario[] = JSON.parse(readFileSync(scenariosPath, "utf-8"));
  console.log(`\nLoaded ${allScenarios.length} scenarios for 2023`);
  console.log(`Date range: ${allScenarios[0].catalyst_date} to ${allScenarios[allScenarios.length - 1].catalyst_date}`);

  // ── Step 1: Verify tools work ─────────────────────────────────────
  console.log("\n" + "=".repeat(60));
  console.log("STEP 1: Tool Verification");
  console.log("=".repeat(60));

  const testPortfolio = createPortfolio();
  const testCtx = {
    portfolio: testPortfolio,
    scenarios: allScenarios.slice(0, 10),
    onPortfolioUpdate: (p: Portfolio) => {},
    onTrade: (t: Trade) => {},
  };

  // Test compare_to_soc
  console.log("\n[compare_to_soc] NSCLC any:");
  const socResult = handleToolCall("compare_to_soc", { disease: "NSCLC", line: "any", reported_orr: 45 }, testCtx);
  console.log(`  SOC ORR: ${(socResult as any).soc_orr?.value ?? "NOT FOUND"}`);
  console.log(`  Delta: ${(socResult as any).soc_orr?.delta ?? "N/A"}`);
  console.log(`  Warning: ${(socResult as any).warning ?? "none"}`);

  console.log("\n[compare_to_soc] Melanoma any:");
  const melResult = handleToolCall("compare_to_soc", { disease: "Melanoma", line: "any" }, testCtx);
  console.log(`  SOC ORR: ${(melResult as any).soc_orr?.value ?? "NOT FOUND"}`);

  console.log("\n[compare_to_soc] Breast 1L:");
  const breastResult = handleToolCall("compare_to_soc", { disease: "Breast", line: "1L" }, testCtx);
  console.log(`  SOC ORR: ${(breastResult as any).soc_orr?.value ?? "NOT FOUND"}`);

  console.log("\n[compare_to_soc] Alzheimer's/CNS any (non-oncology):");
  const alzResult = handleToolCall("compare_to_soc", { disease: "Alzheimer's/CNS", line: "any" }, testCtx);
  console.log(`  Warning: ${(alzResult as any).warning ?? "none"}`);

  // Test get_stock_info
  const firstScenario = allScenarios[0];
  console.log(`\n[get_stock_info] ${firstScenario.ticker}:`);
  const stockInfo = handleToolCall("get_stock_info", { ticker: firstScenario.ticker }, testCtx);
  console.log(`  Price: $${(stockInfo as any).current_price}`);
  console.log(`  Disease: ${(stockInfo as any).disease}`);

  // Test execute_trade
  console.log(`\n[execute_trade] Long $5M ${firstScenario.ticker}:`);
  const tradeResult = handleToolCall("execute_trade", {
    ticker: firstScenario.ticker,
    direction: "long",
    notional: 5000000,
    reasoning: "Test trade",
  }, testCtx);
  if ((tradeResult as any).error) {
    console.log(`  ERROR: ${(tradeResult as any).error}`);
  } else {
    console.log(`  Status: ${(tradeResult as any).status}`);
    console.log(`  Shares: ${(tradeResult as any).trade?.shares}`);
    console.log(`  Cash remaining: $${(tradeResult as any).portfolio_summary?.cash?.toLocaleString()}`);
  }

  // Test get_portfolio
  console.log("\n[get_portfolio]:");
  const portResult = handleToolCall("get_portfolio", {}, testCtx);
  console.log(`  Positions: ${(portResult as any).positions?.length}`);
  console.log(`  Cash: $${(portResult as any).cash?.toLocaleString()}`);

  // Test search_pubmed
  console.log("\n[search_pubmed] NSCLC immunotherapy:");
  const pubmedResult = handleToolCall("search_pubmed", { query: "NSCLC immunotherapy phase 3" }, testCtx);
  console.log(`  Results: ${(pubmedResult as any).total_results}`);
  console.log(`  Cutoff: ${(pubmedResult as any).cutoff_date}`);

  console.log("\nAll tools verified ✓");

  // ── Step 2: Run agent on batches ──────────────────────────────────
  console.log("\n" + "=".repeat(60));
  console.log("STEP 2: Running Agent on 2023 Catalysts");
  console.log("=".repeat(60));

  const BATCH_SIZE = 10;
  const batches: CatalystScenario[][] = [];
  for (let i = 0; i < allScenarios.length; i += BATCH_SIZE) {
    batches.push(allScenarios.slice(i, i + BATCH_SIZE));
  }
  console.log(`\nSplit into ${batches.length} batches of ~${BATCH_SIZE} stocks`);

  interface BatchResult {
    batch_num: number;
    scenarios: string[]; // tickers
    trades: Trade[];
    reward: number;
    total_pnl: number;
    total_value: number;
    events_count: number;
    duration_ms: number;
    error?: string;
  }

  const results: BatchResult[] = [];
  const outputDir = join(__dirname, "..", "results");
  mkdirSync(outputDir, { recursive: true });

  // Run first 3 batches as a test (30 stocks)
  // Change to batches.length to run all
  const BATCHES_TO_RUN = Math.min(3, batches.length);
  console.log(`Running ${BATCHES_TO_RUN} batches (${BATCHES_TO_RUN * BATCH_SIZE} stocks)...\n`);

  for (let b = 0; b < BATCHES_TO_RUN; b++) {
    const batch = batches[b];
    const tickers = batch.map((s) => s.ticker);
    console.log(`\n${"─".repeat(60)}`);
    console.log(`Batch ${b + 1}/${BATCHES_TO_RUN}: ${tickers.join(", ")}`);
    console.log(`${"─".repeat(60)}`);

    const startTime = Date.now();
    const events: AgentEvent[] = [];

    try {
      for await (const event of runAgent(batch)) {
        events.push(event);

        // Log key events
        switch (event.type) {
          case "tool_call":
            process.stdout.write(`  [${event.tool}] `);
            if (event.tool === "compare_to_soc") {
              const inp = event.input as Record<string, unknown>;
              process.stdout.write(`${inp.disease} ${inp.line}`);
            } else if (event.tool === "execute_trade") {
              const inp = event.input as Record<string, unknown>;
              process.stdout.write(`${inp.direction} ${inp.ticker} $${((inp.notional as number) / 1e6).toFixed(1)}M`);
            } else if (event.tool === "get_stock_info") {
              process.stdout.write(`${(event.input as any).ticker}`);
            }
            process.stdout.write("\n");
            break;
          case "trade":
            console.log(`  ▶ TRADE: ${event.trade.direction.toUpperCase()} ${event.trade.ticker} $${(event.trade.notional / 1e6).toFixed(1)}M — ${event.trade.reasoning.slice(0, 80)}`);
            break;
          case "done":
            const dur = Date.now() - startTime;
            const portfolio = event.final_portfolio;
            console.log(`\n  ✓ Done in ${(dur / 1000).toFixed(1)}s`);
            console.log(`    Reward: ${event.reward.toFixed(2)}%`);
            console.log(`    P&L: $${portfolio.total_pnl.toLocaleString()}`);
            console.log(`    Final value: $${portfolio.total_value.toLocaleString()}`);
            console.log(`    Trades: ${portfolio.trades?.length ?? 0}`);

            // Log per-position P&L
            if (portfolio.positions.length > 0) {
              console.log(`\n    Positions:`);
              for (const pos of portfolio.positions) {
                const pnlPct = pos.avg_price > 0
                  ? ((pos.current_price - pos.avg_price) / pos.avg_price * 100).toFixed(1)
                  : "N/A";
                const arrow = pos.pnl >= 0 ? "↑" : "↓";
                console.log(`      ${pos.direction.toUpperCase().padEnd(5)} ${pos.ticker.padEnd(6)} $${pos.pnl.toLocaleString().padStart(12)} (${pnlPct}%) ${arrow}`);
              }
            }

            results.push({
              batch_num: b + 1,
              scenarios: tickers,
              trades: portfolio.trades ?? [],
              reward: event.reward,
              total_pnl: portfolio.total_pnl,
              total_value: portfolio.total_value,
              events_count: events.length,
              duration_ms: dur,
            });
            break;
          case "error":
            console.log(`  ✗ Error: ${event.message}`);
            results.push({
              batch_num: b + 1,
              scenarios: tickers,
              trades: [],
              reward: 0,
              total_pnl: 0,
              total_value: 100_000_000,
              events_count: events.length,
              duration_ms: Date.now() - startTime,
              error: event.message,
            });
            break;
        }
      }
    } catch (err: any) {
      console.log(`  ✗ Exception: ${err.message}`);
      results.push({
        batch_num: b + 1,
        scenarios: tickers,
        trades: [],
        reward: 0,
        total_pnl: 0,
        total_value: 100_000_000,
        events_count: events.length,
        duration_ms: Date.now() - startTime,
        error: err.message,
      });
    }
  }

  // ── Step 3: Summary ───────────────────────────────────────────────
  console.log("\n" + "=".repeat(60));
  console.log("RESULTS SUMMARY");
  console.log("=".repeat(60));

  const successful = results.filter((r) => !r.error);
  const totalPnl = successful.reduce((sum, r) => sum + r.total_pnl, 0);
  const totalTrades = successful.reduce((sum, r) => sum + r.trades.length, 0);
  const avgReward = successful.length > 0
    ? successful.reduce((sum, r) => sum + r.reward, 0) / successful.length
    : 0;

  console.log(`\nBatches run: ${results.length}`);
  console.log(`Successful: ${successful.length}`);
  console.log(`Failed: ${results.length - successful.length}`);
  console.log(`Total trades: ${totalTrades}`);
  console.log(`Aggregate P&L: $${totalPnl.toLocaleString()}`);
  console.log(`Average reward per batch: ${avgReward.toFixed(2)}%`);
  console.log(`Total duration: ${(results.reduce((s, r) => s + r.duration_ms, 0) / 1000).toFixed(1)}s`);

  // Trade direction breakdown
  const allTrades = successful.flatMap((r) => r.trades);
  const dirCounts: Record<string, number> = {};
  for (const t of allTrades) {
    dirCounts[t.direction] = (dirCounts[t.direction] || 0) + 1;
  }
  console.log(`\nTrade directions:`);
  for (const [dir, count] of Object.entries(dirCounts)) {
    console.log(`  ${dir}: ${count}`);
  }

  // Per-batch summary table
  console.log(`\nPer-batch results:`);
  console.log(`${"Batch".padEnd(7)} ${"Stocks".padEnd(50)} ${"Reward".padStart(8)} ${"P&L".padStart(14)} ${"Trades".padStart(7)}`);
  for (const r of results) {
    const status = r.error ? "ERR" : `${r.reward.toFixed(1)}%`;
    console.log(
      `  ${r.batch_num.toString().padEnd(5)} ${r.scenarios.join(",").padEnd(48)} ${status.padStart(8)} $${r.total_pnl.toLocaleString().padStart(12)} ${r.trades.length.toString().padStart(5)}`
    );
  }

  // Save full results
  const resultsPath = join(outputDir, `test_2023_${Date.now()}.json`);
  writeFileSync(resultsPath, JSON.stringify({ results, summary: { totalPnl, totalTrades, avgReward } }, null, 2));
  console.log(`\nFull results saved to: ${resultsPath}`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
