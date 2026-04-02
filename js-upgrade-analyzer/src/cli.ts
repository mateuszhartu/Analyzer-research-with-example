#!/usr/bin/env node
import { join, resolve } from "path";
import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { detectPM, pmListTopLevel } from "./adapters/pm.js";
import { getPackageMeta, getLatestVersion } from "./adapters/registry.js";
import { resolveRepoRoot } from "./adapters/repo.js";
import { getUsageStats } from "./scanners/usage.js";
import { getReleaseNotes } from "./scanners/releases.js";
import { checkVulnerabilities } from "./scanners/vulnerabilities.js";
import { extractBreakingLLM } from "./llm/extract.js";
import { planLLM } from "./llm/planner.js";
import { loadPromptSpec, writePromptDebug } from "./prompts.js";
import { buildDependencyGraph } from "./scanners/deps.js";
import { mergeSboms } from "./scanners/sbom.js";
import { scanTreeVulnerabilitiesFromSbom } from "./scanners/osvTree.js";
import { scanDeprecatedApis } from "./scanners/deprecated.js";
import { buildStructuredReport } from "./report.js";
import type { TPlannerOutput, TBreakingChangesExtract } from "./schemas.js";

function makeStubPlan(target: string, reason: string): TPlannerOutput {
  return {
    overview: `(AI fallback) ${reason}`,
    effort: { bucket: "M", rationale: "fallback", affectedCodePct: 0.0 },
    orderedSteps: [{ toVersion: target, why: "fallback-step" }],
    tasks: [{ id: "T1", title: "Run tests", acceptanceCriteria: "All tests pass" }],
    checks: ["npm run build", "npm test"],
    edgeCases: []
  };
}

