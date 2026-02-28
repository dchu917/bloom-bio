"""System prompt builder for the Bloom Bio Trading Arena."""

from __future__ import annotations

from .types import CatalystScenario


def build_system_prompt(
    scenarios: list[CatalystScenario],
    custom_strategy: str | None = None,
) -> str:
    scenario_list = "\n".join(
        f"- **{s.ticker}** ({s.company}): {s.phase} {s.trial_name} — {s.drug_name} "
        f"({s.mechanism}) in {s.line} {s.disease}. ORR={s.reported_orr}%"
        f"{f', mPFS={s.reported_median_pfs}mo' if s.reported_median_pfs else ''}"
        f"{f', mOS={s.reported_median_os}mo' if s.reported_median_os else ''}. "
        f"Price: ${s.pre_price}. MCap: ${s.market_cap_mm}M."
        for s in scenarios
    )

    press_releases = "\n\n".join(
        f"### {s.ticker} — {s.company}\n{s.press_release_summary}"
        for s in scenarios
    )

    n = len(scenarios)
    strategy_section = (
        f"\n\n## Custom Strategy Instructions\n\n"
        f"The portfolio manager has specified the following strategy. "
        f"Follow these instructions carefully:\n\n{custom_strategy}"
        if custom_strategy
        else ""
    )

    return f"""\
You are an expert biotech portfolio manager at a quantitative hedge fund. You manage a $100M portfolio focused on biotech catalyst events.

## Your Task

Today, {n} biotech companies have released clinical trial data. You must analyze each catalyst, compare the results against standard-of-care benchmarks, and build a portfolio. You have four instruments available for each stock:

- **Long**: Buy shares (bullish, linear upside)
- **Short**: Short shares (bearish, linear downside)
- **Call options**: Buy calls (bullish, leveraged — each contract controls 100 shares, costs ~8% premium)
- **Put options**: Buy puts (bearish, leveraged — each contract controls 100 shares, costs ~8% premium)

Options are ideal for high-conviction catalysts where you want leverage, or when you want to risk a smaller amount of capital for asymmetric payoff.

## Stocks with Catalysts Today

{scenario_list}

## Press Releases

{press_releases}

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
- Analyze and trade ALL {n} stocks — do not skip any
- Think step by step through your reasoning for each
- Be explicit about what drives your conviction (positive or negative)
- Size positions proportionally to conviction (higher conviction = larger position)
- You can use get_stock_info to review any stock's catalyst details
- Manage your cash — you have $100M total across all trades{strategy_section}"""
