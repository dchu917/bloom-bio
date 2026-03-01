import { NextRequest, NextResponse } from "next/server";
import { spawn } from "child_process";
import path from "path";

export async function POST(req: NextRequest) {
  const { url } = (await req.json()) as { url: string };

  if (!url || typeof url !== "string") {
    return NextResponse.json({ error: "Missing url" }, { status: 400 });
  }

  // Validate URL format
  try {
    new URL(url);
  } catch {
    return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
  }

  const scriptPath = path.resolve(process.cwd(), "..", "scripts", "browse_screenshot.py");
  const pythonPath = path.resolve(process.cwd(), "..", ".venv", "bin", "python");

  return new Promise<NextResponse>((resolve) => {
    const child = spawn(pythonPath, [scriptPath, url], {
      timeout: 15000,
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("close", (code) => {
      if (code !== 0) {
        resolve(
          NextResponse.json(
            { error: stderr || `Process exited with code ${code}` },
            { status: 500 }
          )
        );
        return;
      }
      try {
        const result = JSON.parse(stdout.trim());
        if (result.error) {
          resolve(NextResponse.json(result, { status: 500 }));
        } else {
          resolve(NextResponse.json(result));
        }
      } catch {
        resolve(
          NextResponse.json(
            { error: "Failed to parse screenshot result" },
            { status: 500 }
          )
        );
      }
    });

    child.on("error", (err) => {
      resolve(
        NextResponse.json(
          { error: `Spawn error: ${err.message}` },
          { status: 500 }
        )
      );
    });
  });
}
