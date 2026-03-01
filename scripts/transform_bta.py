#!/usr/bin/env python3
"""Transform BioTradingArena API data into CatalystScenario format with SOC disease classification."""

import json
import re
import sys
from pathlib import Path

DATA_DIR = Path(__file__).parent.parent / "app" / "public" / "data"

# ── SOC Disease Mapping ──────────────────────────────────────────────
# Maps keywords in indication_detail to our SOC disease categories

DISEASE_RULES = [
    # Order matters: more specific rules first
    (r"non.?small.?cell.?lung|nsclc|\bNSCLC\b", "NSCLC"),
    (r"small.?cell.?lung|\bSCLC\b", "SCLC"),
    (r"cholangiocarcinoma|biliary", "Biliary"),
    (r"triple.?negative.?breast|\bTNBC\b", "Breast"),
    (r"breast.?cancer|breast\b", "Breast"),
    (r"colorectal|\bCRC\b|\bmCRC\b", "CRC"),
    (r"uveal.?melanoma|cutaneous.?melanoma|\bmelanoma\b", "Melanoma"),
    (r"renal.?cell|\bRCC\b|\bmRCC\b", "RCC"),
    (r"urothelial|bladder", "Bladder"),
    (r"ovarian", "Ovarian"),
    (r"head.?and.?neck|HNSCC|nasopharyngeal|squamous.?cell.?carcinoma.?of.?the.?head", "HNSCC"),
    (r"gastric|gastroesophageal|\bGEJ\b", "Gastric"),
    (r"esophageal", "Esophageal"),
    (r"pancreatic|PDAC|pancreas", "PDAC"),
    (r"hepatocellular|\bHCC\b", "HCC"),
    (r"cervical", "Cervical"),
    (r"endometrial", "Endometrial"),
    (r"glioblastoma|glioma|\bGBM\b", "Glioma"),
    (r"mesothelioma", "Mesothelioma"),
    (r"myeloma", "Myeloma"),
    (r"acute.?myeloid.?leukemia|\bAML\b", "Leukemia"),
    (r"acute.?lymphoblastic|\bALL\b", "Leukemia"),
    (r"chronic.?myeloid|\bCML\b", "Leukemia"),
    (r"myelodysplastic|\bMDS\b", "Leukemia"),
    (r"myelofibrosis", "Leukemia"),
    (r"polycythemia", "Leukemia"),
    (r"diffuse.?large.?B.?cell|\bDLBCL\b", "DLBCL"),
    (r"follicular.?lymphoma", "Lymphoma"),
    (r"mantle.?cell|lymphoma|hodgkin|\bNHL\b|lymphoblastic.?lymphoma", "Lymphoma"),
    (r"neuroendocrine|\bNET\b", "NET"),
    (r"thyroid", "Thyroid"),
    (r"sarcoma|chondrosarcoma|liposarcoma", "Sarcoma"),
    (r"basal.?cell|squamous.?cell.?carcinoma(?!.*head)(?!.*anal)(?!.*cervic)", "SkinCancer"),
    (r"prostate|\bmCRPC\b|\bnmCRPC\b|\bmHSPC\b|\bCRPC\b|PSMA", "Prostate"),
    (r"solid.?tumor", "SolidTumor"),
    (r"anal.?canal|anal.?cancer|\bSCAC\b", "CRC"),  # anal is often grouped with CRC
    (r"wilms", "SolidTumor"),
    (r"meningioma", "Glioma"),
]

# ── Line of Therapy Extraction ───────────────────────────────────────

LINE_RULES = [
    # Specific line mentions
    (r"first.?line|1L|frontline|first-line", "1L"),
    (r"second.?line|2L|second-line", "2L"),
    (r"third.?line|3L|third-line|≥3|after.?two|after.?2|after.?≥2", "3L+"),
    # Contextual clues
    (r"newly.?diagnosed|treatment.?na[ïi]ve|untreated|adjuvant(?!.*residual)|neoadjuvant|ESA.?na[ïi]ve", "1L"),
    (r"maintenance|consolidation", "1L"),
    (r"after.?prior|after.?one|post.?(?:platinum|docetaxel|sorafenib)", "2L"),
    (r"refractory|relapsed|previously.?treated|after.?(?:≥?\d+|multiple|prior)|salvage|post.?progression", "3L+"),
    (r"after.?(?:three|four|five|\d+).?prior", "3L+"),
]

def classify_disease(indication_detail: str, indication_broad: str) -> str | None:
    """Map indication_detail to SOC disease category."""
    text = indication_detail
    for pattern, disease in DISEASE_RULES:
        if re.search(pattern, text, re.IGNORECASE):
            return disease
    # Fallback to broad indication for non-oncology
    return None

