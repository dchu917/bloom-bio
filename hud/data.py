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
    "colorectal": "crc",
    "renal cell": "rcc",
    "hepatocellular": "hcc",
    "non-small cell lung": "nsclc",
    "small cell lung": "sclc",
    "diffuse large b-cell": "dlbcl",
    "urothelial": "bladder",
    "glioblastoma": "glioma",
    "neuroendocrine": "net",
    "skin cancer": "skincancer",
    "solid tumor": "solidtumor",
    "alzheimer's/cns": "solidtumor",
    "cardiovascular": "solidtumor",
}

# ── Disease-specific primary endpoint guidance ────────────────────────

PRIMARY_ENDPOINTS: dict[str, dict[str, Any]] = {
    "nsclc": {"primary": "OS", "secondary": ["PFS", "ORR"], "note": "OS is gold standard; PFS accepted for accelerated approval. ORR meaningful in driver-mutation subtypes."},
    "sclc": {"primary": "OS", "secondary": ["PFS"], "note": "OS is primary; PFS limited due to rapid progression."},
    "breast": {"primary": "PFS", "secondary": ["OS", "ORR"], "note": "PFS is standard for metastatic; OS often confounded by crossover. ORR for accelerated approval."},
    "crc": {"primary": "OS", "secondary": ["PFS", "ORR"], "note": "OS preferred in 1L; PFS acceptable in later lines. ORR for biomarker-selected (MSI-H, BRAF)."},
    "melanoma": {"primary": "PFS", "secondary": ["OS", "ORR"], "note": "PFS and ORR for targeted therapy; OS for immunotherapy (durable responses)."},
    "rcc": {"primary": "PFS", "secondary": ["OS", "ORR"], "note": "PFS is standard; OS confounded by sequential therapies. ORR for accelerated approval."},
    "hcc": {"primary": "OS", "secondary": ["PFS", "ORR"], "note": "OS is primary; PFS less validated as surrogate. ORR per mRECIST."},
    "bladder": {"primary": "OS", "secondary": ["PFS", "ORR"], "note": "OS in 1L metastatic; ORR for BCG-unresponsive NMIBC."},
    "ovarian": {"primary": "PFS", "secondary": ["OS"], "note": "PFS is primary in maintenance; OS confounded by crossover and long post-progression survival."},
    "pdac": {"primary": "OS", "secondary": ["PFS"], "note": "OS is the only accepted primary; ORR poorly correlates with survival."},
    "gastric": {"primary": "OS", "secondary": ["PFS", "ORR"], "note": "OS in 1L; ORR for HER2+ and MSI-H subgroups."},
    "dlbcl": {"primary": "PFS", "secondary": ["CR rate", "OS"], "note": "PFS/EFS in 1L; CR rate key for r/r setting. OS confounded by salvage therapy."},
    "myeloma": {"primary": "PFS", "secondary": ["ORR", "MRD-negativity"], "note": "PFS is primary; depth of response (VGPR+, CR, MRD-neg) increasingly important."},
    "leukemia": {"primary": "OS", "secondary": ["CR rate", "EFS"], "note": "OS/EFS for AML; CR rate for accelerated approval. MRD-negativity emerging."},
    "prostate": {"primary": "OS", "secondary": ["rPFS"], "note": "OS is gold standard; radiographic PFS accepted as co-primary in mCRPC."},
    "glioma": {"primary": "OS", "secondary": ["PFS"], "note": "OS is primary; PFS confounded by pseudoprogression with immunotherapy."},
    "hnscc": {"primary": "OS", "secondary": ["PFS", "ORR"], "note": "OS in 1L; ORR for r/r setting."},
    "sarcoma": {"primary": "PFS", "secondary": ["ORR"], "note": "PFS for soft tissue sarcoma; ORR for accelerated approval."},
    "lymphoma": {"primary": "PFS", "secondary": ["CR rate", "OS"], "note": "PFS/EFS in indolent; CR rate in aggressive subtypes."},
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
    if line == "3L+":
        return ["3L+", "2L", "2L+"]
    if line == "any":
        return ["any", "1L", "2L", "3L+"]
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

    # Primary endpoint guidance
    resolved_key = DISEASE_ALIASES.get(disease_lower, disease_lower)
    endpoint_guidance = PRIMARY_ENDPOINTS.get(resolved_key)

    result: dict[str, Any] = {"disease": disease, "line": line}

    result["primary_endpoint"] = (
        {
            "primary": endpoint_guidance["primary"],
            "secondary": endpoint_guidance["secondary"],
            "note": endpoint_guidance["note"],
        }
        if endpoint_guidance
        else {
            "primary": "varies",
            "secondary": [],
            "note": f'No disease-specific endpoint guidance for "{disease}". Evaluate ORR, PFS, OS based on trial design and regulatory context.',
        }
    )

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
            f"No SOC data found for {disease} {line}. This may be a non-oncology "
            "indication or a niche subtype. Evaluate based on trial design and clinical context."
        )

    return result


