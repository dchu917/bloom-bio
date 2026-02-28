import { AgentEvent, CatalystScenario, Portfolio, Trade } from "./types";
import { TOOL_DEFINITIONS, handleToolCall, ToolContext } from "./tools";
import { buildSystemPrompt } from "./system-prompt";
import {
  createPortfolio,
  settlePortfolio,
  calculateReward,
} from "../trading/portfolio";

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

interface ChatCompletionResponse {
  choices: Array<{
    message: {
      role: string;
      content: string | null;
      tool_calls?: ToolCall[];
    };
    finish_reason: string;
  }>;
}

export async function* runAgent(
  allScenarios: CatalystScenario[],
  customStrategy?: string
): AsyncGenerator<AgentEvent> {
  const apiKey = process.env.AZURE_OPENAI_API_KEY;
  const endpoint = process.env.AZURE_OPENAI_ENDPOINT;
  const apiVersion = process.env.AZURE_OPENAI_API_VERSION || "2025-01-01-preview";
  const deployment = process.env.AZURE_OPENAI_DEPLOYMENT || "gpt-5";

  if (!apiKey || !endpoint) {
    yield { type: "error", message: "Azure OpenAI credentials not configured" };
    return;
  }

  const url = `${endpoint.replace(/\/$/, "")}/openai/deployments/${deployment}/chat/completions?api-version=${apiVersion}`;

  let portfolio = createPortfolio();
  const trades: Trade[] = [];

  // Emit initial state
  for (const scenario of allScenarios) {
    yield { type: "scenario_loaded", scenario };
  }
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

  // Agentic loop - max 30 turns for multiple stocks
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
        max_completion_tokens: 4096,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      yield { type: "error", message: `Azure OpenAI error: ${response.status} ${errText}` };
      return;
    }

    const data: ChatCompletionResponse = await response.json();
    const choice = data.choices[0];
    if (!choice) {
      yield { type: "error", message: "No response from model" };
      return;
    }

    const assistantMessage = choice.message;

    // Emit text content
    if (assistantMessage.content) {
      yield { type: "message", content: assistantMessage.content };
    }

    // Handle tool calls
    if (assistantMessage.tool_calls && assistantMessage.tool_calls.length > 0) {
      // Add assistant message with tool_calls to history
      messages.push({
        role: "assistant",
        content: assistantMessage.content,
        tool_calls: assistantMessage.tool_calls,
      });

      for (const toolCall of assistantMessage.tool_calls) {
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

        // Emit trade/portfolio events
        if (toolName === "execute_trade" && !("error" in result)) {
          const lastTrade = trades[trades.length - 1];
          if (lastTrade) {
            yield { type: "trade", trade: lastTrade };
          }
          yield { type: "portfolio_update", portfolio: ctx.portfolio };
        }

        // Add tool result to messages
        messages.push({
          role: "tool",
          content: JSON.stringify(result),
          tool_call_id: toolCall.id,
        });
      }

      // Continue loop to get next response
      continue;
    }

    // No tool calls and finish_reason is "stop" — agent is done
    if (choice.finish_reason === "stop") {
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
  yield { type: "done", final_portfolio: portfolio, reward };
}
