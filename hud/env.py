"""HUD RL environment for the Bloom Bio Trading Arena."""

from __future__ import annotations

import json
from dataclasses import asdict
from typing import Any

from hud import Environment

from .data import compare_to_soc, load_scenarios, search_pubmed
from .portfolio import (
    calculate_reward,
    create_portfolio,
    execute_trade,
    normalize_reward,
    settle_portfolio,
)
from .prompt import build_system_prompt
from .types import CatalystScenario, Portfolio

env = Environment("bloom-bio-trading-arena")


# ── Arena State ───────────────────────────────────────────────────────

class ArenaState:
    """Mutable per-run state: portfolio + active scenarios."""

    def __init__(self, scenarios: list[CatalystScenario]) -> None:
        self.portfolio: Portfolio = create_portfolio()
        self.scenarios = scenarios

    def find_scenario(self, ticker: str) -> CatalystScenario | None:
        return next((s for s in self.scenarios if s.ticker == ticker), None)


_state: ArenaState | None = None


def _get_state() -> ArenaState:
    assert _state is not None, "Arena state not initialised — run a scenario first"
    return _state


# ── Tools ─────────────────────────────────────────────────────────────

@env.tool()
def tool_compare_to_soc(
    disease: str,
    line: str,
    reported_orr: float | None = None,
    reported_pfs: float | None = None,
    reported_os: float | None = None,
) -> str:
    """Compare a drug's reported clinical trial results against standard-of-care benchmarks."""
    result = compare_to_soc(
        disease=disease,
        line=line,
        reported_orr=reported_orr,
        reported_pfs=reported_pfs,
        reported_os=reported_os,
    )
    return json.dumps(result)


@env.tool()
def tool_search_pubmed(query: str, max_results: int = 5) -> str:
    """Search PubMed for publications related to the clinical trials in this arena. You can search by ticker, disease, drug name, or free-text query. Returns real PubMed articles with titles, PMIDs, abstracts, and DOIs."""
    state = _get_state()
    # Use earliest catalyst date as cutoff
    cutoff = min(s.catalyst_date for s in state.scenarios)
    result = search_pubmed(
        query=query,
        max_results=max_results,
        before_date=cutoff,
        scenarios=state.scenarios,
    )
    return json.dumps(result)


@env.tool()
def tool_execute_trade(
    ticker: str,
    direction: str,
    notional: float,
    reasoning: str,
    strike: float | None = None,
) -> str:
    """Execute a stock or options trade (long, short, call, or put)."""
    state = _get_state()
    scenario = state.find_scenario(ticker)
    if not scenario:
        tickers = [s.ticker for s in state.scenarios]
        return json.dumps({"error": f"Unknown ticker: {ticker}. Available: {', '.join(tickers)}"})

    try:
        new_portfolio, trade = execute_trade(
            state.portfolio,
            scenario_id=scenario.id,
            ticker=ticker,
            direction=direction,  # type: ignore[arg-type]
            notional=notional,
            price=scenario.pre_price,
            reasoning=reasoning,
            strike=strike,
        )
    except (ValueError, Exception) as exc:
        return json.dumps({"error": str(exc)})

    state.portfolio = new_portfolio

    is_option = direction in ("call", "put")
    trade_info: dict[str, Any] = {
        "id": trade.id,
        "ticker": trade.ticker,
        "direction": trade.direction,
        "shares": trade.shares,
        "price": trade.price,
        "strike": trade.strike,
        "notional": trade.notional,
    }
    if is_option:
        trade_info.update(
            contracts=trade.shares,
            premium_per_share=trade.price,
            controlling_shares=trade.shares * 100,
        )

    return json.dumps({
        "status": "executed",
        "trade": trade_info,
        "portfolio_summary": {
            "cash": new_portfolio.cash,
            "num_positions": len(new_portfolio.positions),
            "total_value": new_portfolio.total_value,
        },
    })


@env.tool()
def tool_get_portfolio() -> str:
    """Get current portfolio state including cash, positions, and P&L."""
    state = _get_state()
    p = state.portfolio
    return json.dumps({
        "cash": p.cash,
        "starting_cash": p.starting_cash,
        "positions": [
            {
                "ticker": pos.ticker,
                "direction": pos.direction,
                "shares": pos.shares,
                "avg_price": pos.avg_price,
                "current_price": pos.current_price,
                "pnl": pos.pnl,
            }
            for pos in p.positions
        ],
        "total_trades": len(p.trades),
        "total_pnl": p.total_pnl,
        "total_value": p.total_value,
    })


@env.tool()
def tool_get_stock_info(ticker: str) -> str:
    """Get pre-catalyst stock price and company fundamentals for a ticker. Does NOT include catalyst results."""
    state = _get_state()
    scenario = state.find_scenario(ticker)
    if not scenario:
        available = [{"ticker": s.ticker, "company": s.company} for s in state.scenarios]
        return json.dumps({"error": f"Unknown ticker: {ticker}", "available_tickers": available})

    return json.dumps({
        "ticker": scenario.ticker,
        "company": scenario.company,
        "current_price": scenario.pre_price,
        "market_cap_mm": scenario.market_cap_mm,
        "disease": scenario.disease,
        "line": scenario.line,
        "mechanism": scenario.mechanism,
    })


# ── Scenario helpers ──────────────────────────────────────────────────

def _run_scenario(scenarios: list[CatalystScenario]):
    """Generator: yield system prompt, receive nothing, yield reward."""
    global _state
    _state = ArenaState(scenarios)

    prompt = build_system_prompt(scenarios)
    yield prompt

    # After the agent finishes, settle and score
    price_map = {s.ticker: s.post_price for s in scenarios}
    _state.portfolio = settle_portfolio(_state.portfolio, price_map)
    raw = calculate_reward(_state.portfolio)
    reward = normalize_reward(raw)
    yield reward


# ── Scenarios ─────────────────────────────────────────────────────────

ALL_SCENARIOS = load_scenarios()

# Difficulty-based scenario sets
_EASY = [s for s in ALL_SCENARIOS if s.difficulty == "easy"]
_MEDIUM = [s for s in ALL_SCENARIOS if s.difficulty == "medium"]
_HARD = [s for s in ALL_SCENARIOS if s.difficulty == "hard"]


@env.scenario()
def all_stocks():
    """Full 10-stock arena with all difficulty levels."""
    yield from _run_scenario(ALL_SCENARIOS)


@env.scenario()
def easy_stocks():
    """5 easy-difficulty stocks."""
    yield from _run_scenario(_EASY)


@env.scenario()
def medium_stocks():
    """4 medium-difficulty stocks."""
    yield from _run_scenario(_MEDIUM)


@env.scenario()
def hard_stocks():
    """1 hard-difficulty stock."""
    yield from _run_scenario(_HARD)


# Per-stock scenarios (dynamically registered)
def _make_stock_scenario(scenario: CatalystScenario):
    def _scenario():
        yield from _run_scenario([scenario])
    _scenario.__name__ = f"stock_{scenario.ticker}"
    _scenario.__doc__ = f"Single-stock scenario: {scenario.ticker} ({scenario.company})"
    return _scenario


for _s in ALL_SCENARIOS:
    env.scenario()(_make_stock_scenario(_s))
