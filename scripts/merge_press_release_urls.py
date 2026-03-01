#!/usr/bin/env python3
"""Merge press_release_urls.json into all scenario JSON files."""

import json
import os

DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "app", "public", "data")
URL_MAP_FILE = os.path.join(DATA_DIR, "press_release_urls.json")

SCENARIO_FILES = [
    "bta_scenarios.json",
    "bta_scenarios_2023.json",
    "bta_scenarios_50.json",
    "bta_scenarios_oncology.json",
    "bta_scenarios_demo.json",
]

def main():
    with open(URL_MAP_FILE) as f:
        url_map = json.load(f)

    found = sum(1 for v in url_map.values() if v)
    total = len(url_map)
    print(f"URL map: {found}/{total} URLs found")

    for filename in SCENARIO_FILES:
        filepath = os.path.join(DATA_DIR, filename)
        if not os.path.exists(filepath):
            print(f"  Skipping {filename} (not found)")
            continue

        with open(filepath) as f:
            scenarios = json.load(f)

        updated = 0
        for scenario in scenarios:
            url = url_map.get(scenario["id"])
            if url:
                scenario["press_release_url"] = url
                updated += 1

        with open(filepath, "w") as f:
            json.dump(scenarios, f, indent=2, ensure_ascii=False)

        print(f"  {filename}: {updated}/{len(scenarios)} scenarios updated")

if __name__ == "__main__":
    main()
