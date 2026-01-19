import { getPackageMeta } from "../adapters/registry.js";

export interface Vulnerability {
  id: string;
  summary: string;
  details: string;
  severity: {
    type: string;
    score: string;
  }[];
  affected: {
    package: {
      name: string;
      ecosystem: string;
    };
    ranges: {
      type: string;
      events: {
        introduced: string;
        fixed?: string;
      }[];
    }[];
  }[];
}

export async function checkVulnerabilities(
  packageName: string,
  currentVersion: string,
  targetVersion: string
): Promise<{
  affectedFindings: Array<{
    id: string;
    summary: string;
    severity: string;
    fixedIn: string | null;
  }>;
  fixedByUpgrade: boolean;
}> {
  try {
    // Query OSV database for vulnerabilities
    const response = await fetch('https://api.osv.dev/v1/query', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        package: {
          name: packageName,
          ecosystem: 'npm'
        },
        version: currentVersion
      })
    });

    if (!response.ok) {
      throw new Error(`OSV API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    const vulns: Vulnerability[] = data.vulns || [];

    const affectedFindings = [];
    let fixedByUpgrade = false;

    for (const vuln of vulns) {
      // Check if this vulnerability is fixed in the target version
      let isFixedInTarget = false;
      let fixedInVersion: string | null = null;

      for (const affected of vuln.affected || []) {
        if (affected.package.name !== packageName) continue;
        
        for (const range of affected.ranges || []) {
          for (const event of range.events) {
            if (event.fixed && compareVersions(event.fixed, targetVersion) <= 0) {
              isFixedInTarget = true;
              fixedInVersion = event.fixed;
              break;
            }
          }
          if (isFixedInTarget) break;
        }
        if (isFixedInTarget) break;
      }

      if (isFixedInTarget) {
        fixedByUpgrade = true;
      }

      affectedFindings.push({
        id: vuln.id,
        summary: vuln.summary || 'No summary available',
        severity: vuln.severity?.[0]?.score || 'unknown',
        fixedIn: fixedInVersion
      });
    }

    return {
      affectedFindings,
      fixedByUpgrade
    };
  } catch (error) {
    console.error('Error checking vulnerabilities:', error);
    return {
      affectedFindings: [],
      fixedByUpgrade: false
    };
  }
}

// Helper function to compare semantic versions
function compareVersions(a: string, b: string): number {
  const partsA = a.split('.').map(Number);
  const partsB = b.split('.').map(Number);
  
  for (let i = 0; i < Math.max(partsA.length, partsB.length); i++) {
    const partA = partsA[i] || 0;
    const partB = partsB[i] || 0;
    
    if (partA < partB) return -1;
    if (partA > partB) return 1;
  }
  
  return 0;
}