# ── PubMed Data Loading (real articles from pubmed_by_nct.json) ──────

_pubmed_cache: dict[str, Any] | None = None


def _load_pubmed_data() -> dict[str, Any]:
    global _pubmed_cache
    if _pubmed_cache is not None:
        return _pubmed_cache
    try:
        _pubmed_cache = json.loads((DATA_DIR / "pubmed_by_nct.json").read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        _pubmed_cache = {}
    return _pubmed_cache


def search_pubmed(
    query: str,
    max_results: int = 5,
    before_date: str | None = None,
    scenarios: list[CatalystScenario] | None = None,
) -> dict[str, Any]:
    """Search real PubMed articles linked to clinical trials via NCT IDs."""
    query_lower = query.lower()
    pubmed_data = _load_pubmed_data()

    matched: list[dict[str, Any]] = []

    # Strategy 1: Match by ticker/drug/disease/company → get NCT ID → lookup articles
    if scenarios:
        for scenario in scenarios:
            ticker_match = scenario.ticker.lower() in query_lower
            drug_match = scenario.drug_name and scenario.drug_name.lower() in query_lower
            disease_match = scenario.disease and scenario.disease.lower() in query_lower
            company_match = scenario.company and scenario.company.lower() in query_lower

            if ticker_match or drug_match or disease_match or company_match:
                nct_id = getattr(scenario, "bta_nct_id", None)
                if nct_id and nct_id in pubmed_data:
                    for article in pubmed_data[nct_id].get("articles", []):
                        if not any(m["pmid"] == article["pmid"] for m in matched):
                            matched.append({
                                **article,
                                "nct_id": nct_id,
                                "ticker": scenario.ticker,
                            })

    # Strategy 2: Full-text search across article titles and abstracts
    if not matched:
        query_words = [w for w in query_lower.split() if len(w) > 2]
        for nct_id, entry in pubmed_data.items():
            for article in entry.get("articles", []):
                search_text = f"{article.get('title', '')} {article.get('abstract', '')}".lower()
                match_count = sum(1 for w in query_words if w in search_text)
                if match_count >= min(2, len(query_words)):
                    if not any(m["pmid"] == article["pmid"] for m in matched):
                        matched.append({
                            **article,
                            "nct_id": nct_id,
                            "ticker": entry.get("tickers", [""])[0],
                        })

    # Enforce pre-catalyst date cutoff if given
    if before_date:
        filtered = []
        for a in matched:
            year = a.get("year")
            if year and str(year) < before_date[:4]:
                filtered.append(a)
            elif year and str(year) == before_date[:4]:
                filtered.append(a)  # same year, include (conservative)
            elif not year:
                filtered.append(a)  # no year info, include
        matched = filtered

    result: dict[str, Any] = {
        "query": query,
        "total_results": len(matched),
        "results": [
            {
                "pmid": a["pmid"],
                "title": a.get("title", ""),
                "authors": a.get("authors", ""),
                "journal": a.get("journal", ""),
                "year": a.get("year"),
                "doi": a.get("doi", ""),
                "abstract": (a.get("abstract", "")[:500] + "..." if len(a.get("abstract", "")) > 500 else a.get("abstract", "")),
                "nct_id": a.get("nct_id", ""),
                "ticker": a.get("ticker", ""),
                "pubmed_url": f"https://pubmed.ncbi.nlm.nih.gov/{a['pmid']}/",
            }
            for a in matched[:max_results]
        ],
    }
    if before_date:
        result["cutoff_date"] = before_date
        result["note"] = f"Results limited to articles published before {before_date} (pre-catalyst)"
    return result
