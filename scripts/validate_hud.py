#!/usr/bin/env python3
"""Comprehensive validation of the HUD Python environment against the TypeScript implementation."""

from __future__ import annotations

import math
import sys
import traceback
from typing import Any

# Add project root so we can import the hud package
sys.path.insert(0, "/Users/davidchu/Desktop/projects/web-agents-hack")

passed = 0
failed = 0


def test(name: str, condition: bool, detail: str = "") -> None:
    global passed, failed
    if condition:
        passed += 1
        print(f"  PASS  {name}")
    else:
        failed += 1
        msg = f"  FAIL  {name}"
        if detail:
            msg += f"  --  {detail}"
        print(msg)


def section(title: str) -> None:
    print(f"\n{'=' * 70}")
    print(f"  {title}")
    print(f"{'=' * 70}")


# ============================================================
# 1. types.py
# ============================================================
section("1. types.py  -  Dataclass instantiation and fields")

try:
    from hud.types import CatalystScenario, Trade, Position, Portfolio

    # CatalystScenario
    cs = CatalystScenario(
        id="TEST-001", ticker="TEST", company="TestCo", disease="NSCLC",
        line="2L", phase="Phase 3", trial_name="T-301", drug_name="testmab",
        mechanism="PD-1", reported_orr=42.5, reported_median_pfs=7.8,
        reported_median_os=None, pre_price=50.0, post_price=75.0,
        market_cap_mm=3200, catalyst_date="2026-03-01",
        press_release_summary="Test summary", difficulty="easy",
    )
    test("CatalystScenario instantiation", True)
    test("CatalystScenario.ticker", cs.ticker == "TEST")
    test("CatalystScenario.reported_orr", cs.reported_orr == 42.5)
    test("CatalystScenario.reported_median_os is None", cs.reported_median_os is None)
    test("CatalystScenario.difficulty", cs.difficulty == "easy")

    expected_cs_fields = {
        "id", "ticker", "company", "disease", "line", "phase", "trial_name",
        "drug_name", "mechanism", "reported_orr", "reported_median_pfs",
        "reported_median_os", "pre_price", "post_price", "market_cap_mm",
        "catalyst_date", "press_release_summary", "difficulty",
    }
    actual_cs_fields = {f.name for f in cs.__dataclass_fields__.values()}
    test("CatalystScenario has all expected fields",
         expected_cs_fields == actual_cs_fields,
         f"missing={expected_cs_fields - actual_cs_fields}, extra={actual_cs_fields - expected_cs_fields}")

    # Trade
    tr = Trade(
        id="T-001", scenario_id="ONCO-001", ticker="TEST", direction="long",
        shares=100, price=50.0, strike=None, notional=5000.0,
        reasoning="Test", timestamp=1234567890.0,
    )
    test("Trade instantiation", True)
    test("Trade.shares", tr.shares == 100)
    test("Trade.strike is None for stock trade", tr.strike is None)

    expected_trade_fields = {
        "id", "scenario_id", "ticker", "direction", "shares", "price",
        "strike", "notional", "reasoning", "timestamp",
    }
    actual_trade_fields = {f.name for f in tr.__dataclass_fields__.values()}
    test("Trade has all expected fields",
         expected_trade_fields == actual_trade_fields,
         f"missing={expected_trade_fields - actual_trade_fields}, extra={actual_trade_fields - expected_trade_fields}")

    # Position
    pos = Position(
        ticker="TEST", direction="long", shares=100, avg_price=50.0,
        strike=None, current_price=55.0, pnl=500.0,
    )
    test("Position instantiation", True)
    test("Position.pnl default", Position(ticker="T", direction="long", shares=1,
         avg_price=1.0, strike=None, current_price=1.0).pnl == 0.0)

    # Portfolio
    pf = Portfolio(cash=100_000_000, starting_cash=100_000_000)
    test("Portfolio instantiation with defaults", True)
    test("Portfolio.positions default is empty list", pf.positions == [])
    test("Portfolio.trades default is empty list", pf.trades == [])
    test("Portfolio.total_pnl default", pf.total_pnl == 0.0)
    test("Portfolio.total_value default", pf.total_value == 0.0)

except Exception as exc:
    failed += 1
    print(f"  FAIL  types.py import/instantiation: {exc}")
    traceback.print_exc()

