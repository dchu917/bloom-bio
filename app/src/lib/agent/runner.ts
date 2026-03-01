import { AgentEvent, CatalystScenario, Portfolio, Trade } from "./types";
import { TOOL_DEFINITIONS, handleToolCall, ToolContext } from "./tools";
import { buildCatalystPrompt } from "./system-prompt";
import {
  createPortfolio,
  settlePortfolio,
  markToMarket,
  calculateReward,
} from "../trading/portfolio";
import { getClosingPrice, getUnionTradingDays } from "../trading/prices";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
}

interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

// ── Streaming types ────────────────────────────────────────────────────

interface StreamDelta {
  role?: string;
  content?: string | null;
  tool_calls?: Array<{
    index: number;
    id?: string;
    type?: string;
    function?: { name?: string; arguments?: string };
  }>;
}

interface StreamChunk {
  choices: Array<{
    delta: StreamDelta;
    finish_reason: string | null;
  }>;
}

// ── Parse SSE stream from Azure OpenAI ────────────────────────────────

async function* parseSSEStream(
  response: Response
): AsyncGenerator<StreamChunk> {
  const reader = response.body?.getReader();
  if (!reader) return;

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const data = line.slice(6).trim();
      if (data === "[DONE]") return;
      try {
        yield JSON.parse(data) as StreamChunk;
      } catch {
        // malformed chunk
      }
    }
  }
}

// ── Consume a streaming response, yielding incremental results ─────────

async function* consumeStream(
  response: Response
): AsyncGenerator<{
  contentDelta: string | null;
  content: string | null;
  toolCalls: ToolCall[];
  finishReason: string;
  done: boolean;
}> {
  let content = "";
  const toolCallMap = new Map<
    number,
    { id: string; name: string; args: string }
  >();
  let finishReason = "stop";
  let lastYieldedLength = 0;

  for await (const chunk of parseSSEStream(response)) {
    const choice = chunk.choices?.[0];
    if (!choice) continue;

    if (choice.finish_reason) {
      finishReason = choice.finish_reason;
    }

    const delta = choice.delta;

    // Accumulate text content and yield at sentence boundaries
    if (delta.content) {
      content += delta.content;

      const newContent = content.slice(lastYieldedLength);
      if (
        newContent.includes(". ") ||
        newContent.includes(".\n") ||
        newContent.includes("! ") ||
        newContent.includes("? ") ||
        newContent.includes(":\n") ||
        newContent.length > 30
      ) {
        yield {
          contentDelta: newContent,
          content,
          toolCalls: [],
          finishReason,
          done: false,
        };
        lastYieldedLength = content.length;
      }
    }

    // Accumulate tool call deltas
    if (delta.tool_calls) {
      for (const tc of delta.tool_calls) {
        const existing = toolCallMap.get(tc.index);
        if (!existing) {
          toolCallMap.set(tc.index, {
            id: tc.id || "",
            name: tc.function?.name || "",
            args: tc.function?.arguments || "",
          });
        } else {
          if (tc.id) existing.id = tc.id;
          if (tc.function?.name) existing.name += tc.function.name;
          if (tc.function?.arguments) existing.args += tc.function.arguments;
        }
      }
    }
  }

  // Build final tool calls array
  const toolCalls: ToolCall[] = [];
  const sortedKeys = [...toolCallMap.keys()].sort((a, b) => a - b);
  for (const key of sortedKeys) {
    const tc = toolCallMap.get(key)!;
    toolCalls.push({
      id: tc.id,
      type: "function",
      function: { name: tc.name, arguments: tc.args },
    });
  }

  // Yield any remaining content + final tool calls
  const remainingDelta = content.slice(lastYieldedLength);
  yield {
    contentDelta: remainingDelta || null,
    content: content || null,
    toolCalls,
    finishReason,
    done: true,
  };
}

// ── Call Azure OpenAI with retries ─────────────────────────────────

async function callAzure(
  url: string,
  apiKey: string,
  messages: ChatMessage[],
): Promise<Response> {
  const MAX_RETRIES = 3;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 120_000);
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-key": apiKey,
        },
        body: JSON.stringify({
          messages,
          tools: TOOL_DEFINITIONS,
          tool_choice: "auto",
          stream: true,
          max_completion_tokens: 4096,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      return response;
    } catch (err: unknown) {
      if (attempt < MAX_RETRIES - 1) {
        await sleep(2000 * (attempt + 1));
        continue;
      }
      const message = err instanceof Error ? err.message : "Unknown error";
      throw new Error(`Azure OpenAI fetch failed after ${MAX_RETRIES} retries: ${message}`);
    }
  }
  throw new Error("Unreachable");
}

// ── Main agent runner ─────────────────────────────────────────────────

