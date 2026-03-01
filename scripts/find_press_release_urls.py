#!/usr/bin/env python3
"""Find actual press release URLs for each catalyst scenario using DuckDuckGo search."""

import json
import os
import time
import warnings

warnings.filterwarnings("ignore")

from ddgs import DDGS

DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "app", "public", "data")
SCENARIOS_FILE = os.path.join(DATA_DIR, "bta_scenarios.json")
OUTPUT_FILE = os.path.join(DATA_DIR, "press_release_urls.json")

PR_DOMAINS = [
    "businesswire.com", "prnewswire.com", "globenewswire.com",
    "biospace.com", "sec.gov", "investor", "ir.",
]

def load_progress():
    if os.path.exists(OUTPUT_FILE):
        with open(OUTPUT_FILE) as f:
            return json.load(f)
    return {}

def save_progress(mapping):
    with open(OUTPUT_FILE, "w") as f:
        json.dump(mapping, f, indent=2)

def build_queries(scenario):
    """Build search queries from scenario fields, from most to least specific."""
    company = scenario["company"]
    drug = scenario["drug_name"]
    drug_short = drug.split("(")[0].strip() if "(" in drug else drug.split(",")[0].strip()
    date = scenario["catalyst_date"]
    year = date.split("-")[0]
    phase = scenario["phase"]
    disease = scenario["disease"]
    nct = scenario.get("bta_nct_id", "")

    queries = []
    # Query 1: Company + drug + phase results + year
    queries.append(f'{company} {drug_short} {phase} results {year}')
    # Query 2: Company + drug + press release + year
    queries.append(f'{company} {drug_short} press release {year}')
    # Query 3: With NCT ID if available
    if nct:
        queries.append(f'{nct} {drug_short} results')
    # Query 4: Broader - drug + disease + year
    queries.append(f'{drug_short} {disease} {phase} {year}')
    return queries

def search_url(queries, ddgs):
    """Try multiple queries, return first result URL."""
    for query in queries:
        try:
            results = list(ddgs.text(query, max_results=5))
            if results:
                # Prefer press release sites
                for r in results:
                    url = r.get("href", "")
                    if any(d in url.lower() for d in PR_DOMAINS):
                        return url
                # Fall back to first result
                return results[0].get("href", "")
        except Exception as e:
            time.sleep(2)
            continue
        time.sleep(0.3)
    return None

def main():
    with open(SCENARIOS_FILE) as f:
        scenarios = json.load(f)

    mapping = load_progress()
    to_process = [s for s in scenarios if s["id"] not in mapping]

    total = len(scenarios)
    already_found = sum(1 for v in mapping.values() if v)
    print(f"Total: {total}, already found: {already_found}, to process: {len(to_process)}", flush=True)

    ddgs = DDGS()

    for i, scenario in enumerate(to_process):
        sid = scenario["id"]
        ticker = scenario["ticker"]
        drug = scenario["drug_name"][:40]

        queries = build_queries(scenario)
        print(f"[{i+1}/{len(to_process)}] {ticker} - {drug}...", end=" ", flush=True)

        url = search_url(queries, ddgs)
        if url:
            mapping[sid] = url
            print(f"OK ({url[:70]})", flush=True)
        else:
            mapping[sid] = None
            print("NOT FOUND", flush=True)

        # Save progress every 10 entries
        if (i + 1) % 10 == 0:
            save_progress(mapping)
            found_so_far = sum(1 for v in mapping.values() if v)
            print(f"  [Saved] {found_so_far}/{len(mapping)} found so far", flush=True)

        # Rate limiting
        time.sleep(1.0)

    save_progress(mapping)
    found = sum(1 for v in mapping.values() if v)
    print(f"\nDone! Found {found}/{len(mapping)} URLs", flush=True)

if __name__ == "__main__":
    main()
