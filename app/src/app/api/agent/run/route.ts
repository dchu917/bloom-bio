import { runAgent } from "@/lib/agent/runner";
import { CatalystScenario, AgentEvent } from "@/lib/agent/types";
import { readFileSync } from "fs";
import { join } from "path";

export const dynamic = "force-dynamic";

// ── Server-side run store ────────────────────────────────────────────
// Agent runs are decoupled from HTTP connections so they survive
// client disconnects/refreshes.

interface RunState {
  id: string;
  events: AgentEvent[];
  done: boolean;
  waiters: (() => void)[];
}

const activeRuns = new Map<string, RunState>();

function createRun(id: string): RunState {
  const run: RunState = { id, events: [], done: false, waiters: [] };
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
  // Wake all waiting subscribers
  const waiters = run.waiters.splice(0);
  for (const w of waiters) w();
}

function waitForEvent(run: RunState, afterIndex: number): Promise<void> {
  if (afterIndex < run.events.length || run.done) return Promise.resolve();
  return new Promise((resolve) => {
    run.waiters.push(resolve);
  });
}

// ── SSE streaming (shared by POST and GET) ───────────────────────────
//
// Uses TransformStream + writer.write() instead of ReadableStream + enqueue().
// The `await writer.write()` creates back-pressure that forces Node.js to
// flush each chunk to the HTTP response immediately, rather than buffering.

const SSE_HEADERS: Record<string, string> = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
  "Content-Encoding": "none",
};

function streamRun(run: RunState, fromIndex: number): Response {
  const encoder = new TextEncoder();
  const { readable, writable } = new TransformStream();

  // Drive the stream in a detached async closure — the Response is
  // returned immediately with the readable side.
  (async () => {
    const writer = writable.getWriter();
    try {
      // First event: run ID so the client can reconnect
      await writer.write(
        encoder.encode(`data: ${JSON.stringify({ type: "run_id", id: run.id })}\n\n`)
      );

      let index = fromIndex;
      while (true) {
        // Flush all buffered events one-by-one (each await forces a flush)
        while (index < run.events.length) {
          await writer.write(
            encoder.encode(`data: ${JSON.stringify(run.events[index])}\n\n`)
          );
          index++;
        }

        if (run.done) break;

        // Wait for the next event
        await waitForEvent(run, index);
      }
    } catch {
      // Writer closed (client disconnected) — that's fine
    } finally {
      try {
        await writer.close();
      } catch {
        /* already closed */
      }
    }
  })();

  return new Response(readable, { headers: SSE_HEADERS });
}

// ── Route handlers ───────────────────────────────────────────────────

function loadScenarios(): CatalystScenario[] {
  const filePath = join(process.cwd(), "public", "data", "catalyst_scenarios.json");
  return JSON.parse(readFileSync(filePath, "utf-8"));
}

/** POST: Start a new agent run. Agent executes in background. */
export async function POST(request: Request) {
  if (!process.env.AZURE_OPENAI_API_KEY || !process.env.AZURE_OPENAI_ENDPOINT) {
    return new Response(
      JSON.stringify({ error: "Azure OpenAI credentials not set in environment" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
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
        const waiters = run.waiters.splice(0);
        for (const w of waiters) w();
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Agent error";
      pushEvent(run, { type: "error", message });
    }
  })();

  // Stream events to this client (starting from index 0)
  return streamRun(run, 0);
}

/** GET: Reconnect to an existing run (e.g. after page refresh). */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const runId = url.searchParams.get("id");
  const from = parseInt(url.searchParams.get("from") || "0");

  if (!runId) {
    return new Response(
      JSON.stringify({ error: "Missing run ID" }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const run = activeRuns.get(runId);
  if (!run) {
    return new Response(
      JSON.stringify({ error: "Run not found or expired" }),
      { status: 404, headers: { "Content-Type": "application/json" } }
    );
  }

  return streamRun(run, from);
}
