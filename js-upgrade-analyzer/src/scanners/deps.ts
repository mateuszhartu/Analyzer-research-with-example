import { readFileSync } from "fs";
import { join } from "path";

export interface DepNode {
  id: string; // name@version
  name: string;
  version: string;
  path: string;
}

export interface DepEdge {
  from: string; // node id
  to: string;   // node id
  type: "dependency";
}

export interface DepGraph {
  nodes: DepNode[];
  edges: DepEdge[];
  cycles: string[][]; // arrays of node ids participating in cycles
  orphans: string[];  // node ids with no incoming edges
  truncated: boolean; // true when maxNodes limit was hit
}

export interface BuildDepGraphOptions {
  maxNodes?: number;
}

interface InternalNode {
  id: string;
  name: string;
  version: string;
  path: string;
}

interface PackageJsonLike {
  name?: string;
  version?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

/**
 * Build a transitive dependency graph by walking node_modules from the current
 * project root. This is intentionally conservative and lockfile-agnostic so it
 * can run in any JS project with an installed dependency tree.
 */
export async function buildDependencyGraph(
  repoRoot: string,
  opts: BuildDepGraphOptions = {}
): Promise<DepGraph> {
  const maxNodes = opts.maxNodes ?? 2000;

  const nodes = new Map<string, InternalNode>();
  const edges: DepEdge[] = [];
  let truncated = false;

  const rootPkgPath = join(repoRoot, "package.json");
  let rootPkg: PackageJsonLike | null = null;
  try {
    const raw = readFileSync(rootPkgPath, "utf8");
    rootPkg = JSON.parse(raw) as PackageJsonLike;
  } catch {
    rootPkg = null;
  }

  if (!rootPkg) {
    return { nodes: [], edges: [], cycles: [], orphans: [], truncated: false };
  }

  const rootName = rootPkg.name || "<root>";
  const rootVersion = rootPkg.version || "0.0.0";
  const rootId = `${rootName}@${rootVersion}`;
  const rootPath = repoRoot;

  enqueueNode(nodes, rootId, {
    id: rootId,
    name: rootName,
    version: rootVersion,
    path: rootPath
  });

  const queue: string[] = [rootId];

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    const current = nodes.get(currentId);
    if (!current) continue;

    if (nodes.size > maxNodes) {
      truncated = true;
      break;
    }

    const pkgJson = readPackageJsonSafe(current.path, current.name);
    if (!pkgJson) continue;

    const depNames = collectAllDepNames(pkgJson);
    for (const depName of depNames) {
      const depPath = joinNodeModules(repoRoot, depName);
      const depPkg = readPackageJsonSafe(depPath, depName);
      if (!depPkg || !depPkg.version) continue;

      const depId = `${depName}@${depPkg.version}`;
      if (!nodes.has(depId)) {
        if (nodes.size >= maxNodes) {
          truncated = true;
          break;
        }
        enqueueNode(nodes, depId, {
          id: depId,
          name: depName,
          version: depPkg.version,
          path: depPath
        });
        queue.push(depId);
      }

      edges.push({ from: currentId, to: depId, type: "dependency" });
    }
  }

  const graph: DepGraph = {
    nodes: Array.from(nodes.values()),
    edges,
    cycles: detectCycles(nodes, edges),
    orphans: findOrphans(nodes, edges),
    truncated
  };

  return graph;
}

function enqueueNode(map: Map<string, InternalNode>, id: string, node: InternalNode) {
  if (!map.has(id)) {
    map.set(id, node);
  }
}

function readPackageJsonSafe(basePath: string, name: string): PackageJsonLike | null {
  try {
    const pkgPath = basePath.endsWith("package.json")
      ? basePath
      : join(basePath, "package.json");
    const raw = readFileSync(pkgPath, "utf8");
    return JSON.parse(raw) as PackageJsonLike;
  } catch {
    return null;
  }
}

function collectAllDepNames(pkg: PackageJsonLike): string[] {
  const all: Record<string, true> = {};

  const merge = (deps?: Record<string, string>) => {
    for (const name of Object.keys(deps || {})) {
      all[name] = true;
    }
  };

  merge(pkg.dependencies);
  merge(pkg.devDependencies);
  merge(pkg.optionalDependencies);
  merge(pkg.peerDependencies);

  return Object.keys(all);
}

function joinNodeModules(repoRoot: string, pkgName: string): string {
  // Handle scoped packages like @scope/name
  return join(repoRoot, "node_modules", ...pkgName.split("/"));
}

function detectCycles(nodes: Map<string, InternalNode>, edges: DepEdge[]): string[][] {
  const adj = new Map<string, string[]>();
  for (const id of nodes.keys()) adj.set(id, []);
  for (const e of edges) {
    if (!adj.has(e.from)) adj.set(e.from, []);
    adj.get(e.from)!.push(e.to);
  }

  const visited = new Set<string>();
  const stack = new Set<string>();
  const cycles: string[][] = [];

  const path: string[] = [];

  const dfs = (nodeId: string) => {
    if (stack.has(nodeId)) {
      const idx = path.indexOf(nodeId);
      if (idx !== -1) {
        cycles.push(path.slice(idx));
      }
      return;
    }
    if (visited.has(nodeId)) return;

    visited.add(nodeId);
    stack.add(nodeId);
    path.push(nodeId);

    const neighbors = adj.get(nodeId) || [];
    for (const n of neighbors) {
      dfs(n);
    }

    stack.delete(nodeId);
    path.pop();
  };

  for (const id of nodes.keys()) {
    if (!visited.has(id)) dfs(id);
  }

  return cycles;
}

function findOrphans(nodes: Map<string, InternalNode>, edges: DepEdge[]): string[] {
  const hasIncoming = new Map<string, boolean>();
  for (const id of nodes.keys()) hasIncoming.set(id, false);
  for (const e of edges) {
    hasIncoming.set(e.to, true);
  }
  const out: string[] = [];
  for (const [id, incoming] of hasIncoming.entries()) {
    if (!incoming) out.push(id);
  }
  return out;
}

