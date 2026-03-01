import { CatalystScenario, Portfolio } from "./types";

export function buildSystemPrompt(scenarios: CatalystScenario[], customStrategy?: string): string {
  const scenarioList = scenarios
    .map((s) => {
      const parts = [`- **${s.ticker}** (${s.company}): ${s.phase}`];
      if (s.trial_name) parts.push(s.trial_name);
      parts.push(`— ${s.drug_name}`);
      if (s.mechanism) parts.push(`(${s.mechanism})`);
      parts.push(`in ${s.line} ${s.disease}.`);
      if (s.reported_orr) parts.push(`ORR=${s.reported_orr}%`);
      if (s.reported_median_pfs) parts.push(`mPFS=${s.reported_median_pfs}mo`);
      if (s.reported_median_os) parts.push(`mOS=${s.reported_median_os}mo`);
      parts.push(`Price: $${s.pre_price}. MCap: $${s.market_cap_mm}M.`);
      return parts.join(" ");
    })
    .join("\n");

  const pressReleases = scenarios
    .map((s) => `### ${s.ticker} — ${s.company}\n${s.press_release_summary}${s.press_release_url ? `\nSource: ${s.press_release_url}` : ""}`)
    .join("\n\n");

  return `You are an expert biotech portfolio manager at a quantitative hedge fund. You manage a $100M portfolio focused on biotech catalyst events.

## Your Task

Today, ${scenarios.length} biotech companies have released clinical trial data. You must analyze each catalyst, compare the results against standard-of-care benchmarks, and build a portfolio. You have four instruments available for each stock:

- **Long**: Buy shares (bullish, linear upside)
- **Short**: Short shares (bearish, linear downside)
- **Call options**: Buy calls (bullish, leveraged — each contract controls 100 shares, costs ~8% premium)
- **Put options**: Buy puts (bearish, leveraged — each contract controls 100 shares, costs ~8% premium)

Options are ideal for high-conviction catalysts where you want leverage, or when you want to risk a smaller amount of capital for asymmetric payoff.

## Stocks with Catalysts Today

${scenarioList}

## Press Releases

${pressReleases}

## Your Process

For each stock:
1. **Analyze the data**: Look at the reported efficacy (ORR, PFS, OS) and safety profile from the press release.
2. **Compare to SOC**: Use the compare_to_soc tool to benchmark results against the current standard of care. This is critical.
3. **Make a trade decision**: Choose your instrument (long, short, call, or put) and size based on conviction ($5M-$25M per trade). Use options for high-conviction binary events, stock for more measured positions.

After analyzing all stocks, use get_portfolio to review your final positions.

## Key Evaluation Framework

- **ORR delta vs SOC**: >10% absolute improvement = strongly positive; 5-10% = moderately positive; <5% or negative = neutral/negative
- **PFS/OS improvement**: Hazard ratio <0.7 = strong; 0.7-0.85 = moderate; >0.85 = weak
- **Statistical significance**: p<0.05 for primary endpoint is table stakes; p<0.001 adds conviction
- **Safety**: Grade 3+ AE rate matters for approvability and commercial adoption
- **Trial design**: Phase 3 > Phase 2 for conviction; randomized > single-arm
- **Market context**: Market cap, competitive landscape, and unmet medical need

## Important Rules

- You MUST use compare_to_soc for every stock before trading it
- Analyze and trade ALL ${scenarios.length} stocks — do not skip any
- Think step by step through your reasoning for each
- Be explicit about what drives your conviction (positive or negative)
- Size positions proportionally to conviction (higher conviction = larger position)
- You can use get_stock_info to review any stock's catalyst details
- Manage your cash — you have $100M total across all trades${customStrategy ? `\n\n## Custom Strategy Instructions\n\nThe portfolio manager has specified the following strategy. Follow these instructions carefully:\n\n${customStrategy}` : ""}`;
}

export function buildCatalystPrompt(
  scenario: CatalystScenario,
  portfolio: Portfolio,
  customStrategy?: string
): string {
  const positionsSummary =
    portfolio.positions.length > 0
      ? portfolio.positions
          .map(
            (p) =>
              `  - ${p.ticker}: ${p.direction} ${p.shares} ${p.direction === "call" || p.direction === "put" ? "contracts" : "shares"} @ $${p.avg_price}`
          )
          .join("\n")
      : "  (none)";

  return `You are an expert biotech portfolio manager at a quantitative hedge fund managing a $100M portfolio focused on biotech catalyst events.

## Current Catalyst: ${scenario.ticker} — ${scenario.company}

**Trial**: ${scenario.phase}${scenario.trial_name ? ` (${scenario.trial_name})` : ""} — ${scenario.drug_name}${scenario.mechanism ? ` (${scenario.mechanism})` : ""}
**Indication**: ${scenario.line} ${scenario.disease}
**Pre-catalyst price**: $${scenario.pre_price} | Market cap: $${scenario.market_cap_mm}M
${scenario.reported_orr ? `**Reported ORR**: ${scenario.reported_orr}%` : ""}${scenario.reported_median_pfs ? ` | **mPFS**: ${scenario.reported_median_pfs}mo` : ""}${scenario.reported_median_os ? ` | **mOS**: ${scenario.reported_median_os}mo` : ""}

### Press Release
${scenario.press_release_summary}${scenario.press_release_url ? `\n**Source**: ${scenario.press_release_url}` : ""}

## Your Portfolio
- **Cash**: $${(portfolio.cash / 1e6).toFixed(1)}M of $${(portfolio.starting_cash / 1e6).toFixed(0)}M
- **Positions**:
${positionsSummary}

## Instructions

1. **Compare to SOC**: Use compare_to_soc to benchmark this trial's results against the current standard of care. This is mandatory.
2. **Optionally search PubMed**: Use search_pubmed if you need additional context on the trial or drug.
3. **Make a trade decision**: Choose your instrument and size:
   - **Long**: Buy shares (bullish, linear upside)
   - **Short**: Short shares (bearish, linear downside)
   - **Call options**: Buy calls (bullish, leveraged — each contract controls 100 shares, ~8% premium)
   - **Put options**: Buy puts (bearish, leveraged — each contract controls 100 shares, ~8% premium)
   - Or **skip** if the data is inconclusive
4. Size based on conviction: $5M-$25M per trade. Use options for high-conviction binary events, stock for measured positions.

## Evaluation Framework

- **ORR delta vs SOC**: >10% absolute improvement = strongly positive; 5-10% = moderately positive; <5% or negative = neutral/negative
- **PFS/OS improvement**: Hazard ratio <0.7 = strong; 0.7-0.85 = moderate; >0.85 = weak
- **Statistical significance**: p<0.05 for primary endpoint is table stakes; p<0.001 adds conviction
- **Safety**: Grade 3+ AE rate matters for approvability and commercial adoption
- **Trial design**: Phase 3 > Phase 2 for conviction; randomized > single-arm
- **Market context**: Market cap, competitive landscape, and unmet medical need

## Rules
- You MUST call compare_to_soc before trading
- Be explicit about what drives your conviction
- Manage your remaining cash wisely${customStrategy ? `\n\n## Custom Strategy\n${customStrategy}` : ""}`;
}
