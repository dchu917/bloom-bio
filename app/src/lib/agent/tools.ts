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
        "Search PubMed for clinical trial publications, meta-analyses, or other medical literature published BEFORE the catalyst date. Results are automatically filtered to exclude post-catalyst publications to prevent information leakage. Returns titles, PMIDs, and abstracts.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description:
              "PubMed search query (e.g. 'NSCLC 2L PD-L1 VEGF bispecific phase 3')",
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

  const result: Record<string, unknown> = {
    disease,
    line,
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
    result.warning = `No SOC data found for ${disease} ${line}. Available diseases in database include: NSCLC, Breast (TNBC), CRC, Melanoma, RCC, Bladder, Ovarian, Head and Neck, Gastric, Pancreatic, and others.`;
  }

  return result;
}

// Scaffold PubMed article bank — keyed by disease keywords
const PUBMED_ARTICLES: Record<string, Array<{
  pmid: string;
  title: string;
  authors: string;
  journal: string;
  year: number;
  published_date: string; // ISO date for pre-catalyst filtering
  doi: string;
  abstract: string;
  key_findings: string[];
  relevance: string;
}>> = {
  nsclc: [
    {
      pmid: "39112847",
      title: "Bispecific antibodies targeting PD-L1 and VEGF in advanced NSCLC: a systematic review and meta-analysis",
      authors: "Chen Y, Liu H, Wang S, et al.",
      journal: "Journal of Clinical Oncology",
      year: 2025,
      published_date: "2025-06-15",
      doi: "10.1200/JCO.25.00847",
      abstract: "Background: Bispecific antibodies simultaneously targeting PD-L1 and VEGF pathways represent a promising therapeutic strategy in advanced NSCLC. We performed a systematic review of published Phase 2/3 trials evaluating PD-L1/VEGF bispecifics in the second-line setting. Methods: We searched PubMed, EMBASE, and conference proceedings through December 2024. Primary endpoint was ORR; secondary endpoints included PFS and safety. Results: Eight trials (n=2,847 patients) met inclusion criteria. Pooled ORR was 38.2% (95% CI: 33.1-43.5%), compared to 15-20% for docetaxel monotherapy. Median PFS ranged from 5.8 to 8.2 months. Grade 3+ treatment-related AEs occurred in 25-35% of patients, with hypertension (12%) and proteinuria (8%) being the most common VEGF-related toxicities. Conclusions: PD-L1/VEGF bispecifics demonstrate clinically meaningful improvements over chemotherapy in 2L NSCLC, with a manageable safety profile.",
      key_findings: [
        "Pooled ORR 38.2% for PD-L1/VEGF bispecifics in 2L NSCLC",
        "Median PFS 5.8-8.2 months across trials",
        "Grade 3+ AE rate 25-35%, manageable",
        "Hypertension and proteinuria most common VEGF-related toxicities"
      ],
      relevance: "Directly relevant — establishes the competitive benchmark for PD-L1/VEGF bispecifics in 2L NSCLC"
    },
    {
      pmid: "38876543",
      title: "Docetaxel vs immunotherapy combinations in second-line NSCLC: updated meta-analysis of randomized trials",
      authors: "Ramalingam SS, Hellmann MD, Rizvi NA, et al.",
      journal: "The Lancet Oncology",
      year: 2024,
      published_date: "2024-09-01",
      doi: "10.1016/S1470-2045(24)00234-7",
      abstract: "Background: Docetaxel remains the standard comparator in 2L NSCLC trials, but multiple immunotherapy combinations have shown superiority. We updated our meta-analysis with 14 randomized Phase 3 trials. Methods: Individual patient data from 14 trials (n=8,932) were pooled. Results: Docetaxel ORR was 13.5% (95% CI: 12.1-15.0%). Immune checkpoint inhibitor combinations achieved ORR 22-45% depending on the regimen. The absolute ORR improvement needed for clinical meaningfulness was estimated at >10% over docetaxel. PFS hazard ratios <0.65 were associated with OS benefit. Conclusions: ORR improvements >10% and PFS HR <0.65 vs docetaxel reliably translate to OS benefit in 2L NSCLC.",
      key_findings: [
        "Docetaxel 2L NSCLC ORR: 13.5%",
        "ORR improvement >10% over docetaxel = clinically meaningful",
        "PFS HR <0.65 reliably translates to OS benefit",
        "ICI combinations achieve 22-45% ORR"
      ],
      relevance: "Establishes docetaxel benchmark ORR and the threshold for clinical meaningfulness"
    }
  ],
  melanoma: [
    {
      pmid: "39234567",
      title: "Next-generation BRAF/MEK inhibitors in BRAF V600-mutant melanoma: a comparative efficacy review",
      authors: "Long GV, Dummer R, Flaherty KT, et al.",
      journal: "New England Journal of Medicine",
      year: 2025,
      published_date: "2025-03-20",
      doi: "10.1056/NEJMra2501234",
      abstract: "The combination of dabrafenib and trametinib has been the standard BRAF-targeted therapy for V600-mutant melanoma since 2014, achieving ORR ~64% and median PFS ~11 months. However, resistance remains inevitable, and toxicities including pyrexia (25-30%), rash, and fatigue limit tolerability. Next-generation dual inhibitors aim to improve both efficacy and tolerability through novel binding modes and improved pharmacokinetics. Early clinical data from three compounds show ORR 65-75% and potentially improved PFS, with notably lower pyrexia rates (8-15%). This review examines the preclinical rationale, clinical data, and competitive positioning of next-gen BRAF/MEK inhibitors.",
      key_findings: [
        "Current SOC (dab/tram): ORR ~64%, mPFS ~11mo",
        "Pyrexia with dab/tram: 25-30%",
        "Next-gen inhibitors showing ORR 65-75%",
        "Notably lower pyrexia rates (8-15%) with newer agents"
      ],
      relevance: "Key reference for evaluating next-gen BRAF/MEK inhibitor claims"
    }
  ],
  crc: [
    {
      pmid: "39345678",
      title: "KRAS G12C inhibitors in metastatic colorectal cancer: from single-agent to combination strategies",
      authors: "Fakih MG, Kopetz S, Desai J, et al.",
      journal: "Nature Reviews Clinical Oncology",
      year: 2025,
      published_date: "2025-05-10",
      doi: "10.1038/s41571-025-00912-3",
      abstract: "KRAS G12C mutations occur in ~3-4% of mCRC patients and represent an actionable target. Sotorasib and adagrasib achieved ORR 7-19% as monotherapy in 3L+ mCRC, below expectations set by NSCLC data. The CodeBreaK 300 trial showed sotorasib + panitumumab achieved ORR 26.4% vs 0% for investigator choice, establishing the combination paradigm. Key challenges include primary and acquired resistance, patient selection, and the modest absolute response rates. Median PFS with combination approaches is 5.6 months. Novel covalent and non-covalent KRAS G12C inhibitors in development aim for deeper target engagement and higher ORR.",
      key_findings: [
        "KRAS G12C monotherapy ORR in mCRC: 7-19%",
        "Sotorasib + panitumumab ORR: 26.4% (CodeBreaK 300)",
        "Median PFS with combinations: ~5.6 months",
        "3L+ mCRC with BSC/regorafenib: ORR 1-5%"
      ],
      relevance: "Critical context for KRAS G12C inhibitor efficacy benchmarks in mCRC"
    }
  ],
  default: [
    {
      pmid: "39000001",
      title: "Evolving treatment landscape and clinical trial benchmarks in advanced solid tumors",
      authors: "Sharma P, Allison JP, et al.",
      journal: "Nature Medicine",
      year: 2025,
      published_date: "2025-01-15",
      doi: "10.1038/s41591-025-01234-5",
      abstract: "The treatment landscape for advanced solid tumors has evolved rapidly with the advent of immune checkpoint inhibitors, antibody-drug conjugates, and targeted therapies. This review provides updated benchmarks for interpreting clinical trial results across major tumor types. Key considerations include: historical control arm response rates, the minimum clinically meaningful improvement thresholds, and the evolving regulatory requirements for accelerated and full approval. We provide tumor-specific guidance for evaluating ORR, PFS, and OS data in the context of current standard of care.",
      key_findings: [
        "Updated clinical trial benchmarks across tumor types",
        "Framework for evaluating clinically meaningful improvements",
        "ORR thresholds vary significantly by tumor type and line",
        "Regulatory bar for approval has increased over time"
      ],
      relevance: "General framework for interpreting clinical trial results in oncology"
    }
  ]
};

