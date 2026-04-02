import { callJSON } from "./providers.js";
import { ReleaseNotesExtractRequest, BreakingChangesExtract, type TBreakingChangesExtract } from "../schemas.js";
import { writeFileSync } from "fs";
import { join } from "path";

export async function extractBreakingLLM(provider: any, req: any, debugDir?: string): Promise<TBreakingChangesExtract> {
  const input = ReleaseNotesExtractRequest.parse(req);
  const system = `You are an expert at analyzing release notes and documentation for JavaScript/TypeScript packages.

Your task is to carefully analyze the release notes for ${input.package}, comparing version ${input.fromVersion} to version ${input.toVersion}.

Focus on:
1. Identifying the most impactful breaking changes that could affect existing code
2. API changes, deprecations, and removals
3. Configuration changes that require manual intervention
4. Behavioral changes that could cause runtime issues
5. Migration steps mentioned in the release notes

For each breaking change, provide:
- A clear, specific ID
- A concise summary of what changed
- The impact area (e.g., "API", "Config", "Build", "Runtime")
- Severity level (low/medium/high)
- Migration hints if available in the notes

Also capture non-breaking highlights like new features, performance improvements, and bug fixes that are worth noting.

Output JSON matching BreakingChangesExtract: {breakingChanges[], nonBreakingHighlights[]}.
Limits:
- breakingChanges: max 15 items
- nonBreakingHighlights: max 10 short items
Avoid inventing items; if unsure, keep arrays small and concise.`;

  // Save the final prompt being sent to AI
  if (debugDir) {
    const finalPrompt = {
      provider,
      timestamp: new Date().toISOString(),
      system,
      input
    };
    writeFileSync(
      join(debugDir, "extract-breaking.final-prompt.json"),
      JSON.stringify(finalPrompt, null, 2),
      "utf8"
    );
  }

  const raw = await callJSON(provider, system, input, "BreakingChangesExtract", {
    onRawResponse: (meta) => {
      if (!debugDir) return;
      writeFileSync(
        join(debugDir, "extract-breaking.raw-response.json"),
        JSON.stringify(meta, null, 2),
        "utf8"
      );
    }
  });
  
  // Normalize the response to match our schema
  const normalized: any = {
    breakingChanges: (raw.breakingChanges || []).map((bc: any) => ({
      id: bc.id || "",
      summary: bc.summary || "",
      impactArea: bc.impactArea || "",
      severity: normalizeSeverity(bc.severity),
      versions: bc.versions,
      migrationHints: bc.migrationHints ?? bc.migrationHint
    })),
    nonBreakingHighlights: raw.nonBreakingHighlights || []
  };
  
  return BreakingChangesExtract.parse(normalized);
}

function normalizeSeverity(severity: any): "low" | "medium" | "high" {
  if (!severity) return "medium";
  const s = String(severity).toLowerCase();
  
  // Map common variations
  if (s === "critical" || s === "high") return "high";
  if (s === "moderate" || s === "medium" || s === "med") return "medium";
  if (s === "minor" || s === "low") return "low";
  
  // Default to medium if unknown
  return "medium";
}
