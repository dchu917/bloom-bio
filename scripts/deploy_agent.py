"""
Deploy Agent — Browser-based monitoring for biotech catalysts.

Uses browser-use to visit FDA, SEC/PR Newswire, and PubMed,
searching for new catalysts matching the deployed strategy.

Emits JSON-line events to stdout for the Next.js API route to parse.
"""

import asyncio
import json
import os
import sys
import base64
import time
from typing import Literal

# ── JSON-line event emitter ──────────────────────────────────────────

SourceType = Literal["fda", "sec", "pubmed"]


def emit(event: dict):
    """Write a JSON event to stdout (one line)."""
    print(json.dumps(event), flush=True)


def emit_status(message: str, source: SourceType | None = None):
    ev = {"type": "status", "message": message}
    if source:
        ev["source"] = source
    emit(ev)


def emit_browser_action(action: str, url: str, source: SourceType):
    emit({"type": "browser_action", "action": action, "url": url, "source": source})


def emit_thinking(content: str, source: SourceType):
    emit({"type": "thinking", "content": content, "source": source})


def emit_screenshot(image_base64: str, source: SourceType):
    emit({"type": "screenshot", "image_base64": image_base64, "source": source})


def emit_finding(title: str, summary: str, url: str, source: SourceType, relevance: float):
    emit({
        "type": "finding",
        "title": title,
        "summary": summary,
        "url": url,
        "source": source,
        "relevance": relevance,
    })


def emit_error(message: str, source: SourceType | None = None):
    ev = {"type": "error", "message": message}
    if source:
        ev["source"] = source
    emit(ev)


def emit_done(message: str = "Monitoring complete"):
    emit({"type": "done", "message": message})


# ── Screenshot helper ────────────────────────────────────────────────

async def take_screenshot(page, source: SourceType):
    """Take a screenshot and emit it as a base64 event."""
    try:
        screenshot_bytes = await page.screenshot(type="jpeg", quality=60)
        b64 = base64.b64encode(screenshot_bytes).decode("utf-8")
        emit_screenshot(b64, source)
    except Exception:
        pass  # screenshots are best-effort


# ── Source monitors ──────────────────────────────────────────────────

async def monitor_fda(browser, strategy_prompt: str):
    """Monitor FDA press announcements and ClinicalTrials.gov."""
    source: SourceType = "fda"
    context = await browser.new_context()
    page = await context.new_page()

    try:
        # Step 1: FDA Press Announcements
        emit_status("Navigating to FDA press announcements...", source)
        emit_browser_action("navigate", "https://www.fda.gov/news-events/press-announcements", source)
        await page.goto("https://www.fda.gov/news-events/press-announcements", timeout=30000)
        await page.wait_for_load_state("domcontentloaded")
        await asyncio.sleep(2)
        await take_screenshot(page, source)

        emit_thinking("Scanning FDA press announcements for recent drug approvals and regulatory actions...", source)

        # Extract press announcement titles
        announcements = await page.query_selector_all(".views-row .field-content a, .view-content a")
        titles = []
        for ann in announcements[:10]:
            text = await ann.text_content()
            href = await ann.get_attribute("href")
            if text and text.strip():
                titles.append({"title": text.strip(), "href": href or ""})

        for item in titles[:5]:
            title = item["title"]
            href = item["href"]
            if not href.startswith("http"):
                href = f"https://www.fda.gov{href}"

            # Check relevance to biotech/pharma
            biotech_keywords = ["approv", "drug", "biologic", "cancer", "therapy", "treatment", "trial", "oncology"]
            relevance = sum(1 for kw in biotech_keywords if kw.lower() in title.lower()) / len(biotech_keywords)

            if relevance > 0:
                emit_finding(
                    title=title,
                    summary=f"FDA announcement potentially relevant to biotech catalyst monitoring.",
                    url=href,
                    source=source,
                    relevance=round(relevance, 2),
                )

        # Step 2: ClinicalTrials.gov
        emit_status("Navigating to ClinicalTrials.gov...", source)
        ct_url = "https://clinicaltrials.gov/search?cond=Cancer&aggFilters=phase:3,status:com&sort=LastUpdatePostDate"
        emit_browser_action("navigate", ct_url, source)
        await page.goto(ct_url, timeout=30000)
        await page.wait_for_load_state("domcontentloaded")
        await asyncio.sleep(3)
        await take_screenshot(page, source)

        emit_thinking("Checking recently completed Phase 3 oncology trials for potential catalyst events...", source)

        # Extract trial listings
        trials = await page.query_selector_all("[data-testid='search-result'], .results-list .ct-list-item, .search-results-item")
        for trial in trials[:5]:
            text = await trial.text_content()
            if text and text.strip():
                trial_text = text.strip()[:200]
                emit_finding(
                    title=trial_text[:80],
                    summary=trial_text,
                    url=ct_url,
                    source=source,
                    relevance=0.6,
                )

        emit_status("FDA monitoring sweep complete", source)

    except Exception as e:
        emit_error(f"FDA monitoring error: {str(e)}", source)
    finally:
        await context.close()


