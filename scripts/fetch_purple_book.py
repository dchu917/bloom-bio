#!/usr/bin/env python3
"""
Fetch FDA Purple Book data (biologics) and merge with existing drug_patents.json.

The Purple Book has:
- BLA numbers, approval dates, exclusivity dates for all 2,160 biologics
- Patent data for only ~15 products (those with biosimilar challengers)
"""

import json
import re
from pathlib import Path

import requests

DATA_DIR = Path(__file__).resolve().parent.parent / "app" / "public" / "data"
SCENARIOS_FILE = DATA_DIR / "bta_scenarios.json"
PATENTS_FILE = DATA_DIR / "drug_patents.json"

TOKEN = "18dd75c5-23c2-4318-970b-ca97c34470cb"
BASE = "https://purplebooksearch.fda.gov/api/v1"


def fetch_purple_book() -> tuple[list[dict], list[dict]]:
    """Fetch all Purple Book products and patents."""
    print("Fetching Purple Book products...")
    products = requests.get(f"{BASE}/fdaproducts?token={TOKEN}", timeout=30).json()
    print(f"  Loaded {len(products)} products")

    print("Fetching Purple Book patents...")
    patents = requests.get(f"{BASE}/patent-list?token={TOKEN}", timeout=30).json()
    print(f"  Loaded {len(patents)} patent entries")

    return products, patents


def extract_names(drug_name: str) -> list[str]:
    """Extract searchable names from a drug_name string."""
    names = set()
    original = drug_name.strip()
    names.add(original.lower())

    # Handle "Drug (Brand)" or "Brand (drug)" patterns
    match = re.match(r"^(.*?)\s*\((.*?)\)\s*$", original)
    if match:
        names.add(match.group(1).strip().lower())
        names.add(match.group(2).strip().lower())

    # Handle combinations
    for sep in [" ± ", " + ", " and ", " / "]:
        if sep in original.lower():
            for part in original.split(sep):
                names.update(extract_names(part.strip()))

    # Clean up
    cleaned = set()
    for n in names:
        n = re.sub(r"\s*\(.*?\)", "", n).strip()
        if n and len(n) > 2:
            cleaned.add(n)
    return list(cleaned)


def match_scenarios_to_purple_book(
    scenarios: list[dict],
    pb_products: list[dict],
    pb_patents: list[dict],
) -> dict[str, dict]:
    """Match scenario drugs to Purple Book data."""

    # Build lookups from Purple Book
    # proprietary_name (brand) -> list of products
    brand_to_products: dict[str, list[dict]] = {}
    # proper_name (generic/scientific) -> list of products
    generic_to_products: dict[str, list[dict]] = {}

    for prod in pb_products:
        brand = (prod.get("proprietary_name") or "").strip().lower()
        generic = (prod.get("proper_name") or "").strip().lower()
        if brand:
            brand_to_products.setdefault(brand, []).append(prod)
        if generic:
            generic_to_products.setdefault(generic, []).append(prod)

    # Build patent lookup: BLA number -> list of patents
    bla_to_patents: dict[str, list[dict]] = {}
    for pat in pb_patents:
        bla = str(pat.get("ref_prod_bla_number", "")).strip()
        if bla:
            bla_to_patents.setdefault(bla, []).append(pat)

    # Match each unique drug from scenarios
    results: dict[str, dict] = {}
    seen_drugs: set[str] = set()
    match_count = 0

    for scenario in scenarios:
        drug_name = scenario["drug_name"]
        if drug_name in seen_drugs:
            continue
        seen_drugs.add(drug_name)

        names = extract_names(drug_name)
        matched_products: list[dict] = []

        for name in names:
            # Exact match on brand name
            if name in brand_to_products:
                matched_products.extend(brand_to_products[name])
            # Exact match on generic name
            if name in generic_to_products:
                matched_products.extend(generic_to_products[name])
            # Substring match - only if query name is long enough (avoid "bat" in "batoclimab")
            if len(name) >= 6:
                for brand, prods in brand_to_products.items():
                    # Require the shorter string to be at least 6 chars to match as substring
                    if len(brand) >= 6 and (name in brand or brand in name):
                        matched_products.extend(prods)
                for generic, prods in generic_to_products.items():
                    if len(generic) >= 6 and (name in generic or generic in name):
                        matched_products.extend(prods)

        if not matched_products:
            continue

        # Deduplicate by BLA+product number
        seen_bla = set()
        unique_products = []
        for p in matched_products:
            key = f"{p.get('bla_number', '')}-{p.get('product_number', '')}"
            if key not in seen_bla:
                seen_bla.add(key)
                unique_products.append(p)

        # Get the best product (active, most recent approval)
        active = [p for p in unique_products if p.get("status", "").lower() != "discontinued"]
        best = active[0] if active else unique_products[0]

        # Find patents for this BLA
        bla_num = str(best.get("bla_number", ""))
        patents = bla_to_patents.get(bla_num, [])

        entry = {
            "bla_number": bla_num,
            "proprietary_name": best.get("proprietary_name", ""),
            "proper_name": best.get("proper_name", ""),
            "applicant": best.get("applicant", ""),
            "approval_date": best.get("approval_date", ""),
            "exclusivity_expiry": best.get("exclusivity_expiry_date", ""),
            "orphan_exclusivity_expiry": best.get("orphan_excl_expiration_date", ""),
            "purple_book_url": f"https://purplebooksearch.fda.gov/results?query={bla_num}",
            "patents": [
                {
                    "patent_no": pat.get("patent_number", ""),
                    "expiry": pat.get("patent_exp_date", ""),
                    "url": f"https://patents.google.com/patent/US{pat.get('patent_number', '')}",
                }
                for pat in patents
                if pat.get("patent_number")
            ],
        }

        results[drug_name] = entry
        match_count += 1

    print(f"  Matched {match_count} / {len(seen_drugs)} unique drugs to Purple Book")
    return results


