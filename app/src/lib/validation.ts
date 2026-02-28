/**
 * Data validation utilities for Bloom Bio Trading Arena.
 *
 * Use these to validate catalyst scenarios, SOC data, and PubMed articles
 * when swapping scaffold data for real data sources.
 *
 * Run: npx tsx src/lib/validation.ts
 */

import { CatalystScenario } from "./agent/types";
import { readFileSync } from "fs";
import { join } from "path";

// ── Catalyst Scenario Validation ──────────────────────────────────

interface ValidationError {
  field: string;
  message: string;
  scenario_id?: string;
}

export function validateScenario(s: Record<string, unknown>, index: number): ValidationError[] {
  const errors: ValidationError[] = [];
  const id = (s.id as string) || `index-${index}`;

  // Required string fields
  const requiredStrings = ["id", "ticker", "company", "disease", "line", "phase", "trial_name", "drug_name", "mechanism", "press_release_summary", "catalyst_date"];
  for (const field of requiredStrings) {
    if (typeof s[field] !== "string" || (s[field] as string).trim() === "") {
      errors.push({ field, message: `Missing or empty`, scenario_id: id });
    }
  }

  // Ticker format
  if (typeof s.ticker === "string" && !/^[A-Z]{2,6}$/.test(s.ticker as string)) {
    errors.push({ field: "ticker", message: `Invalid format "${s.ticker}" — expected 2-6 uppercase letters`, scenario_id: id });
  }

  // Catalyst date format
  if (typeof s.catalyst_date === "string" && !/^\d{4}-\d{2}-\d{2}$/.test(s.catalyst_date as string)) {
    errors.push({ field: "catalyst_date", message: `Invalid date format "${s.catalyst_date}" — expected YYYY-MM-DD`, scenario_id: id });
  }

  // Numeric fields
  if (typeof s.reported_orr !== "number" || s.reported_orr < 0 || s.reported_orr > 100) {
    errors.push({ field: "reported_orr", message: `Must be a number 0-100, got ${s.reported_orr}`, scenario_id: id });
  }

  if (s.reported_median_pfs !== null && (typeof s.reported_median_pfs !== "number" || (s.reported_median_pfs as number) <= 0)) {
    errors.push({ field: "reported_median_pfs", message: `Must be null or a positive number, got ${s.reported_median_pfs}`, scenario_id: id });
  }

  if (s.reported_median_os !== null && (typeof s.reported_median_os !== "number" || (s.reported_median_os as number) <= 0)) {
    errors.push({ field: "reported_median_os", message: `Must be null or a positive number, got ${s.reported_median_os}`, scenario_id: id });
  }

  // Price validation
  if (typeof s.pre_price !== "number" || (s.pre_price as number) <= 0) {
    errors.push({ field: "pre_price", message: `Must be a positive number, got ${s.pre_price}`, scenario_id: id });
  }
  if (typeof s.post_price !== "number" || (s.post_price as number) <= 0) {
    errors.push({ field: "post_price", message: `Must be a positive number, got ${s.post_price}`, scenario_id: id });
  }

  // Market cap
  if (typeof s.market_cap_mm !== "number" || (s.market_cap_mm as number) <= 0) {
    errors.push({ field: "market_cap_mm", message: `Must be a positive number (in millions), got ${s.market_cap_mm}`, scenario_id: id });
  }

  // Difficulty
  if (!["easy", "medium", "hard"].includes(s.difficulty as string)) {
    errors.push({ field: "difficulty", message: `Must be "easy", "medium", or "hard", got "${s.difficulty}"`, scenario_id: id });
  }

  // Line format
  const validLines = ["1L", "2L", "2L+", "3L", "3L+"];
  if (typeof s.line === "string" && !validLines.includes(s.line as string)) {
    errors.push({ field: "line", message: `Unusual line "${s.line}" — typical values: ${validLines.join(", ")}`, scenario_id: id });
  }

  return errors;
}