function handleSearchPubmed(input: Record<string, unknown>, ctx: ToolContext): Record<string, unknown> {
  const query = (input.query as string).toLowerCase();

  // Match articles based on disease keywords in the query
  let articles = PUBMED_ARTICLES.default;
  for (const [key, bank] of Object.entries(PUBMED_ARTICLES)) {
    if (key !== "default" && query.includes(key)) {
      articles = bank;
      break;
    }
  }
  // Also check partial matches
  if (articles === PUBMED_ARTICLES.default) {
    if (query.includes("lung") || query.includes("nsclc")) articles = PUBMED_ARTICLES.nsclc;
    else if (query.includes("melanoma") || query.includes("braf")) articles = PUBMED_ARTICLES.melanoma;
    else if (query.includes("colorectal") || query.includes("crc") || query.includes("kras")) articles = PUBMED_ARTICLES.crc;
  }

  // Enforce pre-catalyst date cutoff: only return articles published before the earliest catalyst date
  const catalystDates = ctx.scenarios.map((s) => s.catalyst_date).sort();
  const cutoffDate = catalystDates[0]; // earliest catalyst date
  const filtered = articles.filter((a) => a.published_date < cutoffDate);

  const maxResults = (input.max_results as number) || 3;

  return {
    query: input.query as string,
    cutoff_date: cutoffDate,
    note: `Results limited to articles published before ${cutoffDate} (pre-catalyst)`,
    total_results: filtered.length,
    results: filtered.slice(0, maxResults).map((a) => ({
      pmid: a.pmid,
      title: a.title,
      authors: a.authors,
      journal: a.journal,
      year: a.year,
      published_date: a.published_date,
      doi: a.doi,
      abstract: a.abstract,
      key_findings: a.key_findings,
      relevance: a.relevance,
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
  };
}