# ============================================================
# 2. data.py - load_scenarios()
# ============================================================
section("2. data.py  -  load_scenarios()")

try:
    from hud.data import load_scenarios

    scenarios = load_scenarios()
    test("load_scenarios returns list", isinstance(scenarios, list))
    test("load_scenarios count = 10", len(scenarios) == 10,
         f"got {len(scenarios)}")

    s0 = scenarios[0]
    test("First scenario is CatalystScenario", isinstance(s0, CatalystScenario))
    test("First scenario has ticker", hasattr(s0, "ticker") and isinstance(s0.ticker, str) and len(s0.ticker) > 0)
    test("First scenario has company", hasattr(s0, "company") and isinstance(s0.company, str))
    test("First scenario has disease", hasattr(s0, "disease") and isinstance(s0.disease, str))
    test("First scenario has pre_price", hasattr(s0, "pre_price") and isinstance(s0.pre_price, (int, float)))
    test("First scenario has post_price", hasattr(s0, "post_price") and isinstance(s0.post_price, (int, float)))
    test("First scenario has catalyst_date", hasattr(s0, "catalyst_date") and isinstance(s0.catalyst_date, str))
    test("First scenario has press_release_summary", hasattr(s0, "press_release_summary") and len(s0.press_release_summary) > 0)
    test("First scenario has difficulty", s0.difficulty in ("easy", "medium", "hard"))
    test("First scenario has reported_orr", hasattr(s0, "reported_orr") and isinstance(s0.reported_orr, (int, float)))
    test("First scenario has phase", hasattr(s0, "phase") and isinstance(s0.phase, str))

    # Verify all scenarios have required fields
    all_have_fields = all(
        hasattr(s, "ticker") and hasattr(s, "pre_price") and hasattr(s, "post_price")
        for s in scenarios
    )
    test("All 10 scenarios have ticker, pre_price, post_price", all_have_fields)

    tickers = [s.ticker for s in scenarios]
    test("All tickers are unique", len(set(tickers)) == len(tickers), f"tickers={tickers}")

except Exception as exc:
    failed += 1
    print(f"  FAIL  load_scenarios: {exc}")
    traceback.print_exc()

# ============================================================
# 3. data.py - compare_to_soc()
# ============================================================
section("3. data.py  -  compare_to_soc()")