async def monitor_sec(browser, strategy_prompt: str):
    """Monitor SEC EDGAR and PR Newswire for biotech filings/news."""
    source: SourceType = "sec"
    context = await browser.new_context()
    page = await context.new_page()

    try:
        # Step 1: SEC EDGAR full-text search for biotech 8-K filings
        emit_status("Navigating to SEC EDGAR...", source)
        sec_url = "https://efts.sec.gov/LATEST/search-index?q=%22clinical+trial%22+%22phase+3%22&dateRange=custom&startdt=2025-01-01&forms=8-K"
        edgar_search = "https://efts.sec.gov/LATEST/search-index?q=%22phase+3%22+%22results%22&forms=8-K"
        display_url = "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&type=8-K&dateb=&owner=include&count=20&search_text=&action=getcompany"
        emit_browser_action("navigate", display_url, source)
        await page.goto(display_url, timeout=30000)
        await page.wait_for_load_state("domcontentloaded")
        await asyncio.sleep(2)
        await take_screenshot(page, source)

        emit_thinking("Scanning SEC EDGAR for recent 8-K filings from biotech companies with clinical trial results...", source)

        # Try to extract filing entries
        entries = await page.query_selector_all("table tr, .filing-entry, [data-testid='filing-row']")
        for entry in entries[:8]:
            text = await entry.text_content()
            if text and "8-K" in text:
                entry_text = text.strip()[:200]
                emit_finding(
                    title=entry_text[:80],
                    summary=entry_text,
                    url=display_url,
                    source=source,
                    relevance=0.5,
                )

        # Step 2: PR Newswire biotech news
        emit_status("Navigating to PR Newswire biotech news...", source)
        pr_url = "https://www.prnewswire.com/news-releases/news-releases-list/?page=1&pagesize=20&category=health&subcategory=biotechnology"
        emit_browser_action("navigate", pr_url, source)
        await page.goto(pr_url, timeout=30000)
        await page.wait_for_load_state("domcontentloaded")
        await asyncio.sleep(2)
        await take_screenshot(page, source)

        emit_thinking("Reviewing PR Newswire biotech press releases for catalyst-relevant announcements...", source)

        releases = await page.query_selector_all(".newsreleaseconsolidatelink a, .card a, article a")
        for release in releases[:5]:
            text = await release.text_content()
            href = await release.get_attribute("href")
            if text and text.strip() and len(text.strip()) > 20:
                if href and not href.startswith("http"):
                    href = f"https://www.prnewswire.com{href}"
                catalyst_keywords = ["trial", "phase", "data", "results", "fda", "approval", "endpoint"]
                relevance = sum(1 for kw in catalyst_keywords if kw.lower() in text.lower()) / len(catalyst_keywords)
                if relevance > 0:
                    emit_finding(
                        title=text.strip()[:100],
                        summary=f"Biotech press release from PR Newswire.",
                        url=href or pr_url,
                        source=source,
                        relevance=round(relevance, 2),
                    )

        emit_status("SEC/PR monitoring sweep complete", source)

    except Exception as e:
        emit_error(f"SEC monitoring error: {str(e)}", source)
    finally:
        await context.close()