def merge_with_existing(
    scenarios: list[dict],
    pb_matches: dict[str, dict],
    existing_patents: dict[str, dict],
) -> dict[str, dict]:
    """Merge Purple Book data into existing patent index."""
    updated = 0
    added_patents = 0

    for scenario in scenarios:
        sid = scenario["id"]
        drug_name = scenario["drug_name"]

        if sid not in existing_patents:
            continue

        if drug_name not in pb_matches:
            continue

        pb = pb_matches[drug_name]
        entry = existing_patents[sid]

        # Add Purple Book fields
        entry["purple_book"] = {
            "bla_number": pb["bla_number"],
            "proprietary_name": pb["proprietary_name"],
            "proper_name": pb["proper_name"],
            "applicant": pb["applicant"],
            "approval_date": pb["approval_date"],
            "exclusivity_expiry": pb["exclusivity_expiry"],
            "orphan_exclusivity_expiry": pb["orphan_exclusivity_expiry"],
            "url": pb["purple_book_url"],
        }

        # Add Purple Book patents (if any) to the patent list
        if pb["patents"]:
            existing_patent_nos = {p["patent_no"] for p in entry.get("orange_book_patents", [])}
            for pat in pb["patents"]:
                if pat["patent_no"] not in existing_patent_nos:
                    entry.setdefault("orange_book_patents", []).append({
                        "patent_no": pat["patent_no"],
                        "url": pat["url"],
                        "expiry": pat["expiry"],
                        "type": "biologic",
                    })
                    added_patents += 1

        updated += 1

    print(f"  Updated {updated} scenario entries with Purple Book data")
    print(f"  Added {added_patents} new patent entries from Purple Book")
    return existing_patents


def main():
    # Load scenarios
    with open(SCENARIOS_FILE) as f:
        scenarios = json.load(f)
    print(f"Loaded {len(scenarios)} scenarios")

    # Load existing patent index
    with open(PATENTS_FILE) as f:
        existing = json.load(f)
    print(f"Loaded existing patent index ({len(existing)} entries)")

    # Fetch Purple Book
    pb_products, pb_patents = fetch_purple_book()

    # Show which products have patents
    patent_products = set()
    for pat in pb_patents:
        name = pat.get("proprietary_name", "")
        patent_products.add(name)
    print(f"\nProducts with Purple Book patents: {len(patent_products)}")
    for name in sorted(patent_products):
        count = sum(1 for p in pb_patents if p.get("proprietary_name") == name)
        print(f"  {name}: {count} patents")

    # Match scenarios to Purple Book
    print("\nMatching scenarios to Purple Book...")
    pb_matches = match_scenarios_to_purple_book(scenarios, pb_products, pb_patents)

    # Print some matches
    print("\nSample Purple Book matches:")
    for drug, info in list(pb_matches.items())[:15]:
        patents_str = f", {len(info['patents'])} patents" if info["patents"] else ""
        excl = info["exclusivity_expiry"] or "none"
        print(f"  {drug} -> BLA {info['bla_number']} ({info['proprietary_name']}), excl: {excl}{patents_str}")

    # Merge with existing
    print("\nMerging with existing patent data...")
    merged = merge_with_existing(scenarios, pb_matches, existing)

    # Stats
    with_ob = sum(1 for v in merged.values() if v.get("orange_book_patents"))
    with_pb = sum(1 for v in merged.values() if v.get("purple_book"))
    print(f"\nFinal stats:")
    print(f"  Scenarios with Orange Book patents: {with_ob}")
    print(f"  Scenarios with Purple Book data: {with_pb}")
    print(f"  Total entries: {len(merged)}")

    # Save
    with open(PATENTS_FILE, "w") as f:
        json.dump(merged, f, indent=2)
    print(f"\nSaved updated patent index to {PATENTS_FILE}")


if __name__ == "__main__":
    main()