export function validateAllScenarios(scenarios: Record<string, unknown>[]): { valid: boolean; errors: ValidationError[]; warnings: string[] } {
  const errors: ValidationError[] = [];
  const warnings: string[] = [];

  // Check array
  if (!Array.isArray(scenarios) || scenarios.length === 0) {
    return { valid: false, errors: [{ field: "root", message: "Scenarios must be a non-empty array" }], warnings };
  }

  // Validate each scenario
  for (let i = 0; i < scenarios.length; i++) {
    errors.push(...validateScenario(scenarios[i], i));
  }

  // Check for duplicate tickers
  const tickers = scenarios.map((s) => s.ticker as string);
  const dupes = tickers.filter((t, i) => tickers.indexOf(t) !== i);
  if (dupes.length > 0) {
    errors.push({ field: "ticker", message: `Duplicate tickers: ${[...new Set(dupes)].join(", ")}` });
  }

  // Check for duplicate IDs
  const ids = scenarios.map((s) => s.id as string);
  const dupeIds = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dupeIds.length > 0) {
    errors.push({ field: "id", message: `Duplicate IDs: ${[...new Set(dupeIds)].join(", ")}` });
  }

  // Warnings for data quality
  for (const s of scenarios as unknown as CatalystScenario[]) {
    const pctChange = ((s.post_price - s.pre_price) / s.pre_price) * 100;
    if (Math.abs(pctChange) > 100) {
      warnings.push(`${s.ticker}: post_price implies ${pctChange.toFixed(0)}% move — verify this is realistic`);
    }
    if (s.market_cap_mm < 100) {
      warnings.push(`${s.ticker}: market_cap_mm=$${s.market_cap_mm}M — very small cap, verify this is intended`);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

// ── SOC Data Validation ───────────────────────────────────────────

export function validateSocData(dataDir: string): { valid: boolean; errors: string[]; matchedDiseases: string[]; unmatchedDiseases: string[] } {
  const errors: string[] = [];

  // Try loading SOC files
  let orrData: Array<{ disease: string; line: string; soc_orr: number }> = [];
  let endpointsData: Array<{ disease: string; line: string; endpoint_type: string; value: number }> = [];

  try {
    orrData = JSON.parse(readFileSync(join(dataDir, "soc_orr_reference.json"), "utf-8"));
  } catch (e) {
    errors.push(`Cannot load soc_orr_reference.json: ${e}`);
  }

  try {
    endpointsData = JSON.parse(readFileSync(join(dataDir, "soc_endpoints_reference.json"), "utf-8"));
  } catch (e) {
    errors.push(`Cannot load soc_endpoints_reference.json: ${e}`);
  }

  // Cross-reference with catalyst scenarios
  let scenarios: CatalystScenario[] = [];
  try {
    scenarios = JSON.parse(readFileSync(join(dataDir, "catalyst_scenarios.json"), "utf-8"));
  } catch (e) {
    errors.push(`Cannot load catalyst_scenarios.json: ${e}`);
  }

  // Disease name aliases (same as tools.ts)
  const aliases: Record<string, string> = {
    "head and neck": "hnscc",
    "head & neck": "hnscc",
    "pancreatic": "pdac",
    "pancreas": "pdac",
    "breast (tnbc)": "breast",
    "tnbc": "breast",
    "triple-negative breast": "breast",
  };

  function normalizeLine(line: string): string[] {
    if (line.endsWith("+")) {
      const base = line.replace("+", "");
      const num = parseInt(base);
      return [line, base, `${num + 1}L+`, `${num}L+`];
    }
    return [line];
  }

  const matchedDiseases: string[] = [];
  const unmatchedDiseases: string[] = [];

  for (const s of scenarios) {
    const dLower = s.disease.toLowerCase();
    const diseaseKeys = [dLower, aliases[dLower] || dLower];
    const lineKeys = normalizeLine(s.line);

    const hasOrr = orrData.some(
      (o) => diseaseKeys.includes(o.disease.toLowerCase()) && lineKeys.includes(o.line)
    );
    const hasPfs = endpointsData.some(
      (e) => diseaseKeys.includes(e.disease.toLowerCase()) && lineKeys.includes(e.line) && e.endpoint_type === "median_pfs"
    );

    if (hasOrr || hasPfs) {
      matchedDiseases.push(`${s.ticker}: ${s.disease} ${s.line}`);
    } else {
      unmatchedDiseases.push(`${s.ticker}: ${s.disease} ${s.line}`);
    }
  }

  return { valid: errors.length === 0, errors, matchedDiseases, unmatchedDiseases };
}

// ── PubMed Article Validation ─────────────────────────────────────

interface PubMedArticle {
  pmid: string;
  title: string;
  authors: string;
  journal: string;
  year: number;
  doi: string;
  abstract: string;
  key_findings: string[];
  relevance: string;
}

export function validatePubMedArticle(article: Record<string, unknown>, index: number): ValidationError[] {
  const errors: ValidationError[] = [];
  const pmid = (article.pmid as string) || `article-${index}`;

  const requiredStrings = ["pmid", "title", "authors", "journal", "doi", "abstract", "relevance"];
  for (const field of requiredStrings) {
    if (typeof article[field] !== "string" || (article[field] as string).trim() === "") {
      errors.push({ field, message: `Missing or empty`, scenario_id: pmid });
    }
  }

  if (typeof article.year !== "number" || article.year < 1900 || article.year > 2030) {
    errors.push({ field: "year", message: `Must be a valid year, got ${article.year}`, scenario_id: pmid });
  }

  if (!Array.isArray(article.key_findings) || article.key_findings.length === 0) {
    errors.push({ field: "key_findings", message: `Must be a non-empty array of strings`, scenario_id: pmid });
  }

  // PMID format
  if (typeof article.pmid === "string" && !/^\d+$/.test(article.pmid)) {
    errors.push({ field: "pmid", message: `Should be numeric, got "${article.pmid}"`, scenario_id: pmid });
  }

  // DOI format
  if (typeof article.doi === "string" && !article.doi.startsWith("10.")) {
    errors.push({ field: "doi", message: `Should start with "10.", got "${article.doi}"`, scenario_id: pmid });
  }

  return errors;
}

// ── CLI Runner ────────────────────────────────────────────────────

if (require.main === module) {
  const dataDir = join(process.cwd(), "public", "data");

  console.log("========================================");
  console.log("  Bloom Bio — Data Validation Report");
  console.log("========================================\n");

  // 1. Validate catalyst scenarios
  console.log("1. Catalyst Scenarios");
  console.log("─────────────────────");
  try {
    const scenarios = JSON.parse(readFileSync(join(dataDir, "catalyst_scenarios.json"), "utf-8"));
    const result = validateAllScenarios(scenarios);
    console.log(`   Loaded: ${scenarios.length} scenarios`);

    if (result.valid) {
      console.log("   Status: PASS ✓");
    } else {
      console.log("   Status: FAIL ✗");
      for (const err of result.errors) {
        console.log(`   ERROR [${err.scenario_id || "global"}] ${err.field}: ${err.message}`);
      }
    }
    for (const warn of result.warnings) {
      console.log(`   WARN: ${warn}`);
    }
  } catch (e) {
    console.log(`   FAIL: Cannot load catalyst_scenarios.json — ${e}`);
  }

  // 2. Validate SOC data cross-references
  console.log("\n2. SOC Cross-References");
  console.log("───────────────────────");
  const socResult = validateSocData(dataDir);
  if (socResult.valid) {
    console.log("   SOC files: PASS ✓");
  } else {
    for (const err of socResult.errors) {
      console.log(`   ERROR: ${err}`);
    }
  }
  console.log(`   Matched (have SOC data):   ${socResult.matchedDiseases.length}`);
  for (const m of socResult.matchedDiseases) {
    console.log(`     ✓ ${m}`);
  }
  if (socResult.unmatchedDiseases.length > 0) {
    console.log(`   Unmatched (no SOC data):   ${socResult.unmatchedDiseases.length}`);
    for (const m of socResult.unmatchedDiseases) {
      console.log(`     ✗ ${m} — compare_to_soc will return no data for this`);
    }
  }

  // 3. Summary
  console.log("\n3. Summary");
  console.log("──────────");
  try {
    const scenarios = JSON.parse(readFileSync(join(dataDir, "catalyst_scenarios.json"), "utf-8")) as CatalystScenario[];
    const tickers = scenarios.map((s) => s.ticker);
    const dates = [...new Set(scenarios.map((s) => s.catalyst_date))].sort();
    console.log(`   Tickers: ${tickers.join(", ")}`);
    console.log(`   Date range: ${dates[0]} to ${dates[dates.length - 1]}`);
    console.log(`   Total scenarios: ${scenarios.length}`);
    console.log(`   Difficulty: easy=${scenarios.filter((s) => s.difficulty === "easy").length}, medium=${scenarios.filter((s) => s.difficulty === "medium").length}, hard=${scenarios.filter((s) => s.difficulty === "hard").length}`);
  } catch {
    // already reported
  }

  console.log("\n========================================\n");
}