try:
    from hud.data import compare_to_soc, DISEASE_ALIASES, PRIMARY_ENDPOINTS

    # 3a. NSCLC 2L with reported_orr=35
    result = compare_to_soc("NSCLC", "2L", reported_orr=35)
    test("compare_to_soc returns dict", isinstance(result, dict))
    test("result has disease='NSCLC'", result.get("disease") == "NSCLC")
    test("result has line='2L'", result.get("line") == "2L")

    # soc_orr
    soc_orr = result.get("soc_orr")
    test("soc_orr is not None for NSCLC 2L", soc_orr is not None)
    test("soc_orr has 'value' field", soc_orr is not None and "value" in soc_orr)
    if soc_orr:
        test("soc_orr.value is 13 for NSCLC 2L", soc_orr["value"] == 13,
             f"got {soc_orr.get('value')}")
        expected_delta = round(35 - 13, 1)
        test("soc_orr.delta = 22.0", soc_orr.get("delta") == expected_delta,
             f"got {soc_orr.get('delta')}, expected {expected_delta}")
        test("soc_orr has description", "description" in soc_orr)
        test("soc_orr has confidence", "confidence" in soc_orr)
        test("soc_orr has reported=35", soc_orr.get("reported") == 35)

    # primary_endpoint
    pe = result.get("primary_endpoint")
    test("primary_endpoint exists", pe is not None)
    if pe:
        test("primary_endpoint has 'primary' field", "primary" in pe)
        test("primary_endpoint has 'secondary' field", "secondary" in pe)
        test("primary_endpoint has 'note' field", "note" in pe)
        test("NSCLC primary endpoint is OS", pe.get("primary") == "OS",
             f"got {pe.get('primary')}")

    # soc_pfs and soc_os (may or may not be present for NSCLC 2L)
    test("result has soc_pfs key", "soc_pfs" in result)
    test("result has soc_os key", "soc_os" in result)

    # 3b. Disease aliases
    result_pancreatic = compare_to_soc("Pancreatic", "1L", reported_orr=20)
    test("Pancreatic alias resolves (has soc_orr or primary_endpoint)",
         result_pancreatic.get("soc_orr") is not None or result_pancreatic.get("primary_endpoint") is not None)
    pe_pdac = result_pancreatic.get("primary_endpoint", {})
    test("Pancreatic -> PDAC primary endpoint is OS",
         pe_pdac.get("primary") == "OS", f"got {pe_pdac.get('primary')}")

    result_hn = compare_to_soc("Head and Neck", "1L", reported_orr=20)
    pe_hn = result_hn.get("primary_endpoint", {})
    test("Head and Neck -> HNSCC primary endpoint is OS",
         pe_hn.get("primary") == "OS", f"got {pe_hn.get('primary')}")

    result_tnbc = compare_to_soc("Breast (TNBC)", "2L+", reported_orr=30)
    pe_tnbc = result_tnbc.get("primary_endpoint", {})
    test("Breast (TNBC) -> Breast primary endpoint is PFS",
         pe_tnbc.get("primary") == "PFS", f"got {pe_tnbc.get('primary')}")

    # 3c. Verify alias map matches TypeScript
    ts_aliases = {
        "head and neck": "hnscc", "head & neck": "hnscc",
        "pancreatic": "pdac", "pancreas": "pdac",
        "breast (tnbc)": "breast", "tnbc": "breast",
        "triple-negative breast": "breast", "colorectal": "crc",
        "renal cell": "rcc", "hepatocellular": "hcc",
        "non-small cell lung": "nsclc", "small cell lung": "sclc",
        "diffuse large b-cell": "dlbcl", "urothelial": "bladder",
        "glioblastoma": "glioma", "neuroendocrine": "net",
        "skin cancer": "skincancer", "solid tumor": "solidtumor",
        "alzheimer's/cns": "solidtumor", "cardiovascular": "solidtumor",
    }
    test("DISEASE_ALIASES matches TypeScript",
         DISEASE_ALIASES == ts_aliases,
         f"diff keys: {set(DISEASE_ALIASES.keys()) ^ set(ts_aliases.keys())}")

    # 3d. Unknown disease -> warning
    result_unknown = compare_to_soc("FakeDisease123", "1L")
    test("Unknown disease returns warning",
         "warning" in result_unknown,
         f"keys: {list(result_unknown.keys())}")
    if "warning" in result_unknown:
        test("Warning mentions the disease name",
             "FakeDisease123" in result_unknown["warning"])

    # 3e. Verify PRIMARY_ENDPOINTS keys match TypeScript
    ts_pe_keys = {
        "nsclc", "sclc", "breast", "crc", "melanoma", "rcc", "hcc",
        "bladder", "ovarian", "pdac", "gastric", "dlbcl", "myeloma",
        "leukemia", "prostate", "glioma", "hnscc", "sarcoma", "lymphoma",
    }
    test("PRIMARY_ENDPOINTS keys match TypeScript",
         set(PRIMARY_ENDPOINTS.keys()) == ts_pe_keys,
         f"diff: {set(PRIMARY_ENDPOINTS.keys()) ^ ts_pe_keys}")

except Exception as exc:
    failed += 1
    print(f"  FAIL  compare_to_soc: {exc}")
    traceback.print_exc()

# ============================================================
# 4. data.py - search_pubmed()
# ============================================================
section("4. data.py  -  search_pubmed()")