def extract_line(indication_detail: str) -> str:
    """Extract line of therapy from indication detail."""
    for pattern, line in LINE_RULES:
        if re.search(pattern, indication_detail, re.IGNORECASE):
            return line
    return "any"

def normalize_phase(phase: str, ct_phase: str) -> str:
    """Normalize phase string."""
    combined = f"{phase} {ct_phase}".lower()
    if "phase 3" in combined or "phase3" in combined or "pivotal" in combined:
        return "Phase 3"
    if "phase 2" in combined or "phase2" in combined:
        return "Phase 2"
    if "phase 1" in combined or "phase1" in combined:
        return "Phase 1/2" if "2" in combined else "Phase 1"
    if "nda" in combined or "bla" in combined or "snda" in combined or "sbla" in combined:
        return "NDA/BLA"
    return phase or ct_phase or "Unknown"

def classify_difficulty(pct_change: float, catalyst_type: str) -> str:
    """Classify difficulty based on percent change and catalyst type."""
    abs_change = abs(pct_change)
    if abs_change > 30:
        return "easy"  # Large, clear moves
    if abs_change > 10:
        return "medium"
    return "hard"  # Small or ambiguous moves

def generate_press_release(c: dict) -> str:
    """Generate a press release summary from BTA metadata."""
    company = c["company"]
    drug = c["drug_name"]
    indication = c.get("indication_detail", c.get("indication", ""))
    phase = normalize_phase(c.get("phase", ""), c.get("clinical_trial_phase", ""))
    ctype = c["type"]
    nct = c.get("clinical_trial_nct_id", "")
    ct_title = c.get("clinical_trial_title", "")

    # Determine event description
    if "fda_approval" in ctype:
        event = f"the FDA has approved {drug}"
    elif "fda_rejection" in ctype or "crl" in ctype.lower():
        event = f"received a Complete Response Letter (CRL) from the FDA for {drug}"
    elif "positive" in ctype:
        event = f"announced positive results from its {phase} trial of {drug}"
    elif "negative" in ctype:
        event = f"announced that its {phase} trial of {drug} did not meet its primary endpoint"
    elif "clinical_hold" in c.get("details", ""):
        event = f"announced a clinical hold on its {phase} program for {drug}"
    else:
        event = f"released data from its {phase} study of {drug}"

    summary = f"{company} {event} for the treatment of {indication}."

    if ct_title:
        summary += f" Trial: {ct_title}."
    if nct:
        summary += f" (NCT: {nct})"

    return summary


