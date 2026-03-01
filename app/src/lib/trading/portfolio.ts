import { Portfolio, Trade, TradeDirection, Position } from "../agent/types";

const STARTING_CASH = 100_000_000;

export function createPortfolio(): Portfolio {
  return {
    cash: STARTING_CASH,
    starting_cash: STARTING_CASH,
    positions: [],
    trades: [],
    total_pnl: 0,
    total_value: STARTING_CASH,
  };
}

/**
 * Estimate option premium as a percentage of the stock price.
 * Simplified model for the simulation — roughly ATM option pricing.
 * Premium = stock_price * implied_vol_factor
 * We use ~8% for ATM options (typical for biotech catalyst events with high IV).
 */
function estimatePremium(stockPrice: number): number {
  return +(stockPrice * 0.08).toFixed(2);
}

export function executeTrade(
  portfolio: Portfolio,
  params: {
    scenario_id: string;
    ticker: string;
    direction: TradeDirection;
    notional: number;
    price: number; // current stock price
    reasoning: string;
    strike?: number; // for options, defaults to ATM (current price)
  }
): { portfolio: Portfolio; trade: Trade } {
  const { scenario_id, ticker, direction, notional, price, reasoning } = params;

  if (notional <= 0) throw new Error("Notional must be positive");
  if (notional > portfolio.cash)
    throw new Error(
      `Insufficient cash: have $${portfolio.cash.toLocaleString()}, need $${notional.toLocaleString()}`
    );
  if (price <= 0) throw new Error("Price must be positive");

  const isOption = direction === "call" || direction === "put";
  const strike = isOption ? (params.strike ?? price) : null;

  let shares: number; // shares for stock, contracts for options
  let actualNotional: number;
  let tradePrice: number; // per-share price or per-contract premium

  if (isOption) {
    // Options: each contract controls 100 shares
    // Cost = contracts * premium_per_share * 100
    const premium = estimatePremium(price);
    const contracts = Math.floor(notional / (premium * 100));
    if (contracts <= 0) throw new Error("Notional too small for even 1 option contract");
    actualNotional = contracts * premium * 100;
    shares = contracts;
    tradePrice = premium;
  } else {
    // Stock: buy/short shares
    shares = Math.floor(notional / price);
    actualNotional = shares * price;
    tradePrice = price;
  }

  const trade: Trade = {
    id: `T-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    scenario_id,
    ticker,
    direction,
    shares,
    price: tradePrice,
    strike,
    notional: actualNotional,
    reasoning,
    timestamp: Date.now(),
  };

  const newCash = portfolio.cash - actualNotional;

  // Update or create position (keyed by ticker + direction for options)
  const posKey = `${ticker}-${direction}`;
  const existingIdx = portfolio.positions.findIndex(
    (p) => `${p.ticker}-${p.direction}` === posKey
  );
  const newPositions = [...portfolio.positions];

  if (existingIdx >= 0) {
    const existing = newPositions[existingIdx];
    const totalShares = existing.shares + shares;
    const avgPrice =
      (existing.avg_price * existing.shares + tradePrice * shares) / totalShares;
    newPositions[existingIdx] = {
      ...existing,
      shares: totalShares,
      avg_price: avgPrice,
      strike: strike ?? existing.strike,
    };
  } else {
    newPositions.push({
      ticker,
      direction,
      shares,
      avg_price: tradePrice,
      strike,
      current_price: price,
      pnl: 0,
    });
  }

  const newPortfolio: Portfolio = {
    ...portfolio,
    cash: newCash,
    positions: newPositions,
    trades: [...portfolio.trades, trade],
    total_pnl: portfolio.total_pnl,
    total_value:
      newCash +
      newPositions.reduce((s, p) => {
        if (p.direction === "call" || p.direction === "put") {
          // Options valued at premium paid (mark-to-market at entry)
          return s + p.shares * p.avg_price * 100;
        }
        return s + p.shares * p.current_price;
      }, 0),
  };

  return { portfolio: newPortfolio, trade };
}

export function settlePortfolio(
  portfolio: Portfolio,
  priceMap: Record<string, number>
): Portfolio {
  const settledPositions: Position[] = portfolio.positions.map((pos) => {
    const postPrice = priceMap[pos.ticker] ?? pos.current_price;
    let rawPnl: number;

    switch (pos.direction) {
      case "long":
        // Profit = (post - entry) * shares
        rawPnl = (postPrice - pos.avg_price) * pos.shares;
        break;
      case "short":
        // Profit = (entry - post) * shares
        rawPnl = (pos.avg_price - postPrice) * pos.shares;
        break;
      case "call": {
        // Call payoff = max(0, post - strike) * contracts * 100 - premium_paid
        const strike = pos.strike ?? pos.avg_price;
        const callIntrinsic = Math.max(0, postPrice - strike);
        rawPnl = callIntrinsic * pos.shares * 100 - pos.avg_price * pos.shares * 100;
        break;
      }
      case "put": {
        // Put payoff = max(0, strike - post) * contracts * 100 - premium_paid
        const strike = pos.strike ?? pos.avg_price;
        const putIntrinsic = Math.max(0, strike - postPrice);
        rawPnl = putIntrinsic * pos.shares * 100 - pos.avg_price * pos.shares * 100;
        break;
      }
    }

    return { ...pos, current_price: postPrice, pnl: rawPnl };
  });

  const totalPnl = settledPositions.reduce((s, p) => s + p.pnl, 0);

  // Settled value = cash + value of all positions after settlement
  const positionsValue = settledPositions.reduce((s, p) => {
    if (p.direction === "call" || p.direction === "put") {
      // Option value after settlement = intrinsic value
      const strike = p.strike ?? 0;
      const intrinsic =
        p.direction === "call"
          ? Math.max(0, p.current_price - strike)
          : Math.max(0, strike - p.current_price);
      return s + intrinsic * p.shares * 100;
    }
    return s + p.shares * p.current_price;
  }, 0);

  return {
    ...portfolio,
    positions: settledPositions,
    total_pnl: totalPnl,
    total_value: portfolio.cash + positionsValue,
  };
}

/**
 * Mark-to-market: update stock positions with current prices.
 * Options stay at cost basis (no IV/Greeks data to price mid-flight).
 * Returns a new Portfolio with updated values.
 */
export function markToMarket(
  portfolio: Portfolio,
  priceMap: Record<string, number>
): Portfolio {
  const updatedPositions: Position[] = portfolio.positions.map((pos) => {
    const price = priceMap[pos.ticker];
    if (price == null) return pos;

    const isOption = pos.direction === "call" || pos.direction === "put";
    if (isOption) return pos; // leave options at cost basis

    const unrealizedPnl =
      pos.direction === "long"
        ? (price - pos.avg_price) * pos.shares
        : (pos.avg_price - price) * pos.shares;

    return { ...pos, current_price: price, pnl: unrealizedPnl };
  });

  const positionsValue = updatedPositions.reduce((s, p) => {
    if (p.direction === "call" || p.direction === "put") {
      return s + p.shares * p.avg_price * 100;
    }
    return s + p.shares * p.current_price;
  }, 0);

  const totalPnl = updatedPositions.reduce((s, p) => s + p.pnl, 0);

  return {
    ...portfolio,
    positions: updatedPositions,
    total_pnl: totalPnl,
    total_value: portfolio.cash + positionsValue,
  };
}

export function calculateReward(portfolio: Portfolio): number {
  return (
    ((portfolio.total_value - portfolio.starting_cash) / portfolio.starting_cash) * 100
  );
}
