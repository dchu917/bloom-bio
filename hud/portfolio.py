"""Portfolio engine for the Bloom Bio Trading Arena."""

from __future__ import annotations

import math
import time
import random
import string
from dataclasses import replace

from .types import Portfolio, Position, Trade, TradeDirection

STARTING_CASH = 100_000_000


def create_portfolio() -> Portfolio:
    return Portfolio(
        cash=STARTING_CASH,
        starting_cash=STARTING_CASH,
        positions=[],
        trades=[],
        total_pnl=0.0,
        total_value=STARTING_CASH,
    )


def estimate_premium(stock_price: float) -> float:
    """~8% ATM premium for biotech catalyst options with high IV."""
    return round(stock_price * 0.08, 2)


def _gen_trade_id() -> str:
    suffix = "".join(random.choices(string.ascii_lowercase + string.digits, k=4))
    return f"T-{int(time.time() * 1000)}-{suffix}"


def execute_trade(
    portfolio: Portfolio,
    *,
    scenario_id: str,
    ticker: str,
    direction: TradeDirection,
    notional: float,
    price: float,
    reasoning: str,
    strike: float | None = None,
) -> tuple[Portfolio, Trade]:
    if notional <= 0:
        raise ValueError("Notional must be positive")
    if notional > portfolio.cash:
        raise ValueError(
            f"Insufficient cash: have ${portfolio.cash:,.0f}, need ${notional:,.0f}"
        )
    if price <= 0:
        raise ValueError("Price must be positive")

    is_option = direction in ("call", "put")
    effective_strike = strike if is_option else None
    if is_option and effective_strike is None:
        effective_strike = price

    if is_option:
        premium = estimate_premium(price)
        contracts = int(notional // (premium * 100))
        if contracts <= 0:
            raise ValueError("Notional too small for even 1 option contract")
        actual_notional = contracts * premium * 100
        shares = contracts
        trade_price = premium
    else:
        shares = int(notional // price)
        actual_notional = shares * price
        trade_price = price

    trade = Trade(
        id=_gen_trade_id(),
        scenario_id=scenario_id,
        ticker=ticker,
        direction=direction,
        shares=shares,
        price=trade_price,
        strike=effective_strike,
        notional=actual_notional,
        reasoning=reasoning,
        timestamp=time.time(),
    )

    new_cash = portfolio.cash - actual_notional

    # Update or create position
    pos_key = f"{ticker}-{direction}"
    new_positions = list(portfolio.positions)
    existing_idx = next(
        (
            i
            for i, p in enumerate(new_positions)
            if f"{p.ticker}-{p.direction}" == pos_key
        ),
        None,
    )

    if existing_idx is not None:
        existing = new_positions[existing_idx]
        total_shares = existing.shares + shares
        avg = (existing.avg_price * existing.shares + trade_price * shares) / total_shares
        new_positions[existing_idx] = replace(
            existing,
            shares=total_shares,
            avg_price=avg,
            strike=effective_strike if effective_strike is not None else existing.strike,
        )
    else:
        new_positions.append(
            Position(
                ticker=ticker,
                direction=direction,
                shares=shares,
                avg_price=trade_price,
                strike=effective_strike,
                current_price=price,
                pnl=0.0,
            )
        )

    positions_value = sum(
        (p.shares * p.avg_price * 100 if p.direction in ("call", "put") else p.shares * p.current_price)
        for p in new_positions
    )

    new_portfolio = Portfolio(
        cash=new_cash,
        starting_cash=portfolio.starting_cash,
        positions=new_positions,
        trades=[*portfolio.trades, trade],
        total_pnl=portfolio.total_pnl,
        total_value=new_cash + positions_value,
    )

    return new_portfolio, trade


def settle_portfolio(
    portfolio: Portfolio,
    price_map: dict[str, float],
) -> Portfolio:
    settled: list[Position] = []
    for pos in portfolio.positions:
        post_price = price_map.get(pos.ticker, pos.current_price)

        if pos.direction == "long":
            raw_pnl = (post_price - pos.avg_price) * pos.shares
        elif pos.direction == "short":
            raw_pnl = (pos.avg_price - post_price) * pos.shares
        elif pos.direction == "call":
            s = pos.strike if pos.strike is not None else pos.avg_price
            intrinsic = max(0.0, post_price - s)
            raw_pnl = intrinsic * pos.shares * 100 - pos.avg_price * pos.shares * 100
        else:  # put
            s = pos.strike if pos.strike is not None else pos.avg_price
            intrinsic = max(0.0, s - post_price)
            raw_pnl = intrinsic * pos.shares * 100 - pos.avg_price * pos.shares * 100

        settled.append(replace(pos, current_price=post_price, pnl=raw_pnl))

    total_pnl = sum(p.pnl for p in settled)

    positions_value = 0.0
    for p in settled:
        if p.direction in ("call", "put"):
            s = p.strike if p.strike is not None else 0
            intrinsic = (
                max(0.0, p.current_price - s)
                if p.direction == "call"
                else max(0.0, s - p.current_price)
            )
            positions_value += intrinsic * p.shares * 100
        else:
            positions_value += p.shares * p.current_price

    return Portfolio(
        cash=portfolio.cash,
        starting_cash=portfolio.starting_cash,
        positions=settled,
        trades=portfolio.trades,
        total_pnl=total_pnl,
        total_value=portfolio.cash + positions_value,
    )


def calculate_reward(portfolio: Portfolio) -> float:
    """Raw percentage return."""
    return ((portfolio.total_value - portfolio.starting_cash) / portfolio.starting_cash) * 100


def normalize_reward(raw_pct: float) -> float:
    """Sigmoid mapping of percentage return to 0.0–1.0.

    0% → 0.5, +50% → ~0.88, -50% → ~0.12
    """
    return 1.0 / (1.0 + math.exp(-raw_pct / 25))
