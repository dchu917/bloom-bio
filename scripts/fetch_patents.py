#!/usr/bin/env python3
"""
Fetch patent data for drugs in the BTA scenarios dataset.

Sources:
1. FDA Orange Book (small-molecule drugs) - downloadable ZIP
2. Google Patents search URLs as fallback links
"""

import csv
import io
import json
import re
import zipfile
from pathlib import Path

import requests

DATA_DIR = Path(__file__).resolve().parent.parent / "app" / "public" / "data"
SCENARIOS_FILE = DATA_DIR / "bta_scenarios.json"
OUTPUT_FILE = DATA_DIR / "drug_patents.json"

ORANGE_BOOK_URL = "https://www.fda.gov/media/76860/download"


def download_orange_book() -> tuple[list[dict], list[dict]]:
    """Download and parse FDA Orange Book data files."""
    ob_dir = Path("/tmp/orangebook")

    if ob_dir.exists():
        print("Using cached Orange Book data from /tmp/orangebook")
    else:
        print("Downloading FDA Orange Book data...")
        resp = requests.get(
            ORANGE_BOOK_URL,
            timeout=60,
            headers={"User-Agent": "Mozilla/5.0 (patent-research-script)"},
        )
        resp.raise_for_status()
        z = zipfile.ZipFile(io.BytesIO(resp.content))
        z.extractall(ob_dir)
        print(f"  Extracted to {ob_dir}")

    # Parse products
    products = []
    with open(ob_dir / "products.txt", encoding="latin1") as f:
        reader = csv.DictReader(f, delimiter="~")
        for row in reader:
            products.append(dict(row))
    print(f"  Loaded {len(products)} products")

    # Parse patents
    patents = []
    with open(ob_dir / "patent.txt", encoding="latin1") as f:
        reader = csv.DictReader(f, delimiter="~")
        for row in reader:
            patents.append(dict(row))
    print(f"  Loaded {len(patents)} patent entries")

    return products, patents


def normalize_drug_name(name: str) -> str:
    """Extract the core drug name, stripping brand names in parens, dosage, etc."""
    # Remove parenthetical brand/generic names
    # e.g. "Ibrance (palbociclib)" -> "palbociclib", "palbociclib (Ibrance)" -> "palbociclib"
    name = name.strip()

    # If there's a parenthetical, try both the outer and inner
    match = re.match(r"^(.*?)\s*\((.*?)\)\s*$", name)
    if match:
        outer = match.group(1).strip()
        inner = match.group(2).strip()
        # Return the one that looks more like a generic name (lowercase, no caps)
        if outer[0].islower():
            return outer.lower()
        return inner.lower()

    return name.lower()


def extract_all_names(drug_name: str) -> list[str]:
    """Extract all possible names from a drug_name field."""
    names = set()
    original = drug_name.strip()
    names.add(original.lower())

    # Handle "Drug (Brand)" or "Brand (drug)" patterns
    match = re.match(r"^(.*?)\s*\((.*?)\)\s*$", original)
    if match:
        names.add(match.group(1).strip().lower())
        names.add(match.group(2).strip().lower())

    # Handle " ± " or " + " combinations
    for sep in [" ± ", " + ", " and ", " / "]:
        if sep in original:
            for part in original.split(sep):
                names.update(extract_all_names(part.strip()))

    # Remove common suffixes
    cleaned = set()
    for n in names:
        # Strip dosage/trial info
        n = re.sub(r"\s*\(.*?\)", "", n).strip()
        n = re.sub(r"\s*-\s*(comet|keynote|checkmate|alex|monarch).*", "", n, flags=re.I)
        if n:
            cleaned.add(n)

    return list(cleaned)