export async function* runAgent(
  allScenarios: CatalystScenario[],
  customStrategy?: string
): AsyncGenerator<AgentEvent> {
  const apiKey = process.env.AZURE_OPENAI_API_KEY;
  const endpoint = process.env.AZURE_OPENAI_ENDPOINT;
  const apiVersion =
    process.env.AZURE_OPENAI_API_VERSION || "2025-01-01-preview";
  const deployment = process.env.AZURE_OPENAI_DEPLOYMENT || "gpt-5";

  if (!apiKey || !endpoint) {
    yield { type: "error", message: "Azure OpenAI credentials not configured" };
    return;
  }

  const url = `${endpoint.replace(/\/$/, "")}/openai/deployments/${deployment}/chat/completions?api-version=${apiVersion}`;

  let portfolio = createPortfolio();
  const trades: Trade[] = [];

  // Emit initial portfolio state
  yield { type: "portfolio_update", portfolio };

  // Sort scenarios by catalyst date
  const sorted = [...allScenarios].sort(
    (a, b) => a.catalyst_date.localeCompare(b.catalyst_date)
  );

  // ── Outer loop: one catalyst at a time ──────────────────────────────
  let previousDate: string | null = null;

  for (const scenario of sorted) {
    // ── Day-by-day mark-to-market between catalysts ────────────────
    if (previousDate && portfolio.positions.length > 0 && scenario.catalyst_date !== previousDate) {
      const tickers = portfolio.positions.map((p) => p.ticker);
      const tradingDays = getUnionTradingDays(tickers, previousDate, scenario.catalyst_date);

      for (const day of tradingDays) {
        const priceMap: Record<string, number> = {};
        let hasAny = false;
        for (const ticker of tickers) {
          const price = getClosingPrice(ticker, day);
          if (price != null) {
            priceMap[ticker] = price;
            hasAny = true;
          }
        }
        if (!hasAny) continue;

        portfolio = markToMarket(portfolio, priceMap);
        const pctChange = ((portfolio.total_value - portfolio.starting_cash) / portfolio.starting_cash) * 100;
        const sign = pctChange >= 0 ? "+" : "";
        yield { type: "status", message: `${day}: portfolio ${sign}${pctChange.toFixed(2)}%` };
        yield { type: "portfolio_update", portfolio };
        await sleep(50);
      }
    }
    previousDate = scenario.catalyst_date;

    // Scoped context: only this catalyst's scenario is visible to tools
    const ctx: ToolContext = {
      portfolio,
      scenarios: [scenario],
      onPortfolioUpdate: (p) => {
        portfolio = p;
      },
      onTrade: (t) => {
        trades.push(t);
      },
    };

    yield { type: "scenario_loaded", scenario };
    yield { type: "status", message: `Analyzing ${scenario.ticker}...` };

    const systemPrompt = buildCatalystPrompt(scenario, ctx.portfolio, customStrategy);

    const messages: ChatMessage[] = [
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content: `Analyze the ${scenario.ticker} catalyst data. Compare results to SOC, then decide whether to trade and what position to take.`,
      },
    ];

    // Inner agentic loop: max 5 turns per catalyst
    for (let turn = 0; turn < 5; turn++) {
      yield { type: "status", message: `${scenario.ticker}: calling model...`, turn };

      let response: Response;
      try {
        response = await callAzure(url, apiKey, messages);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Unknown error";
        yield { type: "error", message };
        // Settle partial and return
        const priceMapPartial: Record<string, number> = {};
        for (const s of allScenarios) priceMapPartial[s.ticker] = s.post_price;
        portfolio = settlePortfolio(ctx.portfolio, priceMapPartial);
        yield { type: "portfolio_update", portfolio };
        yield { type: "done", final_portfolio: portfolio, reward: calculateReward(portfolio) };
        return;
      }

      if (!response.ok) {
        const errText = await response.text();
        yield { type: "error", message: `Azure OpenAI error: ${response.status} ${errText}` };
        return;
      }

      // Consume streaming response
      let assistantContent: string | null = null;
      let toolCalls: ToolCall[] = [];
      let finishReason = "stop";

      for await (const result of consumeStream(response)) {
        if (result.contentDelta) {
          yield { type: "message_delta", content: result.contentDelta };
        }
        if (result.done) {
          assistantContent = result.content;
          toolCalls = result.toolCalls;
          finishReason = result.finishReason;
        }
      }

      // Handle tool calls
      if (toolCalls.length > 0) {
        messages.push({
          role: "assistant",
          content: assistantContent,
          tool_calls: toolCalls,
        });

        for (const toolCall of toolCalls) {
          const toolName = toolCall.function.name;
          let input: Record<string, unknown>;
          try {
            input = JSON.parse(toolCall.function.arguments);
          } catch {
            input = {};
          }

          yield { type: "tool_call", tool: toolName, input };

          const result = handleToolCall(toolName, input, ctx);
          yield { type: "tool_result", tool: toolName, result };

          if (toolName === "execute_trade" && !("error" in result)) {
            const lastTrade = trades[trades.length - 1];
            if (lastTrade) {
              yield { type: "trade", trade: lastTrade };
            }
            yield { type: "portfolio_update", portfolio: ctx.portfolio };
          }

          messages.push({
            role: "tool",
            content: JSON.stringify(result),
            tool_call_id: toolCall.id,
          });
        }

        continue; // next turn for this catalyst
      }

      // No tool calls + stop → done with this catalyst
      if (finishReason === "stop") {
        break;
      }
    }
  }

  // Settle portfolio with post-prices
  const priceMap: Record<string, number> = {};
  for (const s of allScenarios) {
    priceMap[s.ticker] = s.post_price;
  }
  portfolio = settlePortfolio(portfolio, priceMap);
  const reward = calculateReward(portfolio);

  yield { type: "portfolio_update", portfolio };
  yield { type: "done", final_portfolio: portfolio, reward };
}

