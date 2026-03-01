"""Type definitions for the Bloom Bio Trading Arena."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

TradeDirection = Literal["long", "short", "call", "put"]
Difficulty = Literal["easy", "medium", "hard"]


@dataclass
class CatalystScenario:
    id: str
    ticker: str
    company: str
    disease: str
    line: str
    phase: str
    trial_name: str
    drug_name: str
    mechanism: str
    reported_orr: float
    reported_median_pfs: float | None
    reported_median_os: float | None
    pre_price: float
    post_price: float  # hidden from agent, used for reward
    market_cap_mm: float
    catalyst_date: str
    press_release_summary: str
    difficulty: Difficulty


@dataclass
class Trade:
    id: str
    scenario_id: str
    ticker: str
    direction: TradeDirection
    shares: int  # shares for stock, contracts for options
    price: float  # stock price for stock trades, premium per contract for options
    strike: float | None  # strike price for options, None for stock trades
    notional: float  # total cost
    reasoning: str
    timestamp: float


@dataclass
class Position:
    ticker: str
    direction: TradeDirection
    shares: int
    avg_price: float
    strike: float | None
    current_price: float
    pnl: float = 0.0


@dataclass
class Portfolio:
    cash: float
    starting_cash: float
    positions: list[Position] = field(default_factory=list)
    trades: list[Trade] = field(default_factory=list)
    total_pnl: float = 0.0
    total_value: float = 0.0
