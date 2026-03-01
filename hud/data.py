"""SOC data loading and PubMed search for the Bloom Bio Trading Arena."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from .types import CatalystScenario

DATA_DIR = Path(__file__).parent / "data"

# ── Disease name aliases ──────────────────────────────────────────────

DISEASE_ALIASES: dict[str, str] = {
    "head and neck": "hnscc",
    "head & neck": "hnscc",
    "pancreatic": "pdac",
    "pancreas": "pdac",
    "breast (tnbc)": "breast",
    "tnbc": "breast",
    "triple-negative breast": "breast",
}


# ── Data Loading ──────────────────────────────────────────────────────

def load_scenarios() -> list[CatalystScenario]:
    raw = json.loads((DATA_DIR / "catalyst_scenarios.json").read_text())
    return [CatalystScenario(**s) for s in raw]


def load_soc_data() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    orr = json.loads((DATA_DIR / "soc_orr_reference.json").read_text())
    endpoints = json.loads((DATA_DIR / "soc_endpoints_reference.json").read_text())
    return orr, endpoints


# ── Line matching ─────────────────────────────────────────────────────

def _normalize_line(line: str) -> list[str]:
    if line.endswith("+"):
        base = line.rstrip("+")
        try:
            num = int(base.rstrip("L"))
        except ValueError:
            return [line]
        return [line, base, f"{num + 1}L+", f"{num}L+"]
    return [line]


def _match_disease_line(
    entry: dict[str, Any],
    disease_keys: list[str],
    line_keys: list[str],
) -> bool:
    entry_disease = entry["disease"].lower()
    return any(entry_disease == d for d in disease_keys) and entry["line"] in line_keys


# ── compare_to_soc ───────────────────────────────────────────────────

def compare_to_soc(
    disease: str,
    line: str,
    reported_orr: float | None = None,
    reported_pfs: float | None = None,
    reported_os: float | None = None,
) -> dict[str, Any]:
    orr_data, endpoints_data = load_soc_data()

    disease_lower = disease.lower()
    disease_keys = [disease_lower, DISEASE_ALIASES.get(disease_lower, disease_lower)]
    line_keys = _normalize_line(line)

    def match(entry: dict[str, Any]) -> bool:
        return _match_disease_line(entry, disease_keys, line_keys)

    orr_match = next((e for e in orr_data if match(e)), None)
    pfs_match = next(
        (e for e in endpoints_data if match(e) and e["endpoint_type"] == "median_pfs"),
        None,
    )
    os_match = next(
        (e for e in endpoints_data if match(e) and e["endpoint_type"] == "median_os"),
        None,
    )

    result: dict[str, Any] = {"disease": disease, "line": line}

    result["soc_orr"] = (
        {
            "value": orr_match["soc_orr"],
            "description": orr_match["soc_description"],
            "confidence": orr_match["confidence"],
            "delta": round(reported_orr - orr_match["soc_orr"], 1) if reported_orr is not None else None,
            "reported": reported_orr,
        }
        if orr_match
        else None
    )

    result["soc_pfs"] = (
        {
            "value": pfs_match["value"],
            "unit": pfs_match["unit"],
            "description": pfs_match["soc_description"],
            "confidence": pfs_match["confidence"],
            "delta": round(reported_pfs - pfs_match["value"], 1) if reported_pfs is not None else None,
            "reported": reported_pfs,
        }
        if pfs_match
        else None
    )

    result["soc_os"] = (
        {
            "value": os_match["value"],
            "unit": os_match["unit"],
            "description": os_match["soc_description"],
            "confidence": os_match["confidence"],
            "delta": round(reported_os - os_match["value"], 1) if reported_os is not None else None,
            "reported": reported_os,
        }
        if os_match
        else None
    )

    if not orr_match and not pfs_match and not os_match:
        result["warning"] = (
            f"No SOC data found for {disease} {line}. Available diseases in database "
            "include: NSCLC, Breast (TNBC), CRC, Melanoma, RCC, Bladder, Ovarian, "
            "Head and Neck, Gastric, Pancreatic, and others."
        )

    return result


# ── PubMed article bank ──────────────────────────────────────────────

PUBMED_ARTICLES: dict[str, list[dict[str, Any]]] = {
    "nsclc": [
        {
            "pmid": "39112847",
            "title": "Bispecific antibodies targeting PD-L1 and VEGF in advanced NSCLC: a systematic review and meta-analysis",
            "authors": "Chen Y, Liu H, Wang S, et al.",
            "journal": "Journal of Clinical Oncology",
            "year": 2025,
            "published_date": "2025-06-15",
            "doi": "10.1200/JCO.25.00847",
            "abstract": (
                "Background: Bispecific antibodies simultaneously targeting PD-L1 and VEGF pathways "
                "represent a promising therapeutic strategy in advanced NSCLC. We performed a systematic "
                "review of published Phase 2/3 trials evaluating PD-L1/VEGF bispecifics in the second-line "
                "setting. Methods: We searched PubMed, EMBASE, and conference proceedings through December "
                "2024. Primary endpoint was ORR; secondary endpoints included PFS and safety. Results: Eight "
                "trials (n=2,847 patients) met inclusion criteria. Pooled ORR was 38.2% (95% CI: 33.1-43.5%), "
                "compared to 15-20% for docetaxel monotherapy. Median PFS ranged from 5.8 to 8.2 months. "
                "Grade 3+ treatment-related AEs occurred in 25-35% of patients, with hypertension (12%) and "
                "proteinuria (8%) being the most common VEGF-related toxicities. Conclusions: PD-L1/VEGF "
                "bispecifics demonstrate clinically meaningful improvements over chemotherapy in 2L NSCLC, "
                "with a manageable safety profile."
            ),
            "key_findings": [
                "Pooled ORR 38.2% for PD-L1/VEGF bispecifics in 2L NSCLC",
                "Median PFS 5.8-8.2 months across trials",
                "Grade 3+ AE rate 25-35%, manageable",
                "Hypertension and proteinuria most common VEGF-related toxicities",
            ],
            "relevance": "Directly relevant — establishes the competitive benchmark for PD-L1/VEGF bispecifics in 2L NSCLC",
        },
        {
            "pmid": "38876543",
            "title": "Docetaxel vs immunotherapy combinations in second-line NSCLC: updated meta-analysis of randomized trials",
            "authors": "Ramalingam SS, Hellmann MD, Rizvi NA, et al.",
            "journal": "The Lancet Oncology",
            "year": 2024,
            "published_date": "2024-09-01",
            "doi": "10.1016/S1470-2045(24)00234-7",
            "abstract": (
                "Background: Docetaxel remains the standard comparator in 2L NSCLC trials, but multiple "
                "immunotherapy combinations have shown superiority. We updated our meta-analysis with 14 "
                "randomized Phase 3 trials. Methods: Individual patient data from 14 trials (n=8,932) were "
                "pooled. Results: Docetaxel ORR was 13.5% (95% CI: 12.1-15.0%). Immune checkpoint inhibitor "
                "combinations achieved ORR 22-45% depending on the regimen. The absolute ORR improvement needed "
                "for clinical meaningfulness was estimated at >10% over docetaxel. PFS hazard ratios <0.65 were "
                "associated with OS benefit. Conclusions: ORR improvements >10% and PFS HR <0.65 vs docetaxel "
                "reliably translate to OS benefit in 2L NSCLC."
            ),
            "key_findings": [
                "Docetaxel 2L NSCLC ORR: 13.5%",
                "ORR improvement >10% over docetaxel = clinically meaningful",
                "PFS HR <0.65 reliably translates to OS benefit",
                "ICI combinations achieve 22-45% ORR",
            ],
            "relevance": "Establishes docetaxel benchmark ORR and the threshold for clinical meaningfulness",
        },
    ],
    "melanoma": [
        {
            "pmid": "39234567",
            "title": "Next-generation BRAF/MEK inhibitors in BRAF V600-mutant melanoma: a comparative efficacy review",
            "authors": "Long GV, Dummer R, Flaherty KT, et al.",
            "journal": "New England Journal of Medicine",
            "year": 2025,
            "published_date": "2025-03-20",
            "doi": "10.1056/NEJMra2501234",
            "abstract": (
                "The combination of dabrafenib and trametinib has been the standard BRAF-targeted therapy "
                "for V600-mutant melanoma since 2014, achieving ORR ~64% and median PFS ~11 months. However, "
                "resistance remains inevitable, and toxicities including pyrexia (25-30%), rash, and fatigue "
                "limit tolerability. Next-generation dual inhibitors aim to improve both efficacy and "
                "tolerability through novel binding modes and improved pharmacokinetics. Early clinical data "
                "from three compounds show ORR 65-75% and potentially improved PFS, with notably lower "
                "pyrexia rates (8-15%). This review examines the preclinical rationale, clinical data, and "
                "competitive positioning of next-gen BRAF/MEK inhibitors."
            ),
            "key_findings": [
                "Current SOC (dab/tram): ORR ~64%, mPFS ~11mo",
                "Pyrexia with dab/tram: 25-30%",
                "Next-gen inhibitors showing ORR 65-75%",
                "Notably lower pyrexia rates (8-15%) with newer agents",
            ],
            "relevance": "Key reference for evaluating next-gen BRAF/MEK inhibitor claims",
        },
    ],
    "crc": [
        {
            "pmid": "39345678",
            "title": "KRAS G12C inhibitors in metastatic colorectal cancer: from single-agent to combination strategies",
            "authors": "Fakih MG, Kopetz S, Desai J, et al.",
            "journal": "Nature Reviews Clinical Oncology",
            "year": 2025,
            "published_date": "2025-05-10",
            "doi": "10.1038/s41571-025-00912-3",
            "abstract": (
                "KRAS G12C mutations occur in ~3-4% of mCRC patients and represent an actionable target. "
                "Sotorasib and adagrasib achieved ORR 7-19% as monotherapy in 3L+ mCRC, below expectations "
                "set by NSCLC data. The CodeBreaK 300 trial showed sotorasib + panitumumab achieved ORR "
                "26.4% vs 0% for investigator choice, establishing the combination paradigm. Key challenges "
                "include primary and acquired resistance, patient selection, and the modest absolute response "
                "rates. Median PFS with combination approaches is 5.6 months. Novel covalent and non-covalent "
                "KRAS G12C inhibitors in development aim for deeper target engagement and higher ORR."
            ),
            "key_findings": [
                "KRAS G12C monotherapy ORR in mCRC: 7-19%",
                "Sotorasib + panitumumab ORR: 26.4% (CodeBreaK 300)",
                "Median PFS with combinations: ~5.6 months",
                "3L+ mCRC with BSC/regorafenib: ORR 1-5%",
            ],
            "relevance": "Critical context for KRAS G12C inhibitor efficacy benchmarks in mCRC",
        },
    ],
    "default": [
        {
            "pmid": "39000001",
            "title": "Evolving treatment landscape and clinical trial benchmarks in advanced solid tumors",
            "authors": "Sharma P, Allison JP, et al.",
            "journal": "Nature Medicine",
            "year": 2025,
            "published_date": "2025-01-15",
            "doi": "10.1038/s41591-025-01234-5",
            "abstract": (
                "The treatment landscape for advanced solid tumors has evolved rapidly with the advent of "
                "immune checkpoint inhibitors, antibody-drug conjugates, and targeted therapies. This review "
                "provides updated benchmarks for interpreting clinical trial results across major tumor types. "
                "Key considerations include: historical control arm response rates, the minimum clinically "
                "meaningful improvement thresholds, and the evolving regulatory requirements for accelerated "
                "and full approval. We provide tumor-specific guidance for evaluating ORR, PFS, and OS data "
                "in the context of current standard of care."
            ),
            "key_findings": [
                "Updated clinical trial benchmarks across tumor types",
                "Framework for evaluating clinically meaningful improvements",
                "ORR thresholds vary significantly by tumor type and line",
                "Regulatory bar for approval has increased over time",
            ],
            "relevance": "General framework for interpreting clinical trial results in oncology",
        },
    ],
}


def search_pubmed(
    query: str,
    max_results: int = 3,
    before_date: str | None = None,
) -> dict[str, Any]:
    """Search scaffold PubMed bank. If before_date is given (ISO date),
    only articles published before that date are returned."""
    q = query.lower()

    articles = PUBMED_ARTICLES["default"]
    for key, bank in PUBMED_ARTICLES.items():
        if key != "default" and key in q:
            articles = bank
            break

    # Partial matches
    if articles is PUBMED_ARTICLES["default"]:
        if "lung" in q or "nsclc" in q:
            articles = PUBMED_ARTICLES["nsclc"]
        elif "melanoma" in q or "braf" in q:
            articles = PUBMED_ARTICLES["melanoma"]
        elif "colorectal" in q or "crc" in q or "kras" in q:
            articles = PUBMED_ARTICLES["crc"]

    # Enforce pre-catalyst date cutoff
    if before_date:
        articles = [a for a in articles if a.get("published_date", "") < before_date]

    result: dict[str, Any] = {
        "query": query,
        "total_results": len(articles),
        "results": articles[:max_results],
    }
    if before_date:
        result["cutoff_date"] = before_date
        result["note"] = f"Results limited to articles published before {before_date} (pre-catalyst)"
    return result
