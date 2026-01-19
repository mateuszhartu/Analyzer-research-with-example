import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

export interface SbomComponent {
  name: string;
  version: string;
  purl?: string;
  path: string;
}

export interface SbomDocument {
  workspaceRoot: string;
  components: SbomComponent[];
}

export interface SbomMergeResult {
  documents: SbomDocument[];
  merged: {
    components: SbomComponent[];
  };
  outputPath: string;
}

/**
 * Very small internal SBOM representation. This is intentionally not a full
 * CycloneDX implementation – instead it captures just enough structure to feed
 * other scanners (like OSV full-tree) and reporting.
 */
export async function generateWorkspaceSbom(workspaceRoot: string): Promise<SbomDocument> {
  const pkgPath = join(workspaceRoot, "package.json");
  let pkg: any;
  try {
    const raw = readFileSync(pkgPath, "utf8");
    pkg = JSON.parse(raw);
  } catch {
    pkg = {};
  }

  const name: string = pkg.name || "<unknown>";
  const version: string = pkg.version || "0.0.0";

  const components: SbomComponent[] = [];

  const addDeps = (deps: Record<string, string> | undefined) => {
    for (const [depName, range] of Object.entries(deps || {})) {
      components.push({
        name: depName,
        version: range,
        path: workspaceRoot
      });
    }
  };

  addDeps(pkg.dependencies);
  addDeps(pkg.devDependencies);
  addDeps(pkg.optionalDependencies);
  addDeps(pkg.peerDependencies);

  // Also add the root package itself as a component
  components.unshift({ name, version, path: workspaceRoot });

  return {
    workspaceRoot,
    components
  };
}

export async function mergeSboms(
  workspaceRoots: string[],
  artifactDir: string
): Promise<SbomMergeResult> {
  const docs: SbomDocument[] = [];
  const mergedMap: Map<string, SbomComponent> = new Map();

  for (const root of workspaceRoots) {
    const doc = await generateWorkspaceSbom(root);
    docs.push(doc);
    for (const c of doc.components) {
      const key = `${c.name}@${c.version}@${c.path}`;
      if (!mergedMap.has(key)) {
        mergedMap.set(key, c);
      }
    }
  }

  const merged = {
    components: Array.from(mergedMap.values())
  };

  mkdirSync(artifactDir, { recursive: true });
  const outPath = join(artifactDir, "sbom.json");
  writeFileSync(outPath, JSON.stringify({ documents: docs, merged }, null, 2));

  return {
    documents: docs,
    merged,
    outputPath: outPath
  };
}
