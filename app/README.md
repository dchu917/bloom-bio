# Bloom Bio — Biotech Trading Arena

An RL-style trading environment where an LLM agent analyzes biotech clinical trial catalysts, compares them against standard-of-care benchmarks, and trades a $100M portfolio using stocks and options.

## Quick Start

```bash
cd app
npm install
cp .env.local.example .env.local  # add your API keys
npm run dev
```

Open [http://localhost:3000/trading-arena](http://localhost:3000/trading-arena) to start.

## Architecture

```
Next.js Frontend (trading-arena page)
  ↕ SSE (Server-Sent Events)
Next.js API Route (/api/agent/run)
  ↕ Azure OpenAI REST API (GPT-5 with function calling)
LLM Agent (reasoning + tool calls)
```

### Pages

| Route | Description |
|---|---|
| `/` | Overview dashboard |
| `/soc-reference` | SOC reference data browser |
| `/trading-arena` | Live agent trading environment |
| `/strategies` | Create and manage custom strategy prompts |
| `/leaderboard` | Compare performance across strategy runs |

### Key Files

| File | Purpose |
|---|---|
| `src/lib/agent/runner.ts` | Agentic loop — calls LLM, handles tool use cycle |
| `src/lib/agent/tools.ts` | Tool definitions + implementations |
| `src/lib/agent/system-prompt.ts` | Agent system prompt builder |
| `src/lib/agent/types.ts` | All shared TypeScript types |
| `src/lib/trading/portfolio.ts` | Portfolio engine (stocks + options) |
| `src/lib/validation.ts` | Data validation utilities |
| `src/app/api/agent/run/route.ts` | SSE streaming API endpoint |
| `public/data/catalyst_scenarios.json` | Catalyst scenario definitions |
| `public/data/soc_orr_reference.json` | SOC ORR benchmarks |
| `public/data/soc_endpoints_reference.json` | SOC PFS/OS benchmarks |

## Data Validation

Run the validation script to verify data integrity and SOC cross-references:

```bash
cd app
npx tsx src/lib/validation.ts
```

This checks:
- All required fields are present and correctly typed
- Ticker formats, date formats, and value ranges
- No duplicate tickers or IDs
- Every catalyst scenario has matching SOC data (via alias resolution)
- Price and market cap sanity checks

Always run this after modifying `catalyst_scenarios.json` or SOC data files.

## Connecting to Real Data Sources

The app currently uses scaffold (fictional) data for demo purposes. Below is how to swap each data source for real ones.

### 1. Stock Prices — Real-Time Quotes

**Current**: Static `pre_price` and `post_price` in `catalyst_scenarios.json`.

**To connect real data**:

Create a price fetching module (e.g., using Alpha Vantage, Yahoo Finance, or Polygon.io):

```typescript
// src/lib/data/prices.ts

// Option A: Alpha Vantage (free API key at alphavantage.co)
export async function getStockPrice(ticker: string): Promise<number> {
  const res = await fetch(
    `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${ticker}&apikey=${process.env.ALPHA_VANTAGE_KEY}`
  );
  const data = await res.json();
  return parseFloat(data["Global Quote"]["05. price"]);
}

// Option B: Yahoo Finance (via unofficial API)
export async function getYahooPrice(ticker: string): Promise<number> {
  const res = await fetch(
    `https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?interval=1d&range=1d`
  );
  const data = await res.json();
  return data.chart.result[0].meta.regularMarketPrice;
}

// Option C: Polygon.io (free tier at polygon.io)
export async function getPolygonPrice(ticker: string): Promise<number> {
  const res = await fetch(
    `https://api.polygon.io/v2/aggs/ticker/${ticker}/prev?apiKey=${process.env.POLYGON_API_KEY}`
  );
  const data = await res.json();
  return data.results[0].c; // closing price
}
```

Then update `catalyst_scenarios.json` to use real tickers and call the price API in the runner or tools:

```typescript
// In tools.ts handleGetStockInfo, add live price fetch:
const livePrice = await getStockPrice(scenario.ticker);
```

**Env vars needed**: Add `ALPHA_VANTAGE_KEY` or `POLYGON_API_KEY` to `.env.local`.

### 2. Catalyst Events — Real Clinical Trial Data

**Current**: Fictional scenarios in `public/data/catalyst_scenarios.json`.

**To connect real data**, source catalysts from:

- **ClinicalTrials.gov API** (free):
  ```
  https://clinicaltrials.gov/api/v2/studies?query.term=NSCLC+phase+3&filter.overallStatus=COMPLETED
  ```

- **SEC EDGAR** for press releases:
  ```
  https://efts.sec.gov/LATEST/search-index?q=%22phase+3%22+%22primary+endpoint%22&dateRange=custom&startdt=2025-01-01
  ```

- **BioPharmCatalyst** (subscription): Provides structured catalyst calendar data.

Map the real data to the `CatalystScenario` interface:

```typescript
interface CatalystScenario {
  id: string;              // unique ID
  ticker: string;          // real ticker (e.g., "MRNA")
  company: string;         // company name
  disease: string;         // must match SOC data keys (see aliases in tools.ts)
  line: string;            // "1L", "2L", "2L+", "3L+"
  phase: string;           // "Phase 1", "Phase 2", "Phase 3"
  trial_name: string;      // NCT number or trial name
  drug_name: string;       // drug/compound name
  mechanism: string;       // MOA description
  reported_orr: number;    // ORR percentage (0-100)
  reported_median_pfs: number | null;  // months, or null if not reported
  reported_median_os: number | null;   // months, or null if not reported
  pre_price: number;       // stock price before catalyst
  post_price: number;      // stock price after catalyst (for reward calc)
  market_cap_mm: number;   // market cap in millions
  catalyst_date: string;   // "YYYY-MM-DD"
  press_release_summary: string;  // text summary of results
  difficulty: "easy" | "medium" | "hard";
}
```

**Disease name aliases** are handled automatically in `tools.ts`. Supported aliases:
- "Head and Neck" → "HNSCC"
- "Pancreatic" → "PDAC"
- "Breast (TNBC)" → "Breast"
- Line "2L+" matches both "2L" and "3L+" in SOC data

### 3. PubMed Articles — Real NCBI E-Utilities API

**Current**: Scaffold articles in `tools.ts` (`PUBMED_ARTICLES` constant).

**To connect real PubMed**, replace `handleSearchPubmed` in `tools.ts`:

```typescript
async function handleSearchPubmed(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const query = input.query as string;
  const maxResults = (input.max_results as number) || 5;

  // Step 1: Search for PMIDs
  const searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=${maxResults}&term=${encodeURIComponent(query)}`;
  const searchRes = await fetch(searchUrl);
  const searchData = await searchRes.json();
  const pmids: string[] = searchData.esearchresult.idlist;

  if (pmids.length === 0) {
    return { query, total_results: 0, results: [] };
  }

  // Step 2: Fetch article details
  const fetchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&retmode=xml&id=${pmids.join(",")}`;
  const fetchRes = await fetch(fetchUrl);
  const xml = await fetchRes.text();

  // Parse XML (use a library like fast-xml-parser)
  // ... extract title, authors, journal, year, abstract, DOI

  return {
    query,
    total_results: pmids.length,
    results: articles,
  };
}
```

**No API key needed** — NCBI E-utilities are free. For higher rate limits, register for an API key at [ncbi.nlm.nih.gov/account](https://www.ncbi.nlm.nih.gov/account/) and add `&api_key=YOUR_KEY` to requests.

**Important**: If using real PubMed, you need to make `handleSearchPubmed` async and update `handleToolCall` to be async as well. This requires corresponding changes in `runner.ts`.

### 4. SOC Benchmarks — Updating Reference Data

**Current**: `soc_orr_reference.json` and `soc_endpoints_reference.json` contain curated benchmarks.

**To update**:

1. Edit the JSON files directly. Schema for ORR:
   ```json
   {
     "disease": "NSCLC",
     "line": "2L",
     "soc_orr": 15.0,
     "soc_description": "Docetaxel monotherapy",
     "confidence": "high",
     "notes": "Based on multiple Phase 3 trials"
   }
   ```

2. Schema for endpoints (PFS/OS):
   ```json
   {
     "disease": "NSCLC",
     "line": "2L",
     "endpoint_type": "median_pfs",
     "endpoint_label": "Median PFS",
     "unit": "months",
     "value": 4.0,
     "soc_description": "Docetaxel monotherapy",
     "confidence": "high"
   }
   ```

3. Sources for SOC data:
   - NCCN Clinical Practice Guidelines
   - FDA drug labels (accessdata.fda.gov)
   - Published meta-analyses
   - UpToDate / Lexicomp

4. After updating, run validation to verify cross-references:
   ```bash
   npx tsx src/lib/validation.ts
   ```

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `AZURE_OPENAI_API_KEY` | Yes | Azure OpenAI API key |
| `AZURE_OPENAI_ENDPOINT` | Yes | Azure OpenAI endpoint URL |
| `AZURE_OPENAI_API_VERSION` | No | API version (default: `2025-01-01-preview`) |
| `AZURE_OPENAI_DEPLOYMENT` | No | Model deployment name (default: `gpt-5`) |

To use a different LLM provider (e.g., Anthropic, OpenAI direct), modify `runner.ts` to use the appropriate SDK/API.

## Strategies

Strategies are custom prompts appended to the agent's system prompt. They control how the agent:
- Selects instruments (stocks vs options)
- Sizes positions
- Evaluates clinical data
- Manages risk

Strategies are stored in `localStorage` under `bloom-bio-strategies`. Create them on the `/strategies` page and select them in the Trading Arena before starting a run.

## Leaderboard

Every completed run is automatically saved to the leaderboard (`localStorage` key: `bloom-bio-leaderboard`). Entries include:
- Strategy used
- Portfolio return (%)
- Total P&L
- All trades with details
- Timestamp

View and compare runs at `/leaderboard`.

## Agent Tools

The agent has access to 5 tools:

| Tool | Description |
|---|---|
| `compare_to_soc` | Benchmark trial results against SOC (reads from JSON files) |
| `search_pubmed` | Search medical literature (scaffold data, swappable for real API) |
| `execute_trade` | Execute long/short/call/put trades |
| `get_portfolio` | View current portfolio state |
| `get_stock_info` | Get stock price and catalyst details |

## Trading Instruments

| Instrument | Use Case | P&L Calculation |
|---|---|---|
| **Long** | Bullish stock | `shares * (post_price - entry_price)` |
| **Short** | Bearish stock | `shares * (entry_price - post_price)` |
| **Call** | Bullish leverage | `max(0, post_price - strike) * contracts * 100 - premium_paid` |
| **Put** | Bearish leverage | `max(0, strike - post_price) * contracts * 100 - premium_paid` |

Options premium is estimated at ~8% of stock price for ATM options.
