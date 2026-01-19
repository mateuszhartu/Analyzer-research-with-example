import { z } from "zod";

export const ReleaseNotesExtractRequest = z.object({
  package: z.string(),
  repoUrl: z.string().optional(),
  fromVersion: z.string(),
  toVersion: z.string(),
  notes: z.string()
});
export const BreakingChange = z.object({
  id: z.string(),
  summary: z.string(),
  impactArea: z.string(),
  severity: z.enum(["low","medium","high"]).default("medium"),
  versions: z.object({ introducedIn: z.string() }).optional(),
  migrationHints: z.union([z.array(z.string()), z.string()]).optional()
});
export const BreakingChangesExtract = z.object({
  breakingChanges: z.array(BreakingChange),
  nonBreakingHighlights: z.union([z.array(z.string()), z.array(z.any())]).optional().default([])
});

export const UsageRiskSummary = z.object({
  riskScore: z.number().min(0).max(1),
  affectedFilesEstimate: z.number().min(0).max(1).optional(),
  hotspots: z.array(z.object({
    pattern: z.string(),
    whyRisky: z.string(),
    exampleFile: z.string().optional()
  }))
});

export const PlannerRequest = z.object({
  project: z.string(),
  package: z.string(),
  fromVersion: z.string(),
  toVersion: z.string(),
  breaking: BreakingChangesExtract,
  vulns: z.object({ affectedFindings: z.array(z.any()), fixedByUpgrade: z.boolean() }),
  usage: z.any(), // Accept any usage stats format
  constraints: z.object({
    allowMajorsInSequence: z.boolean().optional(),
    packageManager: z.enum(["npm","pnpm","yarn","bun"]).optional()
  }).optional()
});
export const PlannerOutput = z.object({
  overview: z.string(),
  effort: z.object({ bucket: z.enum(["S","M","L"]), rationale: z.string(), affectedCodePct: z.number().optional() }),
  orderedSteps: z.array(z.object({ toVersion: z.string(), why: z.string() })),
  tasks: z.array(z.object({ id: z.string(), title: z.string(), acceptanceCriteria: z.string(), criticalAttention: z.boolean().optional() })),
  checks: z.array(z.string()),
  edgeCases: z.array(z.object({ scenario: z.string(), reason: z.string(), recommendation: z.string() })).optional()
});

export type TBreakingChangesExtract = z.infer<typeof BreakingChangesExtract>;
export type TUsageRiskSummary = z.infer<typeof UsageRiskSummary>;
export type TPlannerOutput = z.infer<typeof PlannerOutput>;
