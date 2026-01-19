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

function loadPrompt(name: string): string {
  return readFileSync(join(__dirname, "../prompts", name), "utf8");
}

(async () => {
  const repo = resolveRepoRoot(process.cwd());
  const pkgName = process.argv[process.argv.indexOf("--pkg") + 1];
  const to = process.argv[process.argv.indexOf("--to") + 1] || "latest";
  const provider = process.argv[process.argv.indexOf("--provider") + 1] || "openai";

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
    
    breaking = await extractBreakingLLM(provider, {
      package: pkgName,
      repoUrl: meta.repositoryUrl || "",
      fromVersion: current,
      toVersion: target,
      notes: notesRaw
    }, debugDir);

    plan = await planLLM(provider, {
      project: repo.split("/").pop() || "repo",
      package: pkgName,
      fromVersion: current,
      toVersion: target,
      breaking,
      vulns,
      usage,
      constraints: { allowMajorsInSequence: true, packageManager: pm.name }
    }, debugDir);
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
    plan = {
      overview: `(AI disabled) See _debug/*.prompt.md for the exact prompts we would send.`,
      effort: { bucket: "M", rationale: "stub", affectedCodePct: 0.0 },
      orderedSteps: [{ toVersion: target, why: "stub-step" }],
      tasks: [{ id: "T1", title: "Run tests", acceptanceCriteria: "All tests pass" }],
      checks: ["npm run build", "npm test"],
      edgeCases: []
    };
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
