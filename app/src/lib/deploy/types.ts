// ── Deploy Sources ──────────────────────────────────────────────────

export type DeploySource = "fda" | "sec" | "pubmed";

// ── Deploy Events ──────────────────────────────────────────────────

export type DeployEvent =
  | { type: "status"; message: string; source?: DeploySource }
  | { type: "browser_action"; action: string; url: string; source: DeploySource }
  | { type: "screenshot"; image_base64: string; source: DeploySource }
  | { type: "thinking"; content: string; source: DeploySource }
  | { type: "finding"; title: string; summary: string; url: string; source: DeploySource; relevance: number }
  | { type: "error"; message: string; source?: DeploySource }
  | { type: "done"; message: string };
