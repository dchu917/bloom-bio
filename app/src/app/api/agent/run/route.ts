import { runAgent } from "@/lib/agent/runner";
import { CatalystScenario, AgentEvent } from "@/lib/agent/types";
import { readFileSync } from "fs";
import { join } from "path";

export const dynamic = "force-dynamic";

// ── Server-side run store ────────────────────────────────────────────

interface RunState {
  id: string;
  events: AgentEvent[];
  done: boolean;
}

const activeRuns = new Map<string, RunState>();

function createRun(id: string): RunState {
  const run: RunState = { id, events: [], done: false };
  activeRuns.set(id, run);
  // Clean up after 30 minutes
  setTimeout(() => activeRuns.delete(id), 30 * 60 * 1000);
  return run;
}

function pushEvent(run: RunState, event: AgentEvent) {
  run.events.push(event);
  if (event.type === "done" || event.type === "error") {
    run.done = true;
  }
}

// ── Route handlers ───────────────────────────────────────────────────

function loadScenarios(): CatalystScenario[] {
  const filePath = join(process.cwd(), "public", "data", "catalyst_scenarios.json");
  return JSON.parse(readFileSync(filePath, "utf-8"));
}

/** POST: Start a new agent run. Returns run ID as JSON. */
export async function POST(request: Request) {
  if (!process.env.AZURE_OPENAI_API_KEY || !process.env.AZURE_OPENAI_ENDPOINT) {
    return Response.json(
      { error: "Azure OpenAI credentials not set in environment" },
      { status: 500 }
    );
  }

  let customStrategy: string | undefined;
  let scenarios: CatalystScenario[];
  try {
    const body = await request.json();
    customStrategy = body.strategy_prompt || undefined;
    scenarios = body.scenarios?.length ? body.scenarios : loadScenarios();
  } catch {
    scenarios = loadScenarios();
  }
  const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const run = createRun(runId);

  // Start agent in background — NOT tied to this HTTP connection
  (async () => {
    try {
      for await (const event of runAgent(scenarios, customStrategy)) {
        pushEvent(run, event);
      }
      // Ensure run is marked done even if generator ends without done event
      if (!run.done) {
        run.done = true;
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Agent error";
      pushEvent(run, { type: "error", message });
    }
  })();

  return Response.json({ run_id: runId });
}

/** GET: Poll for events from an existing run. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const runId = url.searchParams.get("id");
  const from = parseInt(url.searchParams.get("from") || "0");

  if (!runId) {
    return Response.json({ error: "Missing run ID" }, { status: 400 });
  }

  const run = activeRuns.get(runId);
  if (!run) {
    return Response.json({ error: "Run not found or expired" }, { status: 404 });
  }

  return Response.json({
    events: run.events.slice(from),
    done: run.done,
    total: run.events.length,
  });
}