try:
    from hud.data import search_pubmed

    # 4a. Basic search for NSCLC
    result = search_pubmed("NSCLC")
    test("search_pubmed returns dict", isinstance(result, dict))
    test("result has 'query'", result.get("query") == "NSCLC")
    test("result has 'total_results'", "total_results" in result)
    test("result has 'results' list", isinstance(result.get("results"), list))
    test("NSCLC search returns articles", result["total_results"] > 0,
         f"got {result['total_results']} results")

    if result["results"]:
        art = result["results"][0]
        test("Article has pmid", "pmid" in art and art["pmid"])
        test("Article has title", "title" in art and isinstance(art["title"], str))
        test("Article has authors", "authors" in art)
        test("Article has journal", "journal" in art)
        test("Article has pubmed_url", "pubmed_url" in art)
        test("pubmed_url format is correct",
             art["pubmed_url"].startswith("https://pubmed.ncbi.nlm.nih.gov/"))

    # 4b. Test with before_date cutoff
    result_cutoff = search_pubmed("NSCLC", before_date="2020-01-01")
    test("search_pubmed with before_date returns dict", isinstance(result_cutoff, dict))
    test("before_date result has cutoff_date", result_cutoff.get("cutoff_date") == "2020-01-01")
    test("before_date result has note", "note" in result_cutoff)

    # All articles should have year <= 2020 (conservative: same year included)
    if result_cutoff["results"]:
        all_before = all(
            a.get("year") is None or a["year"] <= 2020
            for a in result_cutoff["results"]
        )
        test("All articles respect before_date cutoff", all_before)

    # 4c. Test with scenarios parameter for ticker matching
    result_with_scenarios = search_pubmed("AXBIO", scenarios=scenarios)
    test("search_pubmed with scenarios returns dict", isinstance(result_with_scenarios, dict))
    # May or may not find articles depending on NCT IDs in data
    test("search_pubmed with scenarios has results key",
         "results" in result_with_scenarios)

    # 4d. Max results limiting
    result_limited = search_pubmed("NSCLC", max_results=2)
    test("max_results limits output",
         len(result_limited["results"]) <= 2,
         f"got {len(result_limited['results'])} results")

except Exception as exc:
    failed += 1
    print(f"  FAIL  search_pubmed: {exc}")
    traceback.print_exc()

# ============================================================
# 5. portfolio.py
# ============================================================
section("5. portfolio.py  -  Portfolio engine")

