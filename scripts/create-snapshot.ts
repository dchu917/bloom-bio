/**
 * Create a Daytona snapshot with browser-use + chromium pre-installed.
 * Run: DAYTONA_API_KEY=... npx tsx scripts/create-snapshot.ts
 */
import { Daytona, Image } from "@daytonaio/sdk";

const DAYTONA_API_KEY = process.env.DAYTONA_API_KEY;
if (!DAYTONA_API_KEY) {
  console.error("Set DAYTONA_API_KEY env var");
  process.exit(1);
}

const SNAPSHOT_NAME = "browser-use-sandbox";

async function main() {
  const daytona = new Daytona({ apiKey: DAYTONA_API_KEY });

  // Build a declarative image with browser-use + chromium pre-installed
  // Install uv first (needed by browser-use install), then browser-use + playwright chromium
  const image = Image.debianSlim("3.12")
    .pipInstall(["browser-use", "uv"])
    .runCommands(
      "browser-use install",
      "playwright install-deps chromium"
    );

  console.log(`Creating snapshot "${SNAPSHOT_NAME}" with browser-use pre-installed...`);
  console.log("This will take a few minutes on first run.\n");

  await daytona.snapshot.create(
    {
      name: SNAPSHOT_NAME,
      image,
      resources: { cpu: 2, memory: 4, disk: 8 },
    },
    { onLogs: (msg: string) => process.stdout.write(msg) }
  );

  console.log(`\nSnapshot "${SNAPSHOT_NAME}" created successfully!`);
  console.log("You can now use it in the sandbox API route.");
}

main().catch((err) => {
  console.error("Failed:", err.message || err);
  process.exit(1);
});
