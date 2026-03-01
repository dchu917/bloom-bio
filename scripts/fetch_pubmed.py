#!/usr/bin/env python3
"""Fetch PubMed articles linked to NCT IDs from NCBI E-utilities.

For each NCT ID in the BTA scenarios, queries PubMed for associated
publications and saves the results as a JSON lookup table.

Usage: python3 scripts/fetch_pubmed.py
"""

import json
import time
import sys
import urllib.request
import urllib.parse
from pathlib import Path

DATA_DIR = Path(__file__).parent.parent / "app" / "public" / "data"
OUTPUT_FILE = DATA_DIR / "pubmed_by_nct.json"

EUTILS_BASE = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils"


def search_pubmed_by_nct(nct_id: str) -> list[str]:
    """Search PubMed for articles linked to an NCT ID. Returns list of PMIDs."""
    params = urllib.parse.urlencode({
        "db": "pubmed",
        "term": f"{nct_id}[si]",  # [si] = secondary source ID (ClinicalTrials.gov)
        "retmode": "json",
        "retmax": 10,
    })
    url = f"{EUTILS_BASE}/esearch.fcgi?{params}"
    try:
        with urllib.request.urlopen(url, timeout=10) as resp:
            data = json.loads(resp.read())
            return data.get("esearchresult", {}).get("idlist", [])
    except Exception as e:
        print(f"  search error: {e}")
        return []


def fetch_pubmed_details(pmids: list[str]) -> list[dict]:
    """Fetch article details for a list of PMIDs."""
    if not pmids:
        return []
    params = urllib.parse.urlencode({
        "db": "pubmed",
        "id": ",".join(pmids),
        "retmode": "xml",
        "rettype": "abstract",
    })
    url = f"{EUTILS_BASE}/efetch.fcgi?{params}"
    try:
        with urllib.request.urlopen(url, timeout=15) as resp:
            xml_data = resp.read().decode("utf-8")
            return parse_pubmed_xml(xml_data)
    except Exception as e:
        print(f"  fetch error: {e}")
        return []


def parse_pubmed_xml(xml_str: str) -> list[dict]:
    """Parse PubMed XML to extract article metadata."""
    import xml.etree.ElementTree as ET
    articles = []
    try:
        root = ET.fromstring(xml_str)
    except ET.ParseError:
        return []

    for article_elem in root.findall(".//PubmedArticle"):
        try:
            medline = article_elem.find("MedlineCitation")
            if medline is None:
                continue
            pmid_elem = medline.find("PMID")
            pmid = pmid_elem.text if pmid_elem is not None else ""

            art = medline.find("Article")
            if art is None:
                continue

            title_elem = art.find("ArticleTitle")
            title = "".join(title_elem.itertext()) if title_elem is not None else ""

            # Journal
            journal_elem = art.find("Journal/Title")
            journal = journal_elem.text if journal_elem is not None else ""

            # Year
            year_elem = art.find("Journal/JournalIssue/PubDate/Year")
            year = int(year_elem.text) if year_elem is not None else None

            # Abstract
            abstract_parts = []
            abstract_elem = art.find("Abstract")
            if abstract_elem is not None:
                for text_elem in abstract_elem.findall("AbstractText"):
                    label = text_elem.get("Label", "")
                    text = "".join(text_elem.itertext())
                    if label:
                        abstract_parts.append(f"{label}: {text}")
                    else:
                        abstract_parts.append(text)
            abstract = " ".join(abstract_parts)

            # Authors (first 3 + et al.)
            author_list = art.find("AuthorList")
            authors = []
            if author_list is not None:
                for au in author_list.findall("Author"):
                    last = au.find("LastName")
                    init = au.find("Initials")
                    if last is not None and init is not None:
                        authors.append(f"{last.text} {init.text}")
            author_str = ", ".join(authors[:3])
            if len(authors) > 3:
                author_str += ", et al."

            # DOI
            doi = ""
            for id_elem in art.findall("ELocationID"):
                if id_elem.get("EIdType") == "doi":
                    doi = id_elem.text or ""

            articles.append({
                "pmid": pmid,
                "title": title,
                "authors": author_str,
                "journal": journal,
                "year": year,
                "doi": doi,
                "abstract": abstract[:1500] if abstract else "",
            })
        except Exception:
            continue

    return articles


def main():
    # Load all scenario files to collect unique NCT IDs
    nct_to_tickers: dict[str, list[str]] = {}
    for fname in ["bta_scenarios.json", "bta_scenarios_2023.json"]:
        path = DATA_DIR / fname
        if path.exists():
            with open(path) as f:
                scenarios = json.load(f)
            for s in scenarios:
                nct = s.get("bta_nct_id")
                if nct:
                    if nct not in nct_to_tickers:
                        nct_to_tickers[nct] = []
                    if s["ticker"] not in nct_to_tickers[nct]:
                        nct_to_tickers[nct].append(s["ticker"])

    nct_ids = sorted(nct_to_tickers.keys())
    print(f"Fetching PubMed articles for {len(nct_ids)} unique NCT IDs")

    results: dict[str, dict] = {}
    found = 0
    empty = 0

    for i, nct_id in enumerate(nct_ids):
        tickers = nct_to_tickers[nct_id]
        print(f"[{i+1}/{len(nct_ids)}] {nct_id} ({', '.join(tickers)}) ... ", end="", flush=True)

        pmids = search_pubmed_by_nct(nct_id)
        if pmids:
            articles = fetch_pubmed_details(pmids)
            results[nct_id] = {
                "nct_id": nct_id,
                "tickers": tickers,
                "pmids": pmids,
                "articles": articles,
            }
            found += 1
            print(f"{len(articles)} articles (PMIDs: {', '.join(pmids[:3])})")
        else:
            results[nct_id] = {
                "nct_id": nct_id,
                "tickers": tickers,
                "pmids": [],
                "articles": [],
            }
            empty += 1
            print("no articles")

        # NCBI rate limit: max 3 requests/second without API key
        time.sleep(0.4)

    # Save results
    with open(OUTPUT_FILE, "w") as f:
        json.dump(results, f, indent=2)

    print(f"\n{'='*60}")
    print(f"With articles: {found}")
    print(f"No articles:   {empty}")
    print(f"Total NCTs:    {len(nct_ids)}")
    print(f"Saved to: {OUTPUT_FILE}")


if __name__ == "__main__":
    main()