try:
    from hud.portfolio import (
        create_portfolio, execute_trade, estimate_premium,
        settle_portfolio, calculate_reward, normalize_reward,
        STARTING_CASH,
    )

    # 5a. create_portfolio
    pf = create_portfolio()
    test("create_portfolio returns Portfolio", isinstance(pf, Portfolio))
    test("Starting cash = $100M", pf.cash == 100_000_000)
    test("starting_cash = $100M", pf.starting_cash == 100_000_000)
    test("STARTING_CASH constant = 100_000_000", STARTING_CASH == 100_000_000)
    test("No initial positions", len(pf.positions) == 0)
    test("No initial trades", len(pf.trades) == 0)
    test("total_pnl = 0", pf.total_pnl == 0.0)
    test("total_value = $100M", pf.total_value == 100_000_000)

    # 5b. execute_trade long: $10M at $50/share
    pf = create_portfolio()
    pf2, trade = execute_trade(
        pf,
        scenario_id="ONCO-001", ticker="AXBIO", direction="long",
        notional=10_000_000, price=50.0, reasoning="Test long trade",
    )
    expected_shares = 10_000_000 // 50  # 200,000 shares
    expected_notional = expected_shares * 50  # $10,000,000
    test("Long trade: shares = 200,000", trade.shares == expected_shares,
         f"got {trade.shares}")
    test("Long trade: notional = $10M", trade.notional == expected_notional,
         f"got {trade.notional}")
    test("Long trade: cash deducted", pf2.cash == 100_000_000 - expected_notional,
         f"got {pf2.cash}")
    test("Long trade: 1 position", len(pf2.positions) == 1)
    test("Long trade: 1 trade record", len(pf2.trades) == 1)
    test("Long trade: direction is 'long'", trade.direction == "long")
    test("Long trade: price = $50", trade.price == 50.0)
    test("Long trade: strike is None", trade.strike is None)

    # 5c. execute_trade call option: $10M at stock price $50
    pf = create_portfolio()
    premium = estimate_premium(50.0)
    test("estimate_premium(50) = 4.0 (8% of 50)", premium == 4.0,
         f"got {premium}")

    pf3, trade_call = execute_trade(
        pf,
        scenario_id="ONCO-001", ticker="AXBIO", direction="call",
        notional=10_000_000, price=50.0, reasoning="Test call trade",
    )
    expected_contracts = 10_000_000 // (premium * 100)  # 10M / 400 = 25,000
    expected_call_notional = expected_contracts * premium * 100
    test("Call trade: contracts = 25,000", trade_call.shares == expected_contracts,
         f"got {trade_call.shares}")
    test("Call trade: premium = $4.00", trade_call.price == premium,
         f"got {trade_call.price}")
    test("Call trade: strike = stock price (ATM)", trade_call.strike == 50.0,
         f"got {trade_call.strike}")
    test("Call trade: notional = contracts * premium * 100",
         trade_call.notional == expected_call_notional,
         f"got {trade_call.notional}, expected {expected_call_notional}")
    test("Call trade: cash deducted correctly",
         pf3.cash == 100_000_000 - expected_call_notional,
         f"got {pf3.cash}")

    # Premium calculation parity: 8% of stock price
    for price in [10.0, 25.0, 47.5, 100.0, 235.67]:
        py_prem = estimate_premium(price)
        ts_prem = round(price * 0.08, 2)
        test(f"Premium parity at ${price}: Python={py_prem}, TS-equiv={ts_prem}",
             abs(py_prem - ts_prem) < 0.001)

    # 5d. execute_trade insufficient cash
    pf_small = Portfolio(cash=100, starting_cash=100_000_000)
    try:
        execute_trade(
            pf_small,
            scenario_id="ONCO-001", ticker="AXBIO", direction="long",
            notional=10_000_000, price=50.0, reasoning="Should fail",
        )
        test("Insufficient cash raises ValueError", False, "No exception raised")
    except ValueError as e:
        test("Insufficient cash raises ValueError", True)
        test("Error message mentions cash", "Insufficient cash" in str(e),
             f"got: {e}")

    # 5e. settle_portfolio: long profit
    pf = create_portfolio()
    pf, _ = execute_trade(
        pf, scenario_id="S1", ticker="ABC", direction="long",
        notional=10_000_000, price=50.0, reasoning="long",
    )
    settled = settle_portfolio(pf, {"ABC": 75.0})  # price up 50%
    pos_settled = settled.positions[0]
    expected_long_pnl = (75.0 - 50.0) * 200_000  # $5,000,000
    test("Settle long profit: PnL = $5M",
         abs(pos_settled.pnl - expected_long_pnl) < 0.01,
         f"got {pos_settled.pnl}, expected {expected_long_pnl}")
    test("Settle long: current_price updated to 75",
         pos_settled.current_price == 75.0)
    test("Settle long: total_pnl correct",
         abs(settled.total_pnl - expected_long_pnl) < 0.01)

    # 5f. settle_portfolio: short profit
    pf = create_portfolio()
    pf, _ = execute_trade(
        pf, scenario_id="S2", ticker="DEF", direction="short",
        notional=10_000_000, price=100.0, reasoning="short",
    )
    settled_short = settle_portfolio(pf, {"DEF": 80.0})  # price down 20%
    pos_short = settled_short.positions[0]
    shares_short = 10_000_000 // 100  # 100,000
    expected_short_pnl = (100.0 - 80.0) * shares_short  # $2,000,000
    test("Settle short profit: PnL = $2M",
         abs(pos_short.pnl - expected_short_pnl) < 0.01,
         f"got {pos_short.pnl}, expected {expected_short_pnl}")

    # 5g. settle_portfolio: call ITM
    pf = create_portfolio()
    pf, trade_c = execute_trade(
        pf, scenario_id="S3", ticker="GHI", direction="call",
        notional=10_000_000, price=50.0, reasoning="call ITM",
    )
    premium_c = estimate_premium(50.0)  # 4.0
    contracts_c = trade_c.shares  # 25,000
    settled_call = settle_portfolio(pf, {"GHI": 70.0})  # ITM: 70 - 50 = 20 intrinsic
    pos_call = settled_call.positions[0]
    # Call PnL = intrinsic * contracts * 100 - premium * contracts * 100
    intrinsic_call = max(0, 70.0 - 50.0)  # 20
    expected_call_pnl = intrinsic_call * contracts_c * 100 - premium_c * contracts_c * 100
    test("Settle call ITM: PnL correct",
         abs(pos_call.pnl - expected_call_pnl) < 0.01,
         f"got {pos_call.pnl}, expected {expected_call_pnl}")
    test("Settle call ITM: PnL is positive", pos_call.pnl > 0,
         f"PnL={pos_call.pnl}")

    # 5h. settle_portfolio: put OTM (stock went up, put worthless)
    pf = create_portfolio()
    pf, trade_p = execute_trade(
        pf, scenario_id="S4", ticker="JKL", direction="put",
        notional=10_000_000, price=50.0, reasoning="put OTM",
    )
    premium_p = estimate_premium(50.0)  # 4.0
    contracts_p = trade_p.shares
    settled_put = settle_portfolio(pf, {"JKL": 70.0})  # OTM: 50 - 70 < 0 -> intrinsic = 0
    pos_put = settled_put.positions[0]
    # Put PnL = max(0, strike - post) * contracts * 100 - premium * contracts * 100
    intrinsic_put = max(0, 50.0 - 70.0)  # 0
    expected_put_pnl = intrinsic_put * contracts_p * 100 - premium_p * contracts_p * 100
    test("Settle put OTM: PnL = total premium lost",
         abs(pos_put.pnl - expected_put_pnl) < 0.01,
         f"got {pos_put.pnl}, expected {expected_put_pnl}")
    test("Settle put OTM: PnL is negative", pos_put.pnl < 0)
    test("Settle put OTM: PnL = -notional (lost all premium)",
         abs(pos_put.pnl - (-trade_p.notional)) < 0.01,
         f"got {pos_put.pnl}, expected {-trade_p.notional}")

    # 5i. calculate_reward
    # Create a portfolio with known total_value and starting_cash
    pf_reward = Portfolio(cash=110_000_000, starting_cash=100_000_000,
                          total_value=110_000_000)
    reward_pct = calculate_reward(pf_reward)
    test("calculate_reward: 10% return",
         abs(reward_pct - 10.0) < 0.001,
         f"got {reward_pct}")

    pf_loss = Portfolio(cash=80_000_000, starting_cash=100_000_000,
                        total_value=80_000_000)
    reward_loss = calculate_reward(pf_loss)
    test("calculate_reward: -20% return",
         abs(reward_loss - (-20.0)) < 0.001,
         f"got {reward_loss}")

    # 5j. normalize_reward
    # 0% -> 0.5
    norm_0 = normalize_reward(0.0)
    test("normalize_reward(0%) = 0.5",
         abs(norm_0 - 0.5) < 0.001, f"got {norm_0}")

    # +50% -> ~0.88
    norm_50 = normalize_reward(50.0)
    expected_50 = 1.0 / (1.0 + math.exp(-50.0 / 25))
    test("normalize_reward(+50%) ~ 0.88",
         abs(norm_50 - expected_50) < 0.001,
         f"got {norm_50}, expected {expected_50}")
    test("normalize_reward(+50%) is close to 0.88",
         abs(norm_50 - 0.88) < 0.02,
         f"got {norm_50}")

    # -50% -> ~0.12
    norm_neg50 = normalize_reward(-50.0)
    expected_neg50 = 1.0 / (1.0 + math.exp(50.0 / 25))
    test("normalize_reward(-50%) ~ 0.12",
         abs(norm_neg50 - expected_neg50) < 0.001,
         f"got {norm_neg50}, expected {expected_neg50}")
    test("normalize_reward(-50%) is close to 0.12",
         abs(norm_neg50 - 0.12) < 0.02,
         f"got {norm_neg50}")

    # Monotonicity
    test("normalize_reward is monotonic: -50 < 0 < 50",
         norm_neg50 < norm_0 < norm_50)

    # Bounds
    test("normalize_reward always in (0,1)",
         0 < normalize_reward(-200) and normalize_reward(200) < 1)