def main():
    # Load raw BTA data
    raw_path = DATA_DIR / "biotradingarena_raw.json"
    with open(raw_path) as f:
        raw = json.load(f)

    catalysts = raw if isinstance(raw, list) else raw.get("catalysts", raw.get("data", []))
    print(f"Loaded {len(catalysts)} raw catalysts")

    # Transform to CatalystScenario format
    scenarios = []
    skipped = {"no_price": 0, "non_oncology_no_soc": 0, "duplicate": 0}
    seen_ids = set()

    # Sort by date
    catalysts.sort(key=lambda c: c["date"])

    for c in catalysts:
        # Skip if no valid prices
        if not c.get("price_before") or not c.get("price_after"):
            skipped["no_price"] += 1
            continue
        if c["price_before"] <= 0 or c["price_after"] <= 0:
            skipped["no_price"] += 1
            continue

        # Skip duplicates
        bta_id = c["id"]
        if bta_id in seen_ids:
            skipped["duplicate"] += 1
            continue
        seen_ids.add(bta_id)

        indication_detail = c.get("indication_detail", c.get("indication", "unknown"))
        indication_broad = c.get("indication", "unknown")

        # Classify disease
        disease = classify_disease(indication_detail, indication_broad)

        # For non-oncology without SOC mapping, still include but mark disease
        if disease is None:
            # Use broad indication as disease name for non-oncology
            broad_map = {
                "alzheimers_cns": "Alzheimer's/CNS",
                "cardiovascular": "Cardiovascular",
                "cns_neurology": "CNS/Neurology",
                "dermatology": "Dermatology",
                "endocrine": "Endocrine",
                "gastro": "Gastroenterology",
                "hematology": "Hematology",
                "immunology": "Immunology",
                "infectious": "Infectious Disease",
                "infectious_disease": "Infectious Disease",
                "metabolic": "Metabolic",
                "neurology": "Neurology",
                "ophthalmology": "Ophthalmology",
                "pain": "Pain",
                "rare_disease": "Rare Disease",
                "respiratory": "Respiratory",
            }
            disease = broad_map.get(indication_broad, indication_broad.title())

        # Extract line
        line = extract_line(indication_detail)

        # Normalize phase
        phase = normalize_phase(c.get("phase", ""), c.get("clinical_trial_phase", ""))

        # Difficulty
        pct_change = c.get("percent_change", 0)
        difficulty = classify_difficulty(pct_change, c["type"])

        # Build scenario
        scenario = {
            "id": bta_id,
            "ticker": c["ticker"],
            "company": c["company"],
            "disease": disease,
            "line": line,
            "phase": phase,
            "trial_name": c.get("clinical_trial_title", ""),
            "drug_name": c["drug_name"],
            "mechanism": "",  # Not available in BTA data
            "reported_orr": 0,  # Agent extracts from press release
            "reported_median_pfs": None,
            "reported_median_os": None,
            "pre_price": round(c["price_before"], 2),
            "post_price": round(c["price_after"], 2),
            "market_cap_mm": round((c.get("market_cap_usd") or 0) / 1_000_000, 1),
            "catalyst_date": c["date"],
            "press_release_summary": generate_press_release(c),
            "difficulty": difficulty,
            # Extra BTA fields for reference
            "bta_type": c["type"],
            "bta_indication_detail": indication_detail,
            "bta_percent_change": round(pct_change, 2),
            "bta_nct_id": c.get("clinical_trial_nct_id", ""),
            "bta_sentiment": c.get("sentiment", ""),
            "bta_dataset": c.get("dataset", ""),
        }

        scenarios.append(scenario)

    print(f"\nTransformed {len(scenarios)} scenarios")
    print(f"Skipped: {skipped}")

    # Stats
    disease_counts = {}
    line_counts = {}
    for s in scenarios:
        disease_counts[s["disease"]] = disease_counts.get(s["disease"], 0) + 1
        line_counts[s["line"]] = line_counts.get(s["line"], 0) + 1

    print("\n=== Disease Distribution ===")
    for d, count in sorted(disease_counts.items(), key=lambda x: -x[1]):
        print(f"  {d}: {count}")

    print("\n=== Line Distribution ===")
    for l, count in sorted(line_counts.items(), key=lambda x: -x[1]):
        print(f"  {l}: {count}")

    # Save full dataset
    out_path = DATA_DIR / "bta_scenarios.json"
    with open(out_path, "w") as f:
        json.dump(scenarios, f, indent=2)
    print(f"\nSaved {len(scenarios)} scenarios to {out_path}")

    # Also create an oncology-only subset (scenarios with SOC data)
    SOC_DISEASES = {
        "Biliary", "Bladder", "Breast", "CRC", "Cervical", "DLBCL",
        "Endometrial", "Esophageal", "Gastric", "Glioma", "HCC", "HNSCC",
        "Leukemia", "Lymphoma", "Melanoma", "Mesothelioma", "Myeloma",
        "NET", "NSCLC", "Ovarian", "PDAC", "Prostate", "RCC", "SCLC",
        "Sarcoma", "SkinCancer", "SolidTumor", "Thyroid",
    }

    onc_scenarios = [s for s in scenarios if s["disease"] in SOC_DISEASES]
    onc_path = DATA_DIR / "bta_scenarios_oncology.json"
    with open(onc_path, "w") as f:
        json.dump(onc_scenarios, f, indent=2)
    print(f"Saved {len(onc_scenarios)} oncology scenarios to {onc_path}")

    # Create a curated 10-stock subset for quick demo runs
    # Pick diverse oncology catalysts with clear moves and SOC coverage
    demo_diseases = ["NSCLC", "Melanoma", "Breast", "CRC", "PDAC",
                     "RCC", "Bladder", "HNSCC", "HCC", "Myeloma"]
    demo = []
    used_diseases = set()

    # First pass: pick one from each disease with large, clear moves
    for s in sorted(onc_scenarios, key=lambda x: abs(x["bta_percent_change"]), reverse=True):
        if s["disease"] in demo_diseases and s["disease"] not in used_diseases:
            if abs(s["bta_percent_change"]) > 5:  # Clear signal
                demo.append(s)
                used_diseases.add(s["disease"])
        if len(demo) >= 10:
            break

    # Sort demo by date
    demo.sort(key=lambda x: x["catalyst_date"])

    demo_path = DATA_DIR / "bta_scenarios_demo.json"
    with open(demo_path, "w") as f:
        json.dump(demo, f, indent=2)
    print(f"Saved {len(demo)} demo scenarios to {demo_path}")

    # Print demo picks
    print("\n=== Demo Scenarios ===")
    for s in demo:
        print(f"  {s['ticker']:6s} | {s['disease']:12s} {s['line']:4s} | {s['phase']:10s} | {s['bta_percent_change']:+6.1f}% | {s['drug_name']}")


if __name__ == "__main__":
    main()
