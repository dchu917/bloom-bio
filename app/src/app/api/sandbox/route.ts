import { Daytona, Sandbox } from "@daytonaio/sdk";

export const dynamic = "force-dynamic";

// ── In-memory sandbox store ─────────────────────────────────────────

interface SandboxEntry {
  sandbox: Sandbox;
  createdAt: number;
}

const activeSandboxes = new Map<string, SandboxEntry>();

// ── POST: Create sandbox ────────────────────────────────────────────

export async function POST(request: Request) {
  const apiKey = process.env.DAYTONA_API_KEY;
  if (!apiKey) {
    return Response.json(
      { error: "DAYTONA_API_KEY not set in environment" },
      { status: 500 }
    );
  }

  const openaiKey = process.env.OPENAI_API_KEY;
  if (!openaiKey) {
    return Response.json(
      { error: "OPENAI_API_KEY not set in environment" },
      { status: 500 }
    );
  }

  let urls: string[];
  let scenarioId: string;
  let ticker: string;
  try {
    const body = await request.json();
    urls = body.urls;
    scenarioId = body.scenarioId || "unknown";
    ticker = body.ticker || "";
    if (!Array.isArray(urls) || urls.length === 0) {
      return Response.json(
        { error: "urls must be a non-empty array" },
        { status: 400 }
      );
    }
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  try {
    const daytona = new Daytona({ apiKey });

    // Use default sandbox (supports computerUse) — no custom snapshot
    const sandbox = await daytona.create(
      {
        envVars: {
          OPENAI_API_KEY: openaiKey,
        },
        labels: {
          feature: "browser-sandbox",
          scenarioId,
          ticker,
        },
        public: true,
        autoStopInterval: 15,
      },
      { timeout: 120 }
    );

    // Start computerUse (Xvfb, xfce4, x11vnc, noVNC)
    await sandbox.computerUse.start();

    // Install browser-use in a Python 3.13 venv (default sandbox has 3.14 which is incompatible)
    // executeCommand(command, cwd?, env?, timeout?)
    await sandbox.process.executeCommand(
      "python3.13 -m venv /tmp/bu-venv && /tmp/bu-venv/bin/pip install browser-use uv 2>&1",
      undefined,
      undefined,
      120
    );
    await sandbox.process.executeCommand(
      "/tmp/bu-venv/bin/browser-use install 2>&1",
      undefined,
      undefined,
      120
    );

    // Build the task description
    const urlList = urls
      .map((u, i) => `  ${i + 1}. ${u}`)
      .join("\\n");
    const task = `Navigate to each of these clinical trial research pages in order:\\n${urlList}\\nFor each page, wait for it to fully load, scroll through the content slowly so the viewer can read it, pause 5 seconds on each page before moving to the next. If a page has tabs or expandable sections with trial data, click on them.`;

    // Write a Python script that uses browser-use Agent API directly
    // (the CLI --llm flag has a bug, so we use the API)
    const escapedTask = task.replace(/"/g, '\\"');
    await sandbox.process.executeCommand(
      `cat > /tmp/run_agent.py << 'PYEOF'
import asyncio, os
from browser_use import Agent, BrowserProfile, BrowserSession
from browser_use.llm.openai.chat import ChatOpenAI

async def main():
    llm = ChatOpenAI(model="gpt-4o")
    profile = BrowserProfile(headless=False, disable_security=True)
    session = BrowserSession(browser_profile=profile)
    agent = Agent(
        task="""${escapedTask}""",
        llm=llm,
        browser_session=session,
    )
    result = await agent.run()
    print("Done:", result)

asyncio.run(main())
PYEOF`
    );

    // Run the agent script in the background with DISPLAY=:0 for the Xvfb screen
    await sandbox.process.executeCommand(
      `nohup env DISPLAY=:0 /tmp/bu-venv/bin/python3.13 /tmp/run_agent.py > /tmp/agent.log 2>&1 &`
    );

    // Get signed preview URL for noVNC (port 6080) — embeddable in iframe
    const preview = await sandbox.getSignedPreviewUrl(6080, 3600);

    // Store for cleanup
    activeSandboxes.set(sandbox.id, { sandbox, createdAt: Date.now() });
    // Auto-cleanup after 30 minutes
    setTimeout(() => {
      const entry = activeSandboxes.get(sandbox.id);
      if (entry) {
        activeSandboxes.delete(sandbox.id);
        entry.sandbox.delete(30).catch(() => {});
      }
    }, 30 * 60 * 1000);

    // Append vnc_lite.html with autoconnect for direct VNC viewing
    const baseUrl = preview.url.replace(/\/$/, "");
    const vncUrl = `${baseUrl}/vnc_lite.html?autoconnect=true&resize=scale`;

    return Response.json({
      sandboxId: sandbox.id,
      vncUrl,
    });
  } catch (err: unknown) {
    console.error("[sandbox] Error:", err);
    const message = err instanceof Error ? err.message : "Sandbox creation failed";
    return Response.json({ error: message }, { status: 500 });
  }
}

// ── DELETE: Destroy sandbox ─────────────────────────────────────────

export async function DELETE(request: Request) {
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  if (!id) {
    return Response.json({ error: "Missing sandbox id" }, { status: 400 });
  }

  const entry = activeSandboxes.get(id);
  if (entry) {
    activeSandboxes.delete(id);
    try {
      await entry.sandbox.delete(30);
    } catch {
      // Sandbox may already be stopped/deleted
    }
  }

  return Response.json({ ok: true });
}