except Exception as exc:
    failed += 1
    print(f"  FAIL  portfolio.py: {exc}")
    traceback.print_exc()

# ============================================================
# 6. prompt.py - build_system_prompt()
# ============================================================
section("6. prompt.py  -  build_system_prompt()")

try:
    from hud.prompt import build_system_prompt

    prompt = build_system_prompt(scenarios)
    test("build_system_prompt returns str", isinstance(prompt, str))
    test("Prompt is non-trivial length", len(prompt) > 500,
         f"got {len(prompt)} chars")

    # Check that all tickers appear
    for s in scenarios:
        test(f"Prompt contains ticker {s.ticker}", s.ticker in prompt)

    # Check for press releases
    test("Prompt contains 'Press Releases' section", "Press Releases" in prompt)

    # Check for key evaluation framework
    test("Prompt contains 'Key Evaluation Framework'",
         "Key Evaluation Framework" in prompt)
    test("Prompt mentions ORR delta", "ORR delta" in prompt or "ORR" in prompt)
    test("Prompt mentions compare_to_soc", "compare_to_soc" in prompt)
    test("Prompt mentions $100M", "$100M" in prompt)

    # Test with custom_strategy
    custom = "Always go long on high-conviction catalysts."
    prompt_custom = build_system_prompt(scenarios, custom_strategy=custom)
    test("Custom strategy appears in prompt",
         custom in prompt_custom)
    test("Custom strategy section header present",
         "Custom Strategy Instructions" in prompt_custom)

    # Without custom_strategy, no custom section
    test("No custom strategy section without parameter",
         "Custom Strategy Instructions" not in prompt)

