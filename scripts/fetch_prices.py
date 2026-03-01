#!/usr/bin/env python3
"""Fetch historical stock prices for all BTA tickers using yfinance.

For each ticker, fetches daily OHLCV data covering 60 calendar days before
and after each catalyst date window. Saves per-ticker CSV files and a
combined JSON index.
"""

import json
import time
import sys
from datetime import datetime, timedelta
from pathlib import Path

import yfinance as yf

DATA_DIR = Path(__file__).parent.parent / "app" / "public" / "data"
PRICES_DIR = DATA_DIR / "prices"
PRICES_DIR.mkdir(exist_ok=True)

BUFFER_DAYS = 60  # calendar days before/after catalyst


def main():
    # Load all scenarios to get ticker -> date windows
    with open(DATA_DIR / "bta_scenarios.json") as f:
        scenarios = json.load(f)

    # Build ticker -> (earliest_start, latest_end)
    ticker_windows: dict[str, dict] = {}
    for s in scenarios:
        t = s["ticker"]
        d = datetime.strptime(s["catalyst_date"], "%Y-%m-%d")
        start = d - timedelta(days=BUFFER_DAYS)
        end = d + timedelta(days=BUFFER_DAYS)
        if t not in ticker_windows:
            ticker_windows[t] = {"start": start, "end": end, "dates": [s["catalyst_date"]]}
        else:
            ticker_windows[t]["start"] = min(ticker_windows[t]["start"], start)
            ticker_windows[t]["end"] = max(ticker_windows[t]["end"], end)
            ticker_windows[t]["dates"].append(s["catalyst_date"])

    tickers = sorted(ticker_windows.keys())
    print(f"Fetching prices for {len(tickers)} unique tickers")
    print(f"Date range: {min(w['start'] for w in ticker_windows.values()).date()} to "
          f"{max(w['end'] for w in ticker_windows.values()).date()}")

    # Track results
    success = []
    failed = []
    index = {}

    for i, ticker in enumerate(tickers):
        window = ticker_windows[ticker]
        start_str = window["start"].strftime("%Y-%m-%d")
        end_str = window["end"].strftime("%Y-%m-%d")

        print(f"[{i+1}/{len(tickers)}] {ticker}: {start_str} to {end_str} ...", end=" ", flush=True)

        try:
            df = yf.download(
                ticker,
                start=start_str,
                end=end_str,
                auto_adjust=True,
                progress=False,
            )

            if df.empty:
                print("NO DATA")
                failed.append(ticker)
                continue

            # Flatten multi-level columns if present
            if hasattr(df.columns, 'levels') and len(df.columns.levels) > 1:
                df.columns = df.columns.get_level_values(0)

            # Save CSV
            csv_path = PRICES_DIR / f"{ticker}.csv"
            df.to_csv(csv_path)

            trading_days = len(df)
            date_range = f"{df.index[0].strftime('%Y-%m-%d')} to {df.index[-1].strftime('%Y-%m-%d')}"
            print(f"{trading_days} days ({date_range})")

            success.append(ticker)
            index[ticker] = {
                "file": f"{ticker}.csv",
                "trading_days": trading_days,
                "start": df.index[0].strftime("%Y-%m-%d"),
                "end": df.index[-1].strftime("%Y-%m-%d"),
                "catalyst_dates": window["dates"],
            }

        except Exception as e:
            print(f"ERROR: {e}")
            failed.append(ticker)

        # Polite delay
        time.sleep(0.3)

    # Save index
    with open(PRICES_DIR / "index.json", "w") as f:
        json.dump(index, f, indent=2)

    print(f"\n{'='*60}")
    print(f"Success: {len(success)} tickers")
    print(f"Failed:  {len(failed)} tickers")
    if failed:
        print(f"Failed tickers: {', '.join(failed)}")


if __name__ == "__main__":
    main()
