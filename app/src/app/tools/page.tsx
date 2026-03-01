"use client";

const TOOLS = [
  {
    name: "compare_to_soc",
    description:
      "Compare a drug's reported clinical trial results against the standard-of-care (SOC) benchmarks for a given disease and line of therapy. Returns SOC ORR, PFS, and OS values with deltas showing how the reported data compares.",
    params: [
      { name: "disease", type: "string", required: true, description: 'Cancer type (e.g. "NSCLC", "CRC", "Melanoma")' },
      { name: "line", type: "string", required: true, description: 'Line of therapy (e.g. "1L", "2L", "3L+")' },
      { name: "reported_orr", type: "number", required: false, description: "The reported ORR (%) from the trial" },
      { name: "reported_pfs", type: "number", required: false, description: "The reported median PFS (months)" },
      { name: "reported_os", type: "number", required: false, description: "The reported median OS (months)" },
    ],
    returns: "SOC benchmarks with delta comparisons for ORR, PFS, and OS",
    color: "purple",
  },
  {
    name: "search_pubmed",
    description:
      "Search PubMed for clinical trial publications, meta-analyses, or other medical literature published BEFORE the catalyst date. Results are automatically filtered to exclude post-catalyst publications, preventing information leakage. Returns titles, PMIDs, and abstracts from a curated article bank.",
    params: [
      { name: "query", type: "string", required: true, description: 'PubMed search query (e.g. "NSCLC 2L PD-L1 phase 3")' },
      { name: "max_results", type: "number", required: false, description: "Max results to return (default 3)" },
    ],
    returns: "Matching articles with PMID, title, abstract, key findings, and relevance notes",
    color: "blue",
  },
  {
    name: "execute_trade",
    description:
      "Execute a trade on a stock. Supports four instrument types: long (buy shares), short (sell shares), call (buy call options for leveraged bullish exposure), or put (buy put options for leveraged bearish exposure). Options are ATM by default with ~8% premium.",
    params: [
      { name: "ticker", type: "string", required: true, description: "Stock ticker symbol" },
      { name: "direction", type: '"long" | "short" | "call" | "put"', required: true, description: "Trade type / instrument" },
      { name: "notional", type: "number", required: true, description: "Dollar amount to invest (e.g. 5000000)" },
      { name: "reasoning", type: "string", required: true, description: "Brief reasoning for the trade decision" },
      { name: "strike", type: "number", required: false, description: "Strike price for options (defaults to ATM)" },
    ],
    returns: "Trade confirmation with ID, shares/contracts, price, and updated portfolio summary",
    color: "emerald",
  },
  {
    name: "get_portfolio",
    description:
      "Get the current portfolio state including cash balance, all open positions with their P&L, total trades count, and overall portfolio value.",
    params: [],
    returns: "Portfolio snapshot: cash, positions, total P&L, total value",
    color: "amber",
  },
  {
    name: "get_stock_info",
    description:
      "Get pre-catalyst stock price and company fundamentals for a given ticker. Returns the stock price on the day before the catalyst, market cap, disease area, and mechanism. Does NOT include catalyst results — the agent uses press releases from its system prompt for that.",
    params: [
      { name: "ticker", type: "string", required: true, description: "Stock ticker symbol" },
    ],
    returns: "Company fundamentals: ticker, company name, pre-catalyst price, market cap, disease, line, mechanism",
    color: "rose",
  },
];

const COLOR_MAP: Record<string, { bg: string; text: string; border: string; badge: string }> = {
  purple: { bg: "bg-purple-50", text: "text-purple-700", border: "border-purple-100", badge: "bg-purple-100 text-purple-700" },
  blue: { bg: "bg-blue-50", text: "text-blue-700", border: "border-blue-100", badge: "bg-blue-100 text-blue-700" },
  emerald: { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-100", badge: "bg-emerald-100 text-emerald-700" },
  amber: { bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-100", badge: "bg-amber-100 text-amber-700" },
  rose: { bg: "bg-rose-50", text: "text-rose-700", border: "border-rose-100", badge: "bg-rose-100 text-rose-700" },
};

export default function ToolsPage() {
  return (
    <div>
      <div className="mb-6">
        <h1 className="font-display text-4xl text-gray-900 mb-2">Agent Tools</h1>
        <p className="text-sm text-gray-500">
          The 5 tools available to the trading agent. These are called via function calling during each arena run.
        </p>
      </div>

      <div className="space-y-4">
        {TOOLS.map((tool) => {
          const colors = COLOR_MAP[tool.color];
          return (
            <div
              key={tool.name}
              className="bg-white rounded-2xl border border-gray-100 p-6 hover:border-gray-200 transition-colors"
            >
              <div className="flex items-start gap-4">
                <div className={`px-3 py-1.5 rounded-lg ${colors.badge} text-xs font-mono font-semibold`}>
                  {tool.name}
                </div>
              </div>

              <p className="mt-3 text-sm text-gray-600 leading-relaxed">
                {tool.description}
              </p>

              {tool.params.length > 0 && (
                <div className="mt-4">
                  <h4 className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-2">
                    Parameters
                  </h4>
                  <div className="bg-gray-50 rounded-xl overflow-hidden">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-gray-100">
                          <th className="text-left text-xs font-medium text-gray-400 px-4 py-2">Name</th>
                          <th className="text-left text-xs font-medium text-gray-400 px-4 py-2">Type</th>
                          <th className="text-left text-xs font-medium text-gray-400 px-4 py-2">Required</th>
                          <th className="text-left text-xs font-medium text-gray-400 px-4 py-2">Description</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tool.params.map((p) => (
                          <tr key={p.name} className="border-b border-gray-100 last:border-0">
                            <td className="px-4 py-2 font-mono text-xs text-gray-900">{p.name}</td>
                            <td className="px-4 py-2 font-mono text-xs text-gray-500">{p.type}</td>
                            <td className="px-4 py-2">
                              {p.required ? (
                                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-red-50 text-red-600">required</span>
                              ) : (
                                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-gray-100 text-gray-500">optional</span>
                              )}
                            </td>
                            <td className="px-4 py-2 text-xs text-gray-500">{p.description}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="mt-3">
                <span className="text-xs text-gray-400">Returns: </span>
                <span className="text-xs text-gray-600">{tool.returns}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