async def monitor_pubmed(browser, strategy_prompt: str):
    """Monitor PubMed for recent oncology clinical trial publications."""
    source: SourceType = "pubmed"
    context = await browser.new_context()
    page = await context.new_page()

    try:
        emit_status("Navigating to PubMed...", source)
        query = "cancer phase 3 clinical trial results"
        pubmed_url = f"https://pubmed.ncbi.nlm.nih.gov/?term={query.replace(' ', '+')}&sort=date&size=10"
        emit_browser_action("navigate", pubmed_url, source)
        await page.goto(pubmed_url, timeout=30000)
        await page.wait_for_load_state("domcontentloaded")
        await asyncio.sleep(3)
        await take_screenshot(page, source)

        emit_thinking("Searching PubMed for recently published Phase 3 oncology trial results...", source)

        # Extract article listings
        articles = await page.query_selector_all(".docsum-content, .results-article")
        for article in articles[:8]:
            title_el = await article.query_selector(".docsum-title, .title")
            citation_el = await article.query_selector(".docsum-citation, .citation")
            link_el = await article.query_selector("a")

            title = ""
            if title_el:
                title = (await title_el.text_content() or "").strip()

            citation = ""
            if citation_el:
                citation = (await citation_el.text_content() or "").strip()

            href = ""
            if link_el:
                href = await link_el.get_attribute("href") or ""
                if href and not href.startswith("http"):
                    href = f"https://pubmed.ncbi.nlm.nih.gov{href}"

            if title:
                # Score relevance based on oncology/trial keywords
                relevance_keywords = ["phase 3", "phase III", "overall survival", "progression-free", "randomized", "efficacy", "endpoint", "ORR"]
                full_text = f"{title} {citation}".lower()
                relevance = sum(1 for kw in relevance_keywords if kw.lower() in full_text) / len(relevance_keywords)

                emit_finding(
                    title=title[:120],
                    summary=citation[:200] if citation else "PubMed publication",
                    url=href,
                    source=source,
                    relevance=round(max(relevance, 0.3), 2),
                )

        emit_status("PubMed monitoring sweep complete", source)

    except Exception as e:
        emit_error(f"PubMed monitoring error: {str(e)}", source)
    finally:
        await context.close()


# ── Main ─────────────────────────────────────────────────────────────

async def main():
    strategy_name = os.environ.get("STRATEGY_NAME", "Unnamed Strategy")
    strategy_prompt = os.environ.get("STRATEGY_PROMPT", "")

    emit_status(f"Initializing deploy agent for \"{strategy_name}\"...")
    emit_thinking(
        f"Starting live monitoring across FDA, SEC, and PubMed. "
        f"Strategy context: {strategy_prompt[:200] if strategy_prompt else 'No specific strategy prompt provided.'}",
        "fda",
    )

    try:
        from playwright.async_api import async_playwright
    except ImportError:
        emit_error("playwright is not installed. Run: pip install playwright && playwright install chromium")
        emit_done("Monitoring failed — missing dependencies")
        return

    async with async_playwright() as p:
        emit_status("Launching browser...")
        browser = await p.chromium.launch(headless=True)

        try:
            # Monitor sources sequentially
            sources = [
                ("FDA / ClinicalTrials.gov", monitor_fda),
                ("SEC / PR Newswire", monitor_sec),
                ("PubMed", monitor_pubmed),
            ]

            for name, monitor_fn in sources:
                emit_status(f"Starting {name} monitoring...")
                await monitor_fn(browser, strategy_prompt)
                await asyncio.sleep(1)

        except Exception as e:
            emit_error(f"Unexpected error: {str(e)}")
        finally:
            await browser.close()

    emit_done("All source monitoring complete")


if __name__ == "__main__":
    asyncio.run(main())
