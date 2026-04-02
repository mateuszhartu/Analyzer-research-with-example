import { callJSON } from "./providers.js";
import { PlannerRequest, PlannerOutput, type TPlannerOutput } from "../schemas.js";
import { writeFileSync } from "fs";
import { join } from "path";

export async function planLLM(provider: any, req: any, debugDir?: string): Promise<TPlannerOutput> {
  const input = PlannerRequest.parse(req);
  const system = `You are an expert migration planner for JavaScript/TypeScript package upgrades.

Your task is to create a comprehensive, step-by-step migration plan for upgrading ${input.package} from version ${input.fromVersion} to version ${input.toVersion}.

You will receive:
1. Breaking changes extracted from release notes
2. Usage statistics showing how the package is used in the codebase
3. Vulnerability information
4. Project constraints

Your plan should include:

1. OVERVIEW: A clear summary of the migration effort and what to expect

2. EFFORT ESTIMATION: Categorize as S/M/L (Small/Medium/Large) with rationale
   - S: < 2 hours, minimal changes, low risk
   - M: 2-8 hours, moderate changes, some testing needed
   - L: > 8 hours, significant refactoring, extensive testing

3. ORDERED STEPS: Break down major version jumps if needed (e.g., 12 → 13 → 14 → 15)

4. MIGRATION TASKS: Specific, actionable tasks with clear acceptance criteria. Each task should:
   - Have a unique ID (T1, T2, etc.)
   - Be concrete and testable
   - Include what to change and how to verify it works
   - Mark criticalAttention=true for tasks requiring special care due to major breaking changes
   - Cover code changes, configuration updates, dependency updates, testing

5. VALIDATION CHECKS: Shell commands to run after migration (build, test, lint)

6. EDGE CASES & RISKS: Array of scenarios that might not be covered by the tasks but should be manually verified. Each edge case should have:
   - scenario: what could go wrong
   - reason: why it's not covered in tasks
   - recommendation: how to check/handle it

Output size limits (important):
- Keep output concise and practical.
- orderedSteps: max 5 items
- tasks: max 12 items
- checks: max 8 items
- edgeCases: max 6 items
- Keep each text field to 1 short sentence when possible.

Be specific to the actual package being upgraded. Reference actual APIs, configuration files, and patterns from the usage data.

Return ONLY valid JSON matching PlannerOutput schema.`;

  // Save the final prompt being sent to AI
  if (debugDir) {
    const finalPrompt = {
      provider,
      timestamp: new Date().toISOString(),
      system,
      input
    };
    writeFileSync(
      join(debugDir, "planner.final-prompt.json"),
      JSON.stringify(finalPrompt, null, 2),
      "utf8"
    );
  }

  const raw = await callJSON(provider, system, input, "PlannerOutput", {
    onRawResponse: (meta) => {
      if (!debugDir) return;
      writeFileSync(
        join(debugDir, "planner.raw-response.json"),
        JSON.stringify(meta, null, 2),
        "utf8"
      );
    }
  });
  
  // Normalize the response to match our schema
  const normalized: any = {
    overview: raw.overview || "",
    effort: {
      bucket: normalizeEffortBucket(
        raw.effortEstimation?.category || 
        raw.effortEstimation?.bucket || 
        raw.effort?.bucket || 
        raw.effortEstimation || 
        "M"
      ),
      rationale: raw.effortEstimation?.rationale || raw.rationale || raw.effort?.rationale || "",
      affectedCodePct: raw.affectedCodePct || raw.effort?.affectedCodePct
    },
    orderedSteps: (raw.orderedSteps || []).map((s: any, index: number) => {
      // Handle if orderedSteps is an array of strings
      if (typeof s === "string") {
        // Try to extract version from the string (e.g., "Upgrade to 13.5.6" or "Upgrade from X to Y")
        const versionMatch = s.match(/(?:to|→)\s+([\d.]+(?:-[\w.]+)?)/i);
        return {
          toVersion: versionMatch ? versionMatch[1] : "",
          why: s
        };
      }
      // Handle if it's already an object
      const version = s.toVersion || s.version || "";
      const versionRange = s.versionRange || "";
      const description = s.why || s.description || s.rationale || "";
      
      return {
        toVersion: version || (versionRange ? extractTargetVersion(versionRange) : ""),
        why: description
      };
    }),
    tasks: (raw.tasks || raw.migrationTasks || []).map((t: any, index: number) => {
      const title = t.title || t.description || `Task ${index + 1}`;
      const acceptanceCriteria = firstNonEmpty([
        t.acceptanceCriteria,
        t.acceptance,
        t.verification,
        t.doneWhen,
        t.successCriteria,
        t.expectedOutcome,
        t.description
      ]) || `Task is completed and verified: ${title}.`;

      return {
        id: t.id || `T${index + 1}`,
        title,
        acceptanceCriteria,
        criticalAttention: t.criticalAttention || false
      };
    }),
    checks: (raw.checks || raw.validationChecks || []).map((c: any) => {
      // Handle if checks is an array of objects with command/description
      if (typeof c === "object" && c !== null) {
        return c.command || c.check || c.description || "";
      }
      // Handle if it's already a string
      return String(c);
    }),
    edgeCases: (raw.edgeCases || raw.edgeCasesRisks || raw.edgeCasesAndRisks || []).map((ec: any) => ({
      scenario: ec.scenario || ec.title || ec.case || "",
      reason: ec.reason || ec.whyNotCovered || "",
      recommendation: ec.recommendation || ec.howToCheck || ""
    }))
  };
  
  return PlannerOutput.parse(normalized);
}

function normalizeEffortBucket(value: any): "S" | "M" | "L" {
  if (!value) return "M";
  const v = String(value).toUpperCase().trim();
  
  if (v === "S" || v === "SMALL" || v === "LOW") return "S";
  if (v === "M" || v === "MEDIUM" || v === "MODERATE") return "M";
  if (v === "L" || v === "LARGE" || v === "HIGH") return "L";
  
  return "M"; // Default to medium
}

function extractTargetVersion(versionRange: string): string {
  // Try to extract target version from version range string
  // Examples: "12.1.4 -> 13.5.6", "12.1.4 -> ~13.4.0 (Latest 13.x before 14)"
  const arrowMatch = versionRange.match(/[-~>]+\s*([\d.]+)/);
  if (arrowMatch) return arrowMatch[1];
  
  // Try to find any version number in the string
  const versionMatch = versionRange.match(/([\d]+\.[\d]+(?:\.[\d]+)?)/);
  if (versionMatch) return versionMatch[1];
  
  return "";
}

function firstNonEmpty(values: any[]): string {
  for (const value of values) {
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (text) return text;
  }
  return "";
}