def match_orange_book(
    scenarios: list[dict],
    ob_products: list[dict],
    ob_patents: list[dict],
) -> dict[str, list[dict]]:
    """Match scenario drugs to Orange Book patent data."""

    # Build a lookup: trade_name/ingredient -> set of Appl_No
    trade_to_appl: dict[str, set[str]] = {}
    ingredient_to_appl: dict[str, set[str]] = {}

    for prod in ob_products:
        trade = prod.get("Trade_Name", "").strip().lower()
        ingredient = prod.get("Ingredient", "").strip().lower()
        appl_no = prod.get("Appl_No", "").strip()

        if trade:
            trade_to_appl.setdefault(trade, set()).add(appl_no)
        if ingredient:
            ingredient_to_appl.setdefault(ingredient, set()).add(appl_no)

    # Build patent lookup: Appl_No -> list of patents
    appl_to_patents: dict[str, list[dict]] = {}
    for pat in ob_patents:
        appl_no = pat.get("Appl_No", "").strip()
        patent_no = pat.get("Patent_No", "").strip()
        if not patent_no or "*PED" in patent_no:
            continue  # Skip pediatric extension duplicates
        appl_to_patents.setdefault(appl_no, []).append({
            "patent_no": patent_no,
            "expiry": pat.get("Patent_Expire_Date_Text", "").strip(),
            "substance": pat.get("Drug_Substance_Flag", "").strip() == "Y",
            "product": pat.get("Drug_Product_Flag", "").strip() == "Y",
            "use_code": pat.get("Patent_Use_Code", "").strip(),
        })

    # Now match each unique drug
    results: dict[str, list[dict]] = {}
    seen_drugs = set()

    for scenario in scenarios:
        drug_name = scenario["drug_name"]
        if drug_name in seen_drugs:
            continue
        seen_drugs.add(drug_name)

        all_names = extract_all_names(drug_name)
        matched_appls: set[str] = set()

        for name in all_names:
            # Try exact trade name match
            if name in trade_to_appl:
                matched_appls.update(trade_to_appl[name])
            # Try exact ingredient match
            if name in ingredient_to_appl:
                matched_appls.update(ingredient_to_appl[name])
            # Try substring match on trade names
            for trade, appls in trade_to_appl.items():
                if name in trade or trade in name:
                    matched_appls.update(appls)
            # Try substring match on ingredients
            for ingr, appls in ingredient_to_appl.items():
                if name in ingr or ingr in name:
                    matched_appls.update(appls)

        # Collect unique patents
        patent_set: dict[str, dict] = {}
        for appl_no in matched_appls:
            for pat in appl_to_patents.get(appl_no, []):
                pno = pat["patent_no"]
                if pno not in patent_set:
                    patent_set[pno] = pat

        if patent_set:
            results[drug_name] = list(patent_set.values())

    return results


def build_patent_index(scenarios: list[dict], ob_matches: dict[str, list[dict]]) -> dict:
    """Build a complete patent index keyed by scenario ID."""
    index: dict[str, dict] = {}
    seen_drugs: dict[str, dict] = {}

    for scenario in scenarios:
        drug_name = scenario["drug_name"]
        sid = scenario["id"]
        company = scenario["company"]

        if drug_name in seen_drugs:
            index[sid] = seen_drugs[drug_name]
            continue

        entry: dict = {
            "drug_name": drug_name,
            "company": company,
            "orange_book_patents": [],
            "google_patents_url": (
                f"https://patents.google.com/?q={requests.utils.quote(normalize_drug_name(drug_name))}"
                f"&assignee={requests.utils.quote(company)}"
            ),
        }

        if drug_name in ob_matches:
            patents = ob_matches[drug_name]
            entry["orange_book_patents"] = [
                {
                    "patent_no": p["patent_no"],
                    "url": f"https://patents.google.com/patent/US{p['patent_no']}",
                    "expiry": p["expiry"],
                    "type": (
                        "substance + product" if p["substance"] and p["product"]
                        else "substance" if p["substance"]
                        else "product" if p["product"]
                        else "method of use" if p["use_code"]
                        else "other"
                    ),
                }
                for p in patents
            ]

        seen_drugs[drug_name] = entry
        index[sid] = entry

    return index


def main():
    # Load scenarios
    with open(SCENARIOS_FILE) as f:
        scenarios = json.load(f)
    print(f"Loaded {len(scenarios)} scenarios")

    unique_drugs = set(s["drug_name"] for s in scenarios)
    print(f"Unique drugs: {len(unique_drugs)}")

    # Download and parse Orange Book
    ob_products, ob_patents = download_orange_book()

    # Match drugs to Orange Book patents
    ob_matches = match_orange_book(scenarios, ob_products, ob_patents)
    print(f"\nOrange Book matches: {len(ob_matches)} / {len(unique_drugs)} drugs")
    for drug, patents in sorted(ob_matches.items())[:20]:
        patent_nos = ", ".join(p["patent_no"] for p in patents[:3])
        extra = f" (+{len(patents) - 3} more)" if len(patents) > 3 else ""
        print(f"  {drug}: {patent_nos}{extra}")

    # Build full index
    index = build_patent_index(scenarios, ob_matches)

    # Stats
    with_patents = sum(1 for v in index.values() if v["orange_book_patents"])
    total = len(set(v["drug_name"] for v in index.values()))
    print(f"\nFinal: {with_patents} drugs with Orange Book patents out of {total} unique drugs")
    print(f"Total scenario entries: {len(index)}")

    # Save
    with open(OUTPUT_FILE, "w") as f:
        json.dump(index, f, indent=2)
    print(f"Saved to {OUTPUT_FILE}")


if __name__ == "__main__":
    main()
