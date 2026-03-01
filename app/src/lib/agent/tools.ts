import { CatalystScenario, Portfolio } from "./types";
import { executeTrade } from "../trading/portfolio";
import { readFileSync } from "fs";
import { join } from "path";

// ── Tool Definitions (OpenAI function calling format) ──────────────

export interface ToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "compare_to_soc",
      description:
        "Compare a drug's reported clinical trial results against the standard-of-care (SOC) benchmarks for a given disease and line of therapy. Returns SOC ORR, PFS, and OS values with deltas. Use this to assess whether trial results are meaningfully better or worse than current standard treatments.",
      parameters: {
        type: "object",
        properties: {
          disease: {
            type: "string",
            description:
              "Cancer type (e.g. 'NSCLC', 'Breast (TNBC)', 'CRC', 'Melanoma', 'RCC', 'Bladder', 'Ovarian', 'Head and Neck', 'Gastric', 'Pancreatic')",
          },
          line: {
            type: "string",
            description: "Line of therapy (e.g. '1L', '2L', '2L+', '3L+')",
          },
          reported_orr: {
            type: "number",
            description: "The reported ORR (%) from the trial",
          },
          reported_pfs: {
            type: "number",
            description: "The reported median PFS (months) from the trial, if available",
          },
          reported_os: {
            type: "number",
            description: "The reported median OS (months) from the trial, if available",
          },
        },
        required: ["disease", "line"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_pubmed",
      description:
        "Search PubMed for publications related to the clinical trials in this arena. You can search by ticker (returns articles linked to that trial's NCT ID), by disease/drug name, or by free-text query. Returns real PubMed articles with titles, PMIDs, abstracts, and DOIs.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description:
              "Search query — can be a ticker (e.g. 'NVCR'), disease (e.g. 'NSCLC'), drug name, or free-text query",
          },
          max_results: {
            type: "number",
            description: "Max results to return (default 5)",
          },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "execute_trade",
      description:
        "Execute a trade on a stock. Choose from: 'long' (buy shares), 'short' (sell shares), 'call' (buy call options, bullish leverage), or 'put' (buy put options, bearish leverage). Options are ATM (strike = current price) by default, with ~8% premium. Each option contract controls 100 shares. Returns the trade confirmation and updated portfolio.",
      parameters: {
        type: "object",
        properties: {
          ticker: {
            type: "string",
            description: "Stock ticker symbol",
          },
          direction: {
            type: "string",
            enum: ["long", "short", "call", "put"],
            description: "Trade type: 'long' (buy shares), 'short' (sell shares), 'call' (buy call options, leveraged bullish), 'put' (buy put options, leveraged bearish)",
          },
          notional: {
            type: "number",
            description: "Dollar amount to invest (e.g. 5000000 for $5M). For options, this is the total premium paid.",
          },
          strike: {
            type: "number",
            description: "Strike price for options (defaults to current stock price / ATM if omitted). Ignored for stock trades.",
          },
          reasoning: {
            type: "string",
            description: "Brief reasoning for this trade decision",
          },
        },
        required: ["ticker", "direction", "notional", "reasoning"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_portfolio",
      description:
        "Get the current portfolio state including cash balance, positions, and P&L.",
      parameters: {
        type: "object",
        properties: {},
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_stock_info",
      description:
        "Get pre-catalyst stock price and company fundamentals for a given ticker, including market cap and therapeutic area. Does NOT include catalyst results — use the press releases in your briefing for that.",
      parameters: {
        type: "object",
        properties: {
          ticker: {
            type: "string",
            description: "Stock ticker symbol",
          },
        },
        required: ["ticker"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_patents",
      description:
        "Look up patent filings for a drug by ticker symbol. Use this to read the molecular structure, mechanism of action claims, and composition-of-matter details from the patent to validate whether the drug's proposed mechanism is scientifically plausible. Returns FDA Orange Book patents (small molecules) and/or Purple Book BLA data (biologics) with patent numbers, types, expiry dates, and direct links to full patent text.",
      parameters: {
        type: "object",
        properties: {
          ticker: {
            type: "string",
            description: "Stock ticker symbol (e.g. 'MRK', 'PFE', 'RHHBY')",
          },
        },
        required: ["ticker"],
      },
    },
  },
];

// ── SOC Data Loading ───────────────────────────────────────────────

interface SocOrrEntry {
  disease: string;
  line: string;
  soc_orr: number;
  soc_description: string;
  confidence: string;
  notes: string;
}

interface SocEndpointEntry {
  disease: string;
  line: string;
  endpoint_type: string;
  endpoint_label: string;
  unit: string;
  value: number;
  soc_description: string;
  confidence: string;
}

function loadSocData(): { orr: SocOrrEntry[]; endpoints: SocEndpointEntry[] } {
  const dataDir = join(process.cwd(), "public", "data");
  const orr: SocOrrEntry[] = JSON.parse(
    readFileSync(join(dataDir, "soc_orr_reference.json"), "utf-8")
  );
  const endpoints: SocEndpointEntry[] = JSON.parse(
    readFileSync(join(dataDir, "soc_endpoints_reference.json"), "utf-8")
  );
  return { orr, endpoints };
}

// ── Tool Implementations ───────────────────────────────────────────

export type ToolContext = {
  portfolio: Portfolio;
  scenarios: CatalystScenario[];
  onPortfolioUpdate: (portfolio: Portfolio) => void;
  onTrade: (trade: import("./types").Trade) => void;
};

export function handleToolCall(
  toolName: string,
  input: Record<string, unknown>,
  ctx: ToolContext
): Record<string, unknown> {
  switch (toolName) {
    case "compare_to_soc":
      return handleCompareToSoc(input);
    case "search_pubmed":
      return handleSearchPubmed(input, ctx);
    case "execute_trade":
      return handleExecuteTrade(input, ctx);
    case "get_portfolio":
      return handleGetPortfolio(ctx);
    case "get_stock_info":
      return handleGetStockInfo(input, ctx);
    case "get_patents":
      return handleGetPatents(input, ctx);
    default:
      return { error: `Unknown tool: ${toolName}` };
  }
}

// Disease name aliases: map common names to SOC database keys
const DISEASE_ALIASES: Record<string, string> = {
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
  "alzheimer's/cns": "solidtumor", // no SOC for this, fallback
  "cardiovascular": "solidtumor",
};

function normalizeLine(line: string): string[] {
  // "2L+" should match both "2L" and "3L+"
  if (line.endsWith("+")) {
    const base = line.replace("+", "");
    const num = parseInt(base);
    return [line, base, `${num + 1}L+`, `${num}L+`];
  }
  // "3L+" should also try "2L" as fallback
  if (line === "3L+") return ["3L+", "2L", "2L+"];
  // "any" should match all lines
  if (line === "any") return ["any", "1L", "2L", "3L+"];
  return [line];
}

// Disease-specific primary endpoint guidance
const PRIMARY_ENDPOINTS: Record<string, { primary: string; secondary: string[]; note: string }> = {
  nsclc: { primary: "OS", secondary: ["PFS", "ORR"], note: "OS is gold standard; PFS accepted for accelerated approval. ORR meaningful in driver-mutation subtypes." },
  sclc: { primary: "OS", secondary: ["PFS"], note: "OS is primary; PFS limited due to rapid progression." },
  breast: { primary: "PFS", secondary: ["OS", "ORR"], note: "PFS is standard for metastatic; OS often confounded by crossover. ORR for accelerated approval." },
  crc: { primary: "OS", secondary: ["PFS", "ORR"], note: "OS preferred in 1L; PFS acceptable in later lines. ORR for biomarker-selected (MSI-H, BRAF)." },
  melanoma: { primary: "PFS", secondary: ["OS", "ORR"], note: "PFS and ORR for targeted therapy; OS for immunotherapy (durable responses)." },
  rcc: { primary: "PFS", secondary: ["OS", "ORR"], note: "PFS is standard; OS confounded by sequential therapies. ORR for accelerated approval." },
  hcc: { primary: "OS", secondary: ["PFS", "ORR"], note: "OS is primary; PFS less validated as surrogate. ORR per mRECIST." },
  bladder: { primary: "OS", secondary: ["PFS", "ORR"], note: "OS in 1L metastatic; ORR for BCG-unresponsive NMIBC." },
  ovarian: { primary: "PFS", secondary: ["OS"], note: "PFS is primary in maintenance; OS confounded by crossover and long post-progression survival." },
  pdac: { primary: "OS", secondary: ["PFS"], note: "OS is the only accepted primary; ORR poorly correlates with survival." },
  gastric: { primary: "OS", secondary: ["PFS", "ORR"], note: "OS in 1L; ORR for HER2+ and MSI-H subgroups." },
  dlbcl: { primary: "PFS", secondary: ["CR rate", "OS"], note: "PFS/EFS in 1L; CR rate key for r/r setting. OS confounded by salvage therapy." },
  myeloma: { primary: "PFS", secondary: ["ORR", "MRD-negativity"], note: "PFS is primary; depth of response (VGPR+, CR, MRD-neg) increasingly important." },
  leukemia: { primary: "OS", secondary: ["CR rate", "EFS"], note: "OS/EFS for AML; CR rate for accelerated approval. MRD-negativity emerging." },
  prostate: { primary: "OS", secondary: ["rPFS"], note: "OS is gold standard; radiographic PFS accepted as co-primary in mCRPC." },
  glioma: { primary: "OS", secondary: ["PFS"], note: "OS is primary; PFS confounded by pseudoprogression with immunotherapy." },
  hnscc: { primary: "OS", secondary: ["PFS", "ORR"], note: "OS in 1L; ORR for r/r setting." },
  sarcoma: { primary: "PFS", secondary: ["ORR"], note: "PFS for soft tissue sarcoma; ORR for accelerated approval." },
  lymphoma: { primary: "PFS", secondary: ["CR rate", "OS"], note: "PFS/EFS in indolent; CR rate in aggressive subtypes." },
};

function handleCompareToSoc(input: Record<string, unknown>): Record<string, unknown> {
  const disease = input.disease as string;
  const line = input.line as string;
  const reportedOrr = input.reported_orr as number | undefined;
  const reportedPfs = input.reported_pfs as number | undefined;
  const reportedOs = input.reported_os as number | undefined;

  const { orr, endpoints } = loadSocData();

  // Resolve disease aliases
  const diseaseLower = disease.toLowerCase();
  const diseaseKeys = [diseaseLower, DISEASE_ALIASES[diseaseLower] || diseaseLower];
  const lineKeys = normalizeLine(line);

  function matchDiseaseLine(entry: { disease: string; line: string }): boolean {
    const entryDisease = entry.disease.toLowerCase();
    return diseaseKeys.some((d) => entryDisease === d) && lineKeys.includes(entry.line);
  }

  // Find matching SOC ORR
  const orrMatch = orr.find(matchDiseaseLine);

  // Find matching PFS/OS endpoints
  const pfsMatch = endpoints.find(
    (e) => matchDiseaseLine(e) && e.endpoint_type === "median_pfs"
  );
  const osMatch = endpoints.find(
    (e) => matchDiseaseLine(e) && e.endpoint_type === "median_os"
  );

  // Look up primary endpoint guidance
  const resolvedKey = DISEASE_ALIASES[diseaseLower] || diseaseLower;
  const endpointGuidance = PRIMARY_ENDPOINTS[resolvedKey] || null;

  const result: Record<string, unknown> = {
    disease,
    line,
    primary_endpoint: endpointGuidance
      ? {
          primary: endpointGuidance.primary,
          secondary: endpointGuidance.secondary,
          note: endpointGuidance.note,
        }
      : { primary: "varies", secondary: [], note: `No disease-specific endpoint guidance for "${disease}". Evaluate ORR, PFS, OS based on trial design and regulatory context.` },
    soc_orr: orrMatch
      ? {
          value: orrMatch.soc_orr,
          description: orrMatch.soc_description,
          confidence: orrMatch.confidence,
          delta: reportedOrr != null ? +(reportedOrr - orrMatch.soc_orr).toFixed(1) : null,
          reported: reportedOrr ?? null,
        }
      : null,
    soc_pfs: pfsMatch
      ? {
          value: pfsMatch.value,
          unit: pfsMatch.unit,
          description: pfsMatch.soc_description,
          confidence: pfsMatch.confidence,
          delta: reportedPfs != null ? +(reportedPfs - pfsMatch.value).toFixed(1) : null,
          reported: reportedPfs ?? null,
        }
      : null,
    soc_os: osMatch
      ? {
          value: osMatch.value,
          unit: osMatch.unit,
          description: osMatch.soc_description,
          confidence: osMatch.confidence,
          delta: reportedOs != null ? +(reportedOs - osMatch.value).toFixed(1) : null,
          reported: reportedOs ?? null,
        }
      : null,
  };

  if (!orrMatch && !pfsMatch && !osMatch) {
    result.warning = `No SOC data found for ${disease} ${line}. This may be a non-oncology indication or a niche subtype. Evaluate based on trial design and clinical context.`;
  }

  return result;
}

// ── PubMed Data Loading ────────────────────────────────────────────

interface PubmedArticle {
  pmid: string;
  title: string;
  authors: string;
  journal: string;
  year: number | null;
  doi: string;
  abstract: string;
}

interface PubmedEntry {
  nct_id: string;
  tickers: string[];
  pmids: string[];
  articles: PubmedArticle[];
}

let _pubmedCache: Record<string, PubmedEntry> | null = null;

function loadPubmedData(): Record<string, PubmedEntry> {
  if (_pubmedCache) return _pubmedCache;
  try {
    const dataDir = join(process.cwd(), "public", "data");
    _pubmedCache = JSON.parse(
      readFileSync(join(dataDir, "pubmed_by_nct.json"), "utf-8")
    );
  } catch {
    _pubmedCache = {};
  }
  return _pubmedCache!;
}

function handleSearchPubmed(input: Record<string, unknown>, ctx: ToolContext): Record<string, unknown> {
  const query = (input.query as string);
  const queryLower = query.toLowerCase();
  const maxResults = (input.max_results as number) || 5;
  const pubmedData = loadPubmedData();

  // Collect matching articles with source info
  const matched: Array<PubmedArticle & { nct_id: string; ticker: string }> = [];

  // Strategy 1: Match by ticker — find scenarios matching the query, get their NCT IDs
  for (const scenario of ctx.scenarios) {
    const tickerMatch = queryLower.includes(scenario.ticker.toLowerCase());
    const drugMatch = scenario.drug_name && queryLower.includes(scenario.drug_name.toLowerCase());
    const diseaseMatch = scenario.disease && queryLower.includes(scenario.disease.toLowerCase());
    const companyMatch = scenario.company && queryLower.includes(scenario.company.toLowerCase());

    if (tickerMatch || drugMatch || diseaseMatch || companyMatch) {
      const nctId = (scenario as unknown as Record<string, unknown>).bta_nct_id as string | undefined;
      if (nctId && pubmedData[nctId]) {
        for (const article of pubmedData[nctId].articles) {
          if (!matched.some((m) => m.pmid === article.pmid)) {
            matched.push({ ...article, nct_id: nctId, ticker: scenario.ticker });
          }
        }
      }
    }
  }

  // Strategy 2: If no ticker/drug match, search article titles and abstracts
  if (matched.length === 0) {
    const queryWords = queryLower.split(/\s+/).filter((w) => w.length > 2);
    for (const [nctId, entry] of Object.entries(pubmedData)) {
      for (const article of entry.articles) {
        const searchText = `${article.title} ${article.abstract}`.toLowerCase();
        const matchCount = queryWords.filter((w) => searchText.includes(w)).length;
        if (matchCount >= Math.min(2, queryWords.length)) {
          if (!matched.some((m) => m.pmid === article.pmid)) {
            matched.push({
              ...article,
              nct_id: nctId,
              ticker: entry.tickers[0] || "",
            });
          }
        }
      }
    }
  }

  return {
    query,
    total_results: matched.length,
    results: matched.slice(0, maxResults).map((a) => ({
      pmid: a.pmid,
      title: a.title,
      authors: a.authors,
      journal: a.journal,
      year: a.year,
      doi: a.doi,
      abstract: a.abstract.slice(0, 500) + (a.abstract.length > 500 ? "..." : ""),
      nct_id: a.nct_id,
      ticker: a.ticker,
      pubmed_url: `https://pubmed.ncbi.nlm.nih.gov/${a.pmid}/`,
    })),
  };
}

function handleExecuteTrade(
  input: Record<string, unknown>,
  ctx: ToolContext
): Record<string, unknown> {
  const ticker = input.ticker as string;
  const direction = input.direction as "long" | "short" | "call" | "put";
  const notional = input.notional as number;
  const reasoning = input.reasoning as string;
  const strike = input.strike as number | undefined;

  const scenario = ctx.scenarios.find((s) => s.ticker === ticker);
  if (!scenario) {
    return { error: `Unknown ticker: ${ticker}. Available: ${ctx.scenarios.map((s) => s.ticker).join(", ")}` };
  }

  try {
    const { portfolio, trade } = executeTrade(ctx.portfolio, {
      scenario_id: scenario.id,
      ticker,
      direction,
      notional,
      price: scenario.pre_price,
      reasoning,
      strike,
    });

    ctx.portfolio = portfolio;
    ctx.onTrade(trade);
    ctx.onPortfolioUpdate(portfolio);

    const isOption = direction === "call" || direction === "put";

    return {
      status: "executed",
      trade: {
        id: trade.id,
        ticker: trade.ticker,
        direction: trade.direction,
        shares: trade.shares,
        price: trade.price,
        strike: trade.strike,
        notional: trade.notional,
        ...(isOption
          ? {
              contracts: trade.shares,
              premium_per_share: trade.price,
              controlling_shares: trade.shares * 100,
            }
          : {}),
      },
      portfolio_summary: {
        cash: portfolio.cash,
        num_positions: portfolio.positions.length,
        total_value: portfolio.total_value,
      },
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Trade execution failed";
    return { error: message };
  }
}

function handleGetPortfolio(ctx: ToolContext): Record<string, unknown> {
  return {
    cash: ctx.portfolio.cash,
    starting_cash: ctx.portfolio.starting_cash,
    positions: ctx.portfolio.positions.map((p) => ({
      ticker: p.ticker,
      direction: p.direction,
      shares: p.shares,
      avg_price: p.avg_price,
      current_price: p.current_price,
      pnl: p.pnl,
    })),
    total_trades: ctx.portfolio.trades.length,
    total_pnl: ctx.portfolio.total_pnl,
    total_value: ctx.portfolio.total_value,
  };
}

function handleGetStockInfo(
  input: Record<string, unknown>,
  ctx: ToolContext
): Record<string, unknown> {
  const ticker = input.ticker as string;
  const scenario = ctx.scenarios.find((s) => s.ticker === ticker);

  if (!scenario) {
    return {
      error: `Unknown ticker: ${ticker}`,
      available_tickers: ctx.scenarios.map((s) => ({
        ticker: s.ticker,
        company: s.company,
      })),
    };
  }

  return {
    ticker: scenario.ticker,
    company: scenario.company,
    current_price: scenario.pre_price,
    market_cap_mm: scenario.market_cap_mm,
    disease: scenario.disease,
    line: scenario.line,
    mechanism: scenario.mechanism,
    ...(scenario.press_release_url ? { press_release_url: scenario.press_release_url } : {}),
  };
}

// ── Patent Data Loading ──────────────────────────────────────────

interface PatentEntry {
  drug_name: string;
  company: string;
  orange_book_patents: Array<{
    patent_no: string;
    url: string;
    expiry: string;
    type: string;
  }>;
  google_patents_url: string;
  purple_book?: {
    bla_number: string;
    proprietary_name: string;
    proper_name: string;
    applicant: string;
    approval_date: string;
    exclusivity_expiry: string;
    orphan_exclusivity_expiry: string;
    url: string;
  };
}

let _patentCache: Record<string, PatentEntry> | null = null;

function loadPatentData(): Record<string, PatentEntry> {
  if (_patentCache) return _patentCache;
  try {
    const dataDir = join(process.cwd(), "public", "data");
    _patentCache = JSON.parse(
      readFileSync(join(dataDir, "drug_patents.json"), "utf-8")
    );
  } catch {
    _patentCache = {};
  }
  return _patentCache!;
}

function handleGetPatents(
  input: Record<string, unknown>,
  ctx: ToolContext
): Record<string, unknown> {
  const ticker = (input.ticker as string).toUpperCase();
  const patentData = loadPatentData();

  // Find scenarios matching this ticker
  const matchingScenarios = ctx.scenarios.filter((s) => s.ticker === ticker);
  if (matchingScenarios.length === 0) {
    return {
      error: `Unknown ticker: ${ticker}`,
      available_tickers: ctx.scenarios.map((s) => s.ticker).join(", "),
    };
  }

  // Look up patent data for this scenario
  const scenario = matchingScenarios[0];
  const entry = patentData[scenario.id];

  if (!entry) {
    return {
      ticker,
      drug_name: scenario.drug_name,
      company: scenario.company,
      patents: [],
      note: "No patent data available for this drug. It may be an investigational compound without granted patents.",
    };
  }

  const result: Record<string, unknown> = {
    ticker,
    drug_name: entry.drug_name,
    company: entry.company,
  };

  if (entry.orange_book_patents.length > 0) {
    result.orange_book_patents = entry.orange_book_patents.map((p) => ({
      patent_number: `US${p.patent_no}`,
      full_text_url: p.url,
      expiry_date: p.expiry,
      patent_type: p.type,
    }));
  }

  if (entry.purple_book) {
    result.purple_book = {
      bla_number: entry.purple_book.bla_number,
      proprietary_name: entry.purple_book.proprietary_name,
      proper_name: entry.purple_book.proper_name,
      applicant: entry.purple_book.applicant,
      approval_date: entry.purple_book.approval_date,
      exclusivity_expiry: entry.purple_book.exclusivity_expiry || null,
      orphan_exclusivity_expiry: entry.purple_book.orphan_exclusivity_expiry || null,
      purple_book_url: entry.purple_book.url,
    };
  }

  result.google_patents_search = entry.google_patents_url;

  const totalPatents = entry.orange_book_patents.length;
  if (totalPatents === 0 && !entry.purple_book) {
    result.note = "No FDA-listed patents found. Use the Google Patents search link to investigate further.";
  }

  return result;
}
