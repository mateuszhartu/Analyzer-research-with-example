import type { TPlannerOutput } from "./schemas.js";

export interface ReportInputs {
  project: string;
  packageName: string;
  plan: TPlannerOutput;
  usageStats: any;
  singlePackageVulns: any;
  treeVulns: any | null;
  graph: any | null;
  sbom: any | null;
  deprecatedFindings: Array<{
    ruleId: string;
    severity: string;
    file: string;
    line: number;
    column: number;
    message: string;
  }>;
}

export interface StructuredReport {
  json: any;
  markdown: string;
  html: string;
}

export function buildStructuredReport(inputs: ReportInputs): StructuredReport {
  const {
    project,
    packageName,
    plan,
    usageStats,
    singlePackageVulns,
    treeVulns,
    graph,
    sbom,
    deprecatedFindings
  } = inputs;

  const json = {
    project,
    package: packageName,
    overview: plan.overview,
    effort: plan.effort,
    orderedSteps: plan.orderedSteps,
    tasks: plan.tasks,
    checks: plan.checks,
    usage: usageStats,
    vulnerabilities: {
      singlePackage: singlePackageVulns,
      tree: treeVulns
    },
    dependencyGraph: graph,
    sbom,
    deprecatedFindings
  };

  const mdLines: string[] = [];
  mdLines.push(`# Upgrade Report for ${project}`);
  mdLines.push("");
  mdLines.push(`**Package:** ${packageName}`);
  mdLines.push("");
  mdLines.push(`## Overview`);
  mdLines.push("");
  mdLines.push(plan.overview);
  mdLines.push("");
  mdLines.push(`## Effort`);
  mdLines.push("");
  mdLines.push(`Bucket: ${plan.effort.bucket}`);
  mdLines.push("");
  mdLines.push(plan.effort.rationale);
  mdLines.push("");
  mdLines.push(`## Suggested Steps`);
  mdLines.push("");
  for (const s of plan.orderedSteps) {
    // Show description with version if available, otherwise just description
    if (s.toVersion && s.toVersion.trim()) {
      mdLines.push(`- Upgrade to ${s.toVersion}: ${s.why}`);
    } else {
      mdLines.push(`- ${s.why}`);
    }
  }
  mdLines.push("");
  mdLines.push(`## Tasks`);
  mdLines.push("");
  for (const t of plan.tasks) {
    const critical = t.criticalAttention ? " ⚠️ CRITICAL" : "";
    mdLines.push(`- [ ] (${t.id})${critical} ${t.title} — ${t.acceptanceCriteria}`);
  }
  mdLines.push("");
  
  if (plan.edgeCases && plan.edgeCases.length > 0) {
    mdLines.push(`## Edge Cases & Manual Verification Required`);
    mdLines.push("");
    for (const ec of plan.edgeCases) {
      mdLines.push(`### ${ec.scenario}`);
      mdLines.push("");
      mdLines.push(`**Why it's not covered:** ${ec.reason}`);
      mdLines.push("");
      mdLines.push(`**Recommendation:** ${ec.recommendation}`);
      mdLines.push("");
    }
  }
  
  mdLines.push(`## Validation Checks`);
  mdLines.push("");
  for (const check of plan.checks) {
    mdLines.push(`- \`${check}\``);
  }
  mdLines.push("");
  mdLines.push(`## Vulnerabilities (single package)`);
  mdLines.push("");
  mdLines.push("```json");
  mdLines.push(JSON.stringify(singlePackageVulns, null, 2));
  mdLines.push("```");
  mdLines.push("");
  mdLines.push(`## Vulnerabilities (full tree)`);
  mdLines.push("");
  if (treeVulns) {
    mdLines.push("```json");
    mdLines.push(JSON.stringify(treeVulns, null, 2));
    mdLines.push("```");
  } else {
    mdLines.push("(not available)");
  }
  mdLines.push("");
  mdLines.push(`## Deprecated / Breaking API Call Sites`);
  mdLines.push("");
  if (deprecatedFindings.length === 0) {
    mdLines.push("None detected by current rule set.");
  } else {
    for (const f of deprecatedFindings) {
      mdLines.push(`- ${f.severity.toUpperCase()} ${f.ruleId} at ${f.file}:${f.line}:${f.column} — ${f.message}`);
    }
  }

  const markdown = mdLines.join("\n");

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Upgrade Report for ${project}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { 
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; 
        margin: 0;
        padding: 2rem; 
        line-height: 1.6; 
        background: #f9fafb;
        color: #1f2937;
      }
      .container {
        max-width: 1200px;
        margin: 0 auto;
        background: white;
        padding: 2rem;
        border-radius: 0.5rem;
        box-shadow: 0 1px 3px rgba(0,0,0,0.1);
      }
      h1, h2, h3 { color: #111827; margin-top: 1.5rem; }
      h1 { font-size: 2rem; margin-top: 0; border-bottom: 2px solid #e5e7eb; padding-bottom: 0.5rem; }
      h2 { font-size: 1.5rem; margin-top: 2rem; color: #374151; }
      h3 { font-size: 1.25rem; color: #4b5563; }
      code, pre { 
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace; 
      }
      pre { 
        background: #f3f4f6; 
        padding: 1rem; 
        border-radius: 0.375rem; 
        overflow: auto;
        border-left: 3px solid #6366f1;
      }
      .badge { 
        display: inline-block; 
        padding: 0.25rem 0.75rem; 
        border-radius: 9999px; 
        font-size: 0.875rem; 
        font-weight: 600;
        margin-left: 0.5rem; 
      }
      .badge-effort-S { background: #d1fae5; color: #065f46; }
      .badge-effort-M { background: #fef3c7; color: #92400e; }
      .badge-effort-L { background: #fee2e2; color: #991b1b; }
      .task-list {
        list-style: none;
        padding: 0;
      }
      .task-item {
        padding: 1rem;
        margin: 0.75rem 0;
        background: #f9fafb;
        border-left: 4px solid #3b82f6;
        border-radius: 0.375rem;
      }
      .task-item.critical {
        border-left-color: #ef4444;
        background: #fef2f2;
      }
      .task-id {
        font-weight: 700;
        color: #3b82f6;
        font-size: 0.875rem;
      }
      .task-item.critical .task-id {
        color: #ef4444;
      }
      .task-title {
        font-weight: 600;
        font-size: 1.1rem;
        margin: 0.25rem 0;
      }
      .task-acceptance {
        color: #6b7280;
        font-size: 0.95rem;
        margin-top: 0.5rem;
      }
      .critical-badge {
        background: #ef4444;
        color: white;
        padding: 0.125rem 0.5rem;
        border-radius: 0.25rem;
        font-size: 0.75rem;
        font-weight: 700;
        margin-left: 0.5rem;
      }
      .edge-case {
        padding: 1rem;
        margin: 1rem 0;
        background: #fffbeb;
        border-left: 4px solid #f59e0b;
        border-radius: 0.375rem;
      }
      .edge-case-title {
        font-weight: 600;
        color: #92400e;
        margin-bottom: 0.5rem;
      }
      .edge-case-label {
        font-weight: 600;
        color: #78350f;
        font-size: 0.875rem;
      }
      .step-list {
        list-style: none;
        padding: 0;
        counter-reset: step-counter;
      }
      .step-item {
        counter-increment: step-counter;
        padding: 0.75rem 1rem;
        margin: 0.5rem 0;
        background: #eff6ff;
        border-left: 3px solid #3b82f6;
        border-radius: 0.375rem;
        position: relative;
        padding-left: 3rem;
      }
      .step-item::before {
        content: counter(step-counter);
        position: absolute;
        left: 1rem;
        top: 50%;
        transform: translateY(-50%);
        background: #3b82f6;
        color: white;
        width: 1.5rem;
        height: 1.5rem;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-weight: 700;
        font-size: 0.875rem;
      }
      .check-list {
        list-style: none;
        padding: 0;
      }
      .check-item {
        padding: 0.5rem 1rem;
        margin: 0.5rem 0;
        background: #f0fdf4;
        border-left: 3px solid #10b981;
        border-radius: 0.375rem;
        font-family: monospace;
      }
    </style>
  </head>
  <body>
    <div class="container">
      <h1>🚀 Upgrade Report for ${escapeHtml(project)}</h1>
      <p><strong>Package:</strong> <code>${escapeHtml(packageName)}</code></p>
      
      <h2>📋 Overview</h2>
      <p>${escapeHtml(plan.overview)}</p>
      
      <h2>⏱️ Effort Estimation <span class="badge badge-effort-${plan.effort.bucket}">${plan.effort.bucket}</span></h2>
      <p>${escapeHtml(plan.effort.rationale)}</p>
      ${plan.effort.affectedCodePct !== undefined ? `<p><strong>Estimated affected code:</strong> ~${Math.round(plan.effort.affectedCodePct * 100)}%</p>` : ''}
      
      <h2>🎯 Migration Steps</h2>
      <p>Follow these steps in order to safely upgrade your application:</p>
      <ul class="step-list">
        ${plan.orderedSteps.map(s => {
          // Show description with version if available, otherwise just description
          if (s.toVersion && s.toVersion.trim()) {
            return `<li class="step-item">Upgrade to <code>${escapeHtml(s.toVersion)}</code><br/><small>${escapeHtml(s.why)}</small></li>`;
          }
          return `<li class="step-item">${escapeHtml(s.why)}</li>`;
        }).join("\n        ")}
      </ul>
      
      <h2>✅ Migration Tasks</h2>
      <p>Complete these tasks step-by-step. Pay special attention to tasks marked as critical:</p>
      <ul class="task-list">
        ${plan.tasks.map(t => `<li class="task-item${t.criticalAttention ? ' critical' : ''}">
          <div class="task-id">${escapeHtml(t.id)}${t.criticalAttention ? '<span class="critical-badge">⚠️ CRITICAL</span>' : ''}</div>
          <div class="task-title">${escapeHtml(t.title)}</div>
          <div class="task-acceptance"><strong>Acceptance:</strong> ${escapeHtml(t.acceptanceCriteria)}</div>
        </li>`).join("\n        ")}
      </ul>
      
      ${plan.edgeCases && plan.edgeCases.length > 0 ? `
      <h2>⚠️ Edge Cases & Manual Verification</h2>
      <p>These scenarios may require manual checking or might not be covered by the automated tasks:</p>
      ${plan.edgeCases.map(ec => `<div class="edge-case">
        <div class="edge-case-title">${escapeHtml(ec.scenario)}</div>
        <p><span class="edge-case-label">Why not covered:</span> ${escapeHtml(ec.reason)}</p>
        <p><span class="edge-case-label">Recommendation:</span> ${escapeHtml(ec.recommendation)}</p>
      </div>`).join("\n      ")}
      ` : ''}
      
      <h2>🔍 Validation Checks</h2>
      <p>Run these commands after completing the migration to verify everything works:</p>
      <ul class="check-list">
        ${plan.checks.map(c => `<li class="check-item">${escapeHtml(c)}</li>`).join("\n        ")}
      </ul>
      
      <h2>🐛 Vulnerabilities (single package)</h2>
      <pre><code>${escapeHtml(JSON.stringify(singlePackageVulns, null, 2))}</code></pre>
      
      <h2>🌳 Vulnerabilities (full dependency tree)</h2>
      <pre><code>${escapeHtml(treeVulns ? JSON.stringify(treeVulns, null, 2) : "not available")}</code></pre>
      
      <h2>🔧 Deprecated / Breaking API Call Sites</h2>
      ${deprecatedFindings.length === 0
        ? "<p>None detected by current rule set.</p>"
        : `<ul>${deprecatedFindings.map(f => `<li><strong>${escapeHtml(f.severity.toUpperCase())}</strong> ${escapeHtml(f.ruleId)} at ${escapeHtml(f.file)}:${f.line}:${f.column} — ${escapeHtml(f.message)}</li>`).join("\n        ")}</ul>`}
    </div>
  </body>
</html>`;

  return { json, markdown, html };
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

