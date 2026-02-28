import { runAgent } from "@/lib/agent/runner";
import { CatalystScenario } from "@/lib/agent/types";
import { readFileSync } from "fs";
import { join } from "path";

function loadScenarios(): CatalystScenario[] {
  const filePath = join(process.cwd(), "public", "data", "catalyst_scenarios.json");
  return JSON.parse(readFileSync(filePath, "utf-8"));
}

export async function POST(request: Request) {
  if (!process.env.AZURE_OPENAI_API_KEY || !process.env.AZURE_OPENAI_ENDPOINT) {
    return new Response(
      JSON.stringify({ error: "Azure OpenAI credentials not set in environment" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  let customStrategy: string | undefined;
  try {
    const body = await request.json();
    customStrategy = body.strategy_prompt || undefined;
  } catch {
    // no body or invalid JSON — that's fine
  }

  const scenarios = loadScenarios();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of runAgent(scenarios, customStrategy)) {
          const data = `data: ${JSON.stringify(event)}\n\n`;
          controller.enqueue(encoder.encode(data));
        }
        controller.close();
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Agent error";
        const errorEvent = `data: ${JSON.stringify({ type: "error", message })}\n\n`;
        controller.enqueue(encoder.encode(errorEvent));
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
