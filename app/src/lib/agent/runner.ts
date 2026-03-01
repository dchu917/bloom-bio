import { AgentEvent, CatalystScenario, Portfolio, Trade } from "./types";
import { TOOL_DEFINITIONS, handleToolCall, ToolContext } from "./tools";
import { buildSystemPrompt } from "./system-prompt";
import {
  createPortfolio,
  settlePortfolio,
  calculateReward,
} from "../trading/portfolio";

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

// ── Consume a streaming response, yielding AgentEvents ────────────────

async function* consumeStream(
  response: Response
): AsyncGenerator<{
  content: string | null;
  toolCalls: ToolCall[];
  finishReason: string;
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

    // Accumulate text content
    if (delta.content) {
      content += delta.content;

      // Yield partial content at sentence boundaries for smooth streaming
      // Check if we've accumulated a new sentence since last yield
      const newContent = content.slice(lastYieldedLength);
      if (
        newContent.includes(". ") ||
        newContent.includes(".\n") ||
        newContent.includes("! ") ||
        newContent.includes("? ") ||
        newContent.includes(":\n") ||
        newContent.length > 80
      ) {
        lastYieldedLength = content.length;
        // Yield is handled by caller — we just accumulate here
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

  yield {
    content: content || null,
    toolCalls,
    finishReason,
  };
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

  const ctx: ToolContext = {
    portfolio,
    scenarios: allScenarios,
    onPortfolioUpdate: (p) => {
      portfolio = p;
    },
    onTrade: (t) => {
      trades.push(t);
    },
  };

  const systemPrompt = buildSystemPrompt(allScenarios, customStrategy);

  const messages: ChatMessage[] = [
    { role: "system", content: systemPrompt },
    {
      role: "user",
      content: `Analyze all ${allScenarios.length} biotech catalysts and build your portfolio. Start by comparing each stock's reported results to the standard of care, then make your trading decisions.`,
    },
  ];

  // Agentic loop
  for (let turn = 0; turn < 30; turn++) {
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
    });

    if (!response.ok) {
      const errText = await response.text();
      yield {
        type: "error",
        message: `Azure OpenAI error: ${response.status} ${errText}`,
      };
      return;
    }

    // Consume the streaming response
    let assistantContent: string | null = null;
    let toolCalls: ToolCall[] = [];
    let finishReason = "stop";

    for await (const result of consumeStream(response)) {
      assistantContent = result.content;
      toolCalls = result.toolCalls;
      finishReason = result.finishReason;
    }

    // Emit text content — stream it in chunks for smooth appearance
    if (assistantContent) {
      // Split long messages into paragraph-sized chunks
      const chunks = splitIntoChunks(assistantContent);
      for (const chunk of chunks) {
        yield { type: "message", content: chunk };
        if (chunks.length > 1) await sleep(150);
      }
    }

    // Handle tool calls with pacing
    if (toolCalls.length > 0) {
      messages.push({
        role: "assistant",
        content: assistantContent,
        tool_calls: toolCalls,
      });

      for (let i = 0; i < toolCalls.length; i++) {
        const toolCall = toolCalls[i];
        const toolName = toolCall.function.name;
        let input: Record<string, unknown>;
        try {
          input = JSON.parse(toolCall.function.arguments);
        } catch {
          input = {};
        }

        // Pace between tool calls — pause before each tool call
        if (i > 0) await sleep(200);

        yield { type: "tool_call", tool: toolName, input };
        await sleep(150);

        const result = handleToolCall(toolName, input, ctx);
        yield { type: "tool_result", tool: toolName, result };

        // Emit trade/portfolio events with pacing
        if (toolName === "execute_trade" && !("error" in result)) {
          await sleep(200);
          const lastTrade = trades[trades.length - 1];
          if (lastTrade) {
            yield { type: "trade", trade: lastTrade };
            await sleep(150);
          }
          yield { type: "portfolio_update", portfolio: ctx.portfolio };
        }

        messages.push({
          role: "tool",
          content: JSON.stringify(result),
          tool_call_id: toolCall.id,
        });
      }

      continue;
    }

    // No tool calls and finish_reason is "stop" — agent is done
    if (finishReason === "stop") {
      break;
    }
  }

  // Settle portfolio with post-prices
  const priceMap: Record<string, number> = {};
  for (const s of allScenarios) {
    priceMap[s.ticker] = s.post_price;
  }
  portfolio = settlePortfolio(ctx.portfolio, priceMap);
  const reward = calculateReward(portfolio);

  yield { type: "portfolio_update", portfolio };
  await sleep(200);
  yield { type: "done", final_portfolio: portfolio, reward };
}

// ── Split message into readable chunks ────────────────────────────────

function splitIntoChunks(text: string): string[] {
  // Split on double newlines (paragraphs) or after ~200 chars at sentence boundary
  const paragraphs = text.split(/\n\n+/);
  const chunks: string[] = [];

  for (const para of paragraphs) {
    if (para.length <= 250) {
      chunks.push(para);
    } else {
      // Split long paragraphs at sentence boundaries
      let remaining = para;
      while (remaining.length > 250) {
        // Find a sentence boundary near 200 chars
        let splitAt = -1;
        for (const sep of [". ", ".\n", "! ", "? "]) {
          const idx = remaining.indexOf(sep, 120);
          if (idx !== -1 && idx < 300) {
            splitAt = idx + sep.length;
            break;
          }
        }
        if (splitAt === -1) splitAt = 250;
        chunks.push(remaining.slice(0, splitAt).trim());
        remaining = remaining.slice(splitAt).trim();
      }
      if (remaining) chunks.push(remaining);
    }
  }

  return chunks.filter((c) => c.length > 0);
}