function compactNotes(notes: string, enabled: boolean): string {
  if (!enabled) return notes;
  const maxChars = 8000;
  const trimmed = (notes || "").trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, maxChars)}\n\n[...truncated by --compact mode]`;
}

function compactUsage(usage: any, enabled: boolean): any {
  if (!enabled) return usage;
  return {
    files: usage?.files ?? 0,
    imports: Array.isArray(usage?.imports) ? usage.imports.slice(0, 10) : [],
    symbols: Array.isArray(usage?.symbols) ? usage.symbols.slice(0, 10) : [],
    frameworkTouchpoints: Array.isArray(usage?.frameworkTouchpoints)
      ? usage.frameworkTouchpoints.slice(0, 10)
      : []
  };
}

function compactBreaking(breaking: TBreakingChangesExtract, enabled: boolean): TBreakingChangesExtract {
  if (!enabled) return breaking;
  return {
    breakingChanges: (breaking?.breakingChanges || []).slice(0, 10).map((b: any) => ({
      id: b?.id,
      summary: b?.summary,
      impactArea: b?.impactArea,
      severity: b?.severity,
      versions: b?.versions,
      migrationHints: Array.isArray(b?.migrationHints) ? b.migrationHints.slice(0, 2) : b?.migrationHints
    })),
    nonBreakingHighlights: (breaking?.nonBreakingHighlights || []).slice(0, 10)
  };
}

function compactVulns(vulns: any, enabled: boolean): any {
  if (!enabled) return vulns;
  return {
    affectedFindings: Array.isArray(vulns?.affectedFindings)
      ? vulns.affectedFindings.slice(0, 15)
      : [],
    fixedByUpgrade: !!vulns?.fixedByUpgrade
  };
}

function buildDeterministicPlan(
  target: string,
  current: string,
  pkgName: string,
  pmName: string,
  breaking: TBreakingChangesExtract,
  usage: any,
  vulns: any,
  reason: string
): TPlannerOutput {
  const importsCount = Array.isArray(usage?.imports) ? usage.imports.length : 0;
  const highCount = (breaking?.breakingChanges || []).filter((b: any) => String(b?.severity || "").toLowerCase() === "high").length;
  const breakingCount = (breaking?.breakingChanges || []).length;
  const vulnCount = Array.isArray(vulns?.affectedFindings) ? vulns.affectedFindings.length : 0;

  let bucket: "S" | "M" | "L" = "M";
  if (highCount >= 5 || breakingCount >= 12 || importsCount >= 20) bucket = "L";
  else if (highCount <= 1 && breakingCount <= 4 && importsCount <= 5) bucket = "S";

  const fromMajor = Number.parseInt((current || "").split(".")[0] || "0", 10);
  const toMajor = Number.parseInt((target || "").split(".")[0] || "0", 10);
  const orderedSteps: Array<{ toVersion: string; why: string }> = [];
  if (Number.isFinite(fromMajor) && Number.isFinite(toMajor) && fromMajor > 0 && toMajor > 0 && toMajor >= fromMajor) {
    for (let major = fromMajor + 1; major <= toMajor; major++) {
      orderedSteps.push({
        toVersion: `${major}.x`,
        why: `Stabilize major upgrade ${major - 1}→${major} before moving forward.`
      });
    }
  }
  if (orderedSteps.length === 0) {
    orderedSteps.push({ toVersion: target, why: "Apply target upgrade and validate incrementally." });
  }

  const selectedBreaking = (breaking?.breakingChanges || []).slice(0, 8);
  const tasks = selectedBreaking.map((bc: any, i: number) => ({
    id: `T${i + 1}`,
    title: `Address ${bc?.impactArea || "API"} change: ${String(bc?.summary || "Breaking change").slice(0, 80)}`,
    acceptanceCriteria: `Project builds and tests pass with no regressions related to: ${String(bc?.id || `BC-${i + 1}`)}.`,
    criticalAttention: String(bc?.severity || "").toLowerCase() === "high"
  }));

  if (tasks.length === 0) {
    tasks.push({
      id: "T1",
      title: `Upgrade ${pkgName} and validate key flows`,
      acceptanceCriteria: "Build, test, lint, and smoke tests pass after upgrade.",
      criticalAttention: false
    });
  }

  const run = (cmd: string) => `${pmName} ${cmd}`;
  const checks = [run("run build"), run("test"), run("run lint")];

  const edgeCases = [] as Array<{ scenario: string; reason: string; recommendation: string }>;
  if (highCount > 0) {
    edgeCases.push({
      scenario: "High-severity breaking changes may affect runtime behavior in production only.",
      reason: "Static analysis cannot fully validate dynamic/runtime paths.",
      recommendation: "Run end-to-end smoke tests in staging and validate critical user journeys."
    });
  }
  if (vulns?.fixedByUpgrade) {
    edgeCases.push({
      scenario: "Security posture changes after upgrade",
      reason: "Vulnerability fixes can alter defaults or behavior.",
      recommendation: "Review release notes for security-related config and rerun security scans post-upgrade."
    });
  }

  return {
    overview: `Deterministic migration plan generated because AI planner output was unavailable/truncated. ${reason}`,
    effort: {
      bucket,
      rationale: `Estimated from breakingChanges=${breakingCount}, highSeverity=${highCount}, imports=${importsCount}, vulnerabilities=${vulnCount}.`,
      affectedCodePct: Math.min(1, Math.max(0.05, importsCount / Math.max(1, usage?.files || 1)))
    },
    orderedSteps,
    tasks,
    checks,
    edgeCases
  };
}

function loadPrompt(name: string): string {
  return readFileSync(join(__dirname, "../prompts", name), "utf8");
}

(async () => {
  const repo = resolveRepoRoot(process.cwd());
  const pkgName = process.argv[process.argv.indexOf("--pkg") + 1];
  const to = process.argv[process.argv.indexOf("--to") + 1] || "latest";
  const provider = process.argv[process.argv.indexOf("--provider") + 1] || "openai";
  const compactMode = process.argv.includes("--compact");

  const pm = await detectPM(repo);
  const deps = await pmListTopLevel(pm, repo);
  const current = deps[pkgName]?.version || "";
  const target = to === "latest" ? await getLatestVersion(pkgName) : to;

  const meta = await getPackageMeta(pkgName);

  const artifactDir = resolve(repo, ".dep-upgrade");

  const [notesRaw, usage, vulns, graph, sbomMerge] = await Promise.all([
    getReleaseNotes(meta.repositoryUrl ?? "", current, target, pkgName),
    getUsageStats(repo, pkgName),
    checkVulnerabilities(pkgName, current, target),
    buildDependencyGraph(repo, { maxNodes: 5000 }),
    mergeSboms([repo], artifactDir)
  ]);

  const notesForLLM = compactNotes(notesRaw, compactMode);
  const usageForLLM = compactUsage(usage, compactMode);
  const vulnsForLLM = compactVulns(vulns, compactMode);

  mkdirSync(artifactDir, { recursive: true });
  writeFileSync(
    resolve(artifactDir, "graph.json"),
    JSON.stringify(graph, null, 2)
  );

  // Full-tree OSV scan based on merged SBOM
  const treeVulns = sbomMerge?.outputPath
    ? await scanTreeVulnerabilitiesFromSbom(sbomMerge.outputPath, artifactDir)
    : null;

  // Deprecated / breaking API call-site catalogue
  const deprecated = await scanDeprecatedApis(repo, pkgName);
  writeFileSync(
    resolve(artifactDir, "deprecated.json"),
    JSON.stringify(deprecated, null, 2)
  );

  const outDir = resolve(repo, "upgrade-out");
  const debugDir = join(outDir, "_debug");
  mkdirSync(outDir, { recursive: true });

  // Check for AI API keys based on the selected provider
  const useAI = (
    (provider === "openai" || provider === "openai-compatible") && !!process.env.OPENAI_API_KEY
  ) || (
    provider === "anthropic" && !!process.env.ANTHROPIC_API_KEY
  ) || (
    provider === "google" && true // Google provider has hardcoded key for now
  );
  let breaking: TBreakingChangesExtract, plan: TPlannerOutput;

  if (useAI) {
    mkdirSync(debugDir, { recursive: true });

    breaking = { breakingChanges: [], nonBreakingHighlights: [] };
    try {
      breaking = await extractBreakingLLM(provider, {
        package: pkgName,
        repoUrl: meta.repositoryUrl || "",
        fromVersion: current,
        toVersion: target,
            notes: notesForLLM
      }, debugDir);

    } catch (err: any) {
      const message = err?.message || String(err);
      writeFileSync(
        resolve(debugDir, "ai-error.extract.json"),
        JSON.stringify({
          provider,
          stage: "extract",
          package: pkgName,
          fromVersion: current,
          toVersion: target,
          timestamp: new Date().toISOString(),
          error: message
        }, null, 2)
      );
      console.warn(`⚠️ AI extract failed, continuing with empty breaking changes. See ${resolve(debugDir, "ai-error.extract.json")}`);
    }

    try {
      const breakingForPlanner = compactBreaking(breaking, compactMode);
      plan = await planLLM(provider, {
        project: repo.split("/").pop() || "repo",
        package: pkgName,
        fromVersion: current,
        toVersion: target,
        breaking: breakingForPlanner,
        vulns: vulnsForLLM,
        usage: usageForLLM,
        constraints: { allowMajorsInSequence: true, packageManager: pm.name, compactMode }
      }, debugDir);
    } catch (err: any) {
      const message = err?.message || String(err);
      writeFileSync(
        resolve(debugDir, "ai-error.planner.json"),
        JSON.stringify({
          provider,
          stage: "planner",
          package: pkgName,
          fromVersion: current,
          toVersion: target,
          timestamp: new Date().toISOString(),
          error: message
        }, null, 2)
      );

      plan = buildDeterministicPlan(
        target,
        current,
        pkgName,
        pm.name,
        breaking,
        usageForLLM,
        vulnsForLLM,
        `${provider} planner failed: ${message}. See _debug/ai-error.planner.json and *_debug/*.raw-response.json.`
      );
      writeFileSync(
        resolve(debugDir, "ai-error.json"),
        JSON.stringify({
          provider,
          stage: "planner",
          package: pkgName,
          fromVersion: current,
          toVersion: target,
          timestamp: new Date().toISOString(),
          error: message,
          fallback: "deterministic-plan"
        }, null, 2)
      );
      console.warn(`⚠️ AI planner failed, continuing with deterministic plan. See ${resolve(debugDir, "ai-error.planner.json")}`);
    }
  } else {
    // 1) load prompt specs
    const extractSpec = loadPromptSpec("extract-breaking");
    const usageSpec   = loadPromptSpec("usage-risk");
    const plannerSpec = loadPromptSpec("planner");

    // 2) dump the exact messages we would send
    writePromptDebug(debugDir, "extract-breaking", extractSpec, {
      package: pkgName,
      repoUrl: meta.repositoryUrl || "",
      fromVersion: current,
      toVersion: target,
      notes: notesRaw
    });

    writePromptDebug(debugDir, "usage-risk", usageSpec, {
      package: pkgName,
      stats: usage
    });

    // For planner we need the (fake) outputs of earlier steps to show the full input
    const fakeBreaking = { breakingChanges: [], nonBreakingHighlights: [] };
    const fakeVulns = { 
      affectedFindings: [
        {
          id: 'EXAMPLE-VULN-123',
          summary: 'Example vulnerability (not a real finding)',
          severity: 'HIGH',
          fixedIn: '1.2.3'
        }
      ], 
      fixedByUpgrade: true 
    };

    writePromptDebug(debugDir, "planner", plannerSpec, {
      project: repo.split("/").pop() || "repo",
      package: pkgName,
      fromVersion: current,
      toVersion: target,
      breaking: fakeBreaking,
      vulns: fakeVulns,
      usage,
      constraints: { allowMajorsInSequence: true }
    });

    // 3) produce stub outputs (so pipeline completes)
    breaking = fakeBreaking;
    plan = makeStubPlan(target, `AI disabled. See _debug/*.prompt.md for the exact prompts we would send.`);
  }

  mkdirSync(outDir, { recursive: true });
  writeFileSync(resolve(outDir, "plan.json"), JSON.stringify(plan, null, 2));

  const projectName = repo.split("/").pop() || "repo";
  const structured = buildStructuredReport({
    project: projectName,
    packageName: pkgName,
    plan,
    usageStats: usage,
    singlePackageVulns: vulns,
    treeVulns,
    graph,
    sbom: sbomMerge,
    deprecatedFindings: deprecated.findings ?? []
  });

  writeFileSync(resolve(outDir, "report.json"), JSON.stringify(structured.json, null, 2));
  writeFileSync(resolve(outDir, "report.md"), structured.markdown);
  writeFileSync(resolve(outDir, "report.html"), structured.html);

  console.log(`✅ Wrote ${outDir}/plan.json, report.json, report.md and report.html`);
})();
