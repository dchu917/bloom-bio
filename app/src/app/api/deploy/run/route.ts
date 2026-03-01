import { DeployEvent } from "@/lib/deploy/types";
import { spawn, ChildProcess } from "child_process";
import { join } from "path";

export const dynamic = "force-dynamic";

// ── Server-side run store ────────────────────────────────────────────

interface DeployRunState {
  id: string;
  events: DeployEvent[];
  done: boolean;
  process: ChildProcess | null;
  strategyName: string;
}

const activeRuns = new Map<string, DeployRunState>();

function createRun(id: string, strategyName: string): DeployRunState {
  const run: DeployRunState = {
    id,
    events: [],
    done: false,
    process: null,
    strategyName,
  };
  activeRuns.set(id, run);
  // Clean up after 30 minutes
  setTimeout(() => {
    killRun(run);
    activeRuns.delete(id);
  }, 30 * 60 * 1000);
  return run;
}

function pushEvent(run: DeployRunState, event: DeployEvent) {
  run.events.push(event);
  if (event.type === "done" || event.type === "error") {
    if (event.type === "done") run.done = true;
  }
}

function killRun(run: DeployRunState) {
  if (run.process && !run.process.killed) {
    run.process.kill("SIGTERM");
    run.process = null;
  }
}

// ── Route handlers ───────────────────────────────────────────────────

/** POST: Start a new deploy monitoring run. */
export async function POST(request: Request) {
  let strategyName: string;
  let strategyPrompt: string;

  try {
    const body = await request.json();
    strategyName = body.strategy_name || "Unnamed Strategy";
    strategyPrompt = body.strategy_prompt || "";
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  const runId = `deploy-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const run = createRun(runId, strategyName);

  // Spawn Python subprocess
  const scriptPath = join(process.cwd(), "..", "scripts", "deploy_agent.py");
  const venvPython = join(process.cwd(), "..", ".venv", "bin", "python");

  const child = spawn(venvPython, [scriptPath], {
    env: {
      ...process.env,
      STRATEGY_NAME: strategyName,
      STRATEGY_PROMPT: strategyPrompt,
    },
    stdio: ["pipe", "pipe", "pipe"],
  });

  run.process = child;

  // Push initial status
  pushEvent(run, {
    type: "status",
    message: `Starting deployment monitor for "${strategyName}"...`,
  });

  // Parse JSON lines from stdout
  let stdoutBuffer = "";
  child.stdout.on("data", (chunk: Buffer) => {
    stdoutBuffer += chunk.toString();
    const lines = stdoutBuffer.split("\n");
    // Keep the last (possibly incomplete) line in the buffer
    stdoutBuffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const event = JSON.parse(trimmed) as DeployEvent;
        pushEvent(run, event);
      } catch {
        // Non-JSON output, ignore
      }
    }
  });

  // Capture stderr for errors
  let stderrBuffer = "";
  child.stderr.on("data", (chunk: Buffer) => {
    stderrBuffer += chunk.toString();
  });

  child.on("close", (code) => {
    // Process any remaining buffered output
    if (stdoutBuffer.trim()) {
      try {
        const event = JSON.parse(stdoutBuffer.trim()) as DeployEvent;
        pushEvent(run, event);
      } catch {
        // ignore
      }
    }

    if (!run.done) {
      if (code !== 0 && stderrBuffer) {
        pushEvent(run, {
          type: "error",
          message: stderrBuffer.slice(-500),
        });
      }
      pushEvent(run, {
        type: "done",
        message: code === 0 ? "Monitoring complete" : "Monitoring stopped",
      });
    }
    run.process = null;
  });

  return Response.json({ run_id: runId });
}

/** GET: Poll for events from an existing deploy run. */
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

/** DELETE: Stop a running deploy monitor. */
export async function DELETE(request: Request) {
  const url = new URL(request.url);
  const runId = url.searchParams.get("id");

  if (!runId) {
    return Response.json({ error: "Missing run ID" }, { status: 400 });
  }

  const run = activeRuns.get(runId);
  if (!run) {
    return Response.json({ error: "Run not found" }, { status: 404 });
  }

  killRun(run);
  if (!run.done) {
    pushEvent(run, { type: "done", message: "Monitoring stopped by user" });
  }

  return Response.json({ ok: true });
}