except Exception as exc:
    failed += 1
    print(f"  FAIL  prompt.py: {exc}")
    traceback.print_exc()

# ============================================================
# 7. Cross-validation with TypeScript
# ============================================================
section("7. Cross-validation  -  Parity with TypeScript")

try:
    # 7a. compare_to_soc structure parity
    # TypeScript returns: { disease, line, primary_endpoint, soc_orr, soc_pfs, soc_os }
    result = compare_to_soc("NSCLC", "2L", reported_orr=42.5, reported_pfs=7.8)
    ts_expected_keys = {"disease", "line", "primary_endpoint", "soc_orr", "soc_pfs", "soc_os"}
    # Python may also have "warning" key if no match, but for NSCLC 2L it shouldn't
    actual_keys = set(result.keys())
    test("compare_to_soc keys match TS (core keys present)",
         ts_expected_keys.issubset(actual_keys),
         f"missing: {ts_expected_keys - actual_keys}")

    # soc_orr structure parity
    soc_orr = result["soc_orr"]
    if soc_orr:
        ts_orr_keys = {"value", "description", "confidence", "delta", "reported"}
        test("soc_orr sub-keys match TS",
             set(soc_orr.keys()) == ts_orr_keys,
             f"got {set(soc_orr.keys())}, expected {ts_orr_keys}")

    # soc_pfs structure parity
    soc_pfs = result["soc_pfs"]
    if soc_pfs:
        ts_pfs_keys = {"value", "unit", "description", "confidence", "delta", "reported"}
        test("soc_pfs sub-keys match TS",
             set(soc_pfs.keys()) == ts_pfs_keys,
             f"got {set(soc_pfs.keys())}, expected {ts_pfs_keys}")

    # Delta calculation parity: round(reported - soc, 1)
    if soc_orr:
        py_delta = soc_orr["delta"]
        ts_delta = round(42.5 - soc_orr["value"], 1)
        test("ORR delta calculation matches TS",
             py_delta == ts_delta,
             f"py={py_delta}, ts={ts_delta}")

    # primary_endpoint structure
    pe = result["primary_endpoint"]
    if pe:
        ts_pe_keys = {"primary", "secondary", "note"}
        test("primary_endpoint sub-keys match TS",
             set(pe.keys()) == ts_pe_keys,
             f"got {set(pe.keys())}")

    # 7b. Portfolio operations parity with TypeScript
    # Test exact numeric results for long trade
    pf = create_portfolio()
    pf, trade = execute_trade(
        pf, scenario_id="ONCO-001", ticker="AXBIO", direction="long",
        notional=10_000_000, price=47.50, reasoning="Parity test",
    )
    # TS: shares = Math.floor(10_000_000 / 47.50) = 210,526
    ts_shares = 10_000_000 // 47.50  # Python integer division
    ts_shares_int = int(ts_shares)
    test("Long shares match TS Math.floor",
         trade.shares == ts_shares_int,
         f"py={trade.shares}, ts={ts_shares_int}")

    ts_actual_notional = ts_shares_int * 47.50
    test("Long notional matches TS",
         abs(trade.notional - ts_actual_notional) < 0.01,
         f"py={trade.notional}, ts={ts_actual_notional}")

    ts_new_cash = 100_000_000 - ts_actual_notional
    test("Cash after long matches TS",
         abs(pf.cash - ts_new_cash) < 0.01,
         f"py={pf.cash}, ts={ts_new_cash}")

    # 7c. Call option parity
    pf = create_portfolio()
    stock_price = 47.50
    premium = estimate_premium(stock_price)
    ts_premium = round(stock_price * 0.08, 2)
    test("Premium calculation matches TS",
         abs(premium - ts_premium) < 0.001,
         f"py={premium}, ts={ts_premium}")

    pf, trade_c = execute_trade(
        pf, scenario_id="ONCO-001", ticker="AXBIO", direction="call",
        notional=10_000_000, price=stock_price, reasoning="Call parity",
    )
    ts_contracts = int(10_000_000 // (ts_premium * 100))
    test("Call contracts match TS",
         trade_c.shares == ts_contracts,
         f"py={trade_c.shares}, ts={ts_contracts}")

    ts_call_notional = ts_contracts * ts_premium * 100
    test("Call notional matches TS",
         abs(trade_c.notional - ts_call_notional) < 0.01,
         f"py={trade_c.notional}, ts={ts_call_notional}")

    test("Call strike = stock price (ATM) matches TS",
         trade_c.strike == stock_price)

    test("Call trade price = premium matches TS",
         abs(trade_c.price - ts_premium) < 0.001)

    # 7d. Settlement parity
    pf = create_portfolio()
    pf, _ = execute_trade(
        pf, scenario_id="S1", ticker="AXBIO", direction="long",
        notional=10_000_000, price=47.50, reasoning="Settle parity",
    )
    settled = settle_portfolio(pf, {"AXBIO": 72.30})
    pos = settled.positions[0]
    shares = int(10_000_000 // 47.50)
    ts_long_pnl = (72.30 - 47.50) * shares
    test("Settlement long PnL matches TS formula",
         abs(pos.pnl - ts_long_pnl) < 0.01,
         f"py={pos.pnl}, ts={ts_long_pnl}")

    # 7e. Call settlement parity
    pf = create_portfolio()
    pf, trade_cs = execute_trade(
        pf, scenario_id="S1", ticker="AXBIO", direction="call",
        notional=10_000_000, price=47.50, reasoning="Call settle parity",
    )
    settled_c = settle_portfolio(pf, {"AXBIO": 72.30})
    pos_c = settled_c.positions[0]
    contracts = trade_cs.shares
    prem = trade_cs.price
    # TS: callIntrinsic = Math.max(0, 72.30 - 47.50) = 24.80
    # rawPnl = 24.80 * contracts * 100 - prem * contracts * 100
    call_intrinsic = max(0, 72.30 - 47.50)
    ts_call_pnl = call_intrinsic * contracts * 100 - prem * contracts * 100
    test("Settlement call PnL matches TS formula",
         abs(pos_c.pnl - ts_call_pnl) < 0.01,
         f"py={pos_c.pnl}, ts={ts_call_pnl}")

    # 7f. Reward / normalize_reward parity
    reward_raw = calculate_reward(settled)
    ts_reward = ((settled.total_value - settled.starting_cash) / settled.starting_cash) * 100
    test("calculate_reward matches TS formula",
         abs(reward_raw - ts_reward) < 0.001,
         f"py={reward_raw}, ts={ts_reward}")

    # TS does not have normalizeReward but the Python sigmoid should be deterministic
    norm = normalize_reward(reward_raw)
    ts_norm = 1.0 / (1.0 + math.exp(-reward_raw / 25))
    test("normalize_reward matches sigmoid formula",
         abs(norm - ts_norm) < 0.001,
         f"py={norm}, ts={ts_norm}")

    # 7g. Verify STARTING_CASH is the same
    test("STARTING_CASH = 100_000_000 (same as TS)",
         STARTING_CASH == 100_000_000)

except Exception as exc:
    failed += 1
    print(f"  FAIL  Cross-validation: {exc}")
    traceback.print_exc()

# ============================================================
# Summary
# ============================================================
section("SUMMARY")
total = passed + failed
print(f"\n  Total:  {total} tests")
print(f"  Passed: {passed}")
print(f"  Failed: {failed}")

if failed > 0:
    print(f"\n  RESULT: FAIL ({failed} test(s) failed)")
    sys.exit(1)
else:
    print(f"\n  RESULT: ALL TESTS PASSED")
    sys.exit(0)
