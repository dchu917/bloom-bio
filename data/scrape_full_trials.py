"""
Re-fetch full study data (including resultsSection) for all mapped trials.
Reads NCT IDs from clinical_trials_mapped.csv and fetches complete JSON from API.
Saves as JSON (full nested structure) + updated CSV with results columns.
"""

import requests
import json
import csv
import time
from pathlib import Path

DATA_DIR = Path(__file__).parent
FULL_DIR = DATA_DIR / "full_json"
FULL_DIR.mkdir(exist_ok=True)

BASE_URL = "https://clinicaltrials.gov/api/v2/studies"


def get_nct_ids():
    """Read all NCT IDs from the mapped CSV."""
    ids = []
    with open(DATA_DIR / "clinical_trials_mapped.csv", "r") as f:
        reader = csv.DictReader(f)
        for row in reader:
            ids.append(row["nct_id"])
    return ids


def fetch_batch(nct_ids):
    """Fetch full study data for a batch of NCT IDs (max 100 per request via OR query)."""
    # Use the studies endpoint with NCT ID filter
    nct_filter = " OR ".join(f"AREA[NCTId]{nct}" for nct in nct_ids)
    params = {
        "format": "json",
        "pageSize": len(nct_ids),
        "query.term": nct_filter,
    }
    resp = requests.get(BASE_URL, params=params, timeout=120)
    resp.raise_for_status()
    return resp.json()


def fetch_single(nct_id):
    """Fetch a single study by NCT ID."""
    url = f"{BASE_URL}/{nct_id}"
    resp = requests.get(url, params={"format": "json"}, timeout=60)
    resp.raise_for_status()
    return resp.json()


def main():
    print("Loading NCT IDs from mapped CSV...")
    nct_ids = get_nct_ids()
    print(f"Total trials to fetch: {len(nct_ids)}")

    # Check resume state
    resume_file = DATA_DIR / "full_resume_state.json"
    already_fetched = set()
    if resume_file.exists():
        state = json.loads(resume_file.read_text())
        already_fetched = set(state.get("fetched", []))
        print(f"Resuming: {len(already_fetched)} already fetched")

    remaining = [nct for nct in nct_ids if nct not in already_fetched]
    print(f"Remaining to fetch: {len(remaining)}")

    # Fetch individually (most reliable, and API is fast)
    all_studies = {}

    # Load already-fetched studies
    for json_file in FULL_DIR.glob("*.json"):
        try:
            study = json.loads(json_file.read_text())
            nct = study.get("protocolSection", {}).get("identificationModule", {}).get("nctId", "")
            if nct:
                all_studies[nct] = study
        except:
            pass

    batch_size = 50
    for i in range(0, len(remaining), batch_size):
        batch = remaining[i:i + batch_size]
        for nct_id in batch:
            try:
                study = fetch_single(nct_id)
                all_studies[nct_id] = study

                # Save individual JSON
                out_path = FULL_DIR / f"{nct_id}.json"
                out_path.write_text(json.dumps(study, indent=2))

                already_fetched.add(nct_id)
            except requests.exceptions.RequestException as e:
                print(f"  Error fetching {nct_id}: {e}")
                continue

        # Save resume state
        resume_file.write_text(json.dumps({
            "fetched": list(already_fetched),
            "total": len(nct_ids),
        }))

        fetched_count = len(already_fetched)
        print(f"Progress: {fetched_count}/{len(nct_ids)} ({fetched_count*100//len(nct_ids)}%)")

        # Rate limit
        time.sleep(0.3)

    print(f"\nDone fetching! {len(all_studies)} studies retrieved")

    # Build comprehensive JSON file with all studies
    print("Building consolidated JSON...")
    consolidated = []

    # Read ticker mapping from mapped CSV
    ticker_map = {}
    with open(DATA_DIR / "clinical_trials_mapped.csv", "r") as f:
        reader = csv.DictReader(f)
        for row in reader:
            ticker_map[row["nct_id"]] = {
                "ticker": row["ticker"],
                "canonical_sponsor": row["canonical_sponsor"],
                "exchange": row["exchange"],
            }

    for nct_id in nct_ids:
        study = all_studies.get(nct_id)
        if study:
            # Add ticker info at top level
            info = ticker_map.get(nct_id, {})
            enriched = {
                "ticker": info.get("ticker", ""),
                "canonical_sponsor": info.get("canonical_sponsor", ""),
                "exchange": info.get("exchange", ""),
                **study,
            }
            consolidated.append(enriched)

    out_path = DATA_DIR / "clinical_trials_full.json"
    with open(out_path, "w") as f:
        json.dump(consolidated, f)

    file_size = out_path.stat().st_size / 1024 / 1024
    print(f"Consolidated JSON: {out_path} ({file_size:.0f} MB)")
    print(f"Total studies: {len(consolidated)}")

    # Clean up resume state
    if resume_file.exists():
        resume_file.unlink()

    print("Done!")


if __name__ == "__main__":
    main()
