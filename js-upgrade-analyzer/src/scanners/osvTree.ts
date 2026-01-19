import { readFileSync, writeFileSync } from "fs";
import { join } from "path";
import type { SbomComponent } from "./sbom.js";

export interface TreeVulnerabilityFinding {
  id: string;
  package: string;
  version: string;
  severity: string;
  fixedIn: string | null;
  source: "osv-api";
}

export interface TreeVulnerabilityReport {
  findings: TreeVulnerabilityFinding[];
}

interface OsvVuln {
  id: string;
  summary?: string;
  severity?: { type: string; score: string }[];
  affected?: {
    package: { name: string; ecosystem: string };
    ranges: { type: string; events: { introduced?: string; fixed?: string }[] }[];
  }[];
}

async function queryOsv(packageName: string, version: string): Promise<OsvVuln[]> {
  try {
    const res = await fetch("https://api.osv.dev/v1/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        package: { name: packageName, ecosystem: "npm" },
        version
      })
    });

    if (!res.ok) {
      return [];
    }

    const data: any = await res.json();
    return (data?.vulns ?? []) as OsvVuln[];
  } catch (err) {
    console.error("Error querying OSV:", err);
    return [];
  }
}

function normalizeSeverity(severity: { type: string; score: string }[] | undefined): string {
  if (!severity || severity.length === 0) return "unknown";
  return severity[0]?.score ?? "unknown";
}

function pickFixedIn(vuln: OsvVuln): string | null {
  for (const affected of vuln.affected || []) {
    for (const range of affected.ranges || []) {
      for (const ev of range.events || []) {
        if (ev.fixed) return ev.fixed;
      }
    }
  }
  return null;
}

export async function scanTreeVulnerabilitiesFromSbom(
  sbomPath: string,
  outDir: string
): Promise<TreeVulnerabilityReport> {
  const raw = readFileSync(sbomPath, "utf8");
  const parsed: { merged?: { components?: SbomComponent[] } } = JSON.parse(raw);
  const components: SbomComponent[] = parsed?.merged?.components ?? [];

  const findings: TreeVulnerabilityFinding[] = [];

  for (const c of components) {
    if (!c.name || !c.version) continue;

    const vulns = await queryOsv(c.name, c.version);
    for (const v of vulns) {
      findings.push({
        id: v.id,
        package: c.name,
        version: c.version,
        severity: normalizeSeverity(v.severity),
        fixedIn: pickFixedIn(v),
        source: "osv-api"
      });
    }
  }

  const report: TreeVulnerabilityReport = { findings };
  const outPath = join(outDir, "vulns.tree.json");
  writeFileSync(outPath, JSON.stringify(report, null, 2));

  return report;
}
