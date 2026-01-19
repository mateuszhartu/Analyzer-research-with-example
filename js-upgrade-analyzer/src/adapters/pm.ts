import { existsSync, readFileSync } from "fs";
import { execFile, exec } from "child_process";
import { promisify } from "util";
import { join } from "path";

const exFile = promisify(execFile);
const ex = promisify(exec);

export type PMName = "pnpm" | "yarn" | "npm" | "bun";

export type PM = {
  name: PMName;
  run: (args: string[], cwd: string) => Promise<string>;
};

function debugLog(...args: any[]) {
  if (process.env.JSUA_DEBUG) {
    console.log("[jsua:pm]", ...args);
  }
}

function mk(name: PMName): PM {
  return {
    name,
    run: async (args, cwd) => {
      // Windows: use shell so npm.cmd/pnpm.cmd/yarn.cmd work; capture stdout+stderr
      if (process.platform === "win32") {
        const cmd = [name, ...args].join(" ");
        const { stdout, stderr } = await ex(cmd, { cwd, windowsHide: true, maxBuffer: 10 * 1024 * 1024 });
        const out = `${stdout ?? ""}\n${stderr ?? ""}`;
        debugLog(`run ${cmd}\n---\n${out}\n---`);
        return out;
      }
      // POSIX: execFile; concat stdout+stderr just in case
      const { stdout, stderr } = await exFile(name, args, { cwd, maxBuffer: 10 * 1024 * 1024 });
      const out = `${stdout ?? ""}\n${stderr ?? ""}`;
      debugLog(`run ${name} ${args.join(" ")}\n---\n${out}\n---`);
      return out;
    }
  };
}

/** Try to extract the first valid JSON object from noisy text (brace counting). */
function extractFirstJsonObject(text: string): any | null {
  const start = text.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        const candidate = text.slice(start, i + 1);
        try {
          return JSON.parse(candidate);
        } catch {
          // continue scanning in case earlier braces were part of logs
        }
      }
    }
  }
  return null;
}

/** Fallback: read package.json dependencies/devDependencies as a map with version ranges. */
function fallbackDeps(cwd: string): Record<string, { version: string }> {
  try {
    const pkg = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"));
    const out: Record<string, { version: string }> = {};
    for (const k of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
      const section = pkg?.[k] || {};
      for (const [name, ver] of Object.entries<string>(section)) {
        if (!out[name]) out[name] = { version: ver }; // note: this may be a range like ^12.3.0
      }
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Detect the package manager from lockfiles, unless overridden.
 * Env override: JSUA_FORCE_PM = npm|pnpm|yarn|bun
 */
export async function detectPM(cwd: string): Promise<PM> {
  const forced = (process.env.JSUA_FORCE_PM ?? "").toLowerCase() as PMName | "";
  if (forced && ["npm", "pnpm", "yarn", "bun"].includes(forced)) return mk(forced);

  if (existsSync(join(cwd, "pnpm-lock.yaml"))) return mk("pnpm");
  if (existsSync(join(cwd, "yarn.lock"))) return mk("yarn");
  if (existsSync(join(cwd, "package-lock.json"))) return mk("npm");
  if (existsSync(join(cwd, "bun.lockb"))) return mk("bun");
  return mk("npm");
}

/**
 * Return top-level dependencies as a map: { [name]: { version } }.
 * Handles npm/pnpm/yarn/bun JSON formats; robust to extra log lines.
 */
export async function pmListTopLevel(pm: PM, cwd: string): Promise<Record<string, { version: string }>> {
  const depthFlag = pm.name === "yarn" ? "--depth=0" : "--depth";
  const depthArg = pm.name === "yarn" ? [] : ["0"];
  const args = ["list", depthFlag, ...depthArg, "--json"];

  let parsed: any | null = null;
  try {
    const out = await pm.run(args, cwd);
    // npm/pnpm/yarn may output multiple JSON objects or logs; grab the first full JSON object
    parsed = extractFirstJsonObject(out);
  } catch (e: any) {
    debugLog("pm.run failed:", e?.message || e);
  }

  if (!parsed) {
    debugLog("Falling back to package.json parsing");
    const fb = fallbackDeps(cwd);
    if (Object.keys(fb).length === 0) {
      throw new Error(`Failed to parse "${pm.name} list --depth 0 --json" output and package.json fallback is empty.`);
    }
    return fb;
  }

  // pnpm: array with root project object
  if (Array.isArray(parsed)) {
    const root = parsed[0] ?? {};
    return normalizeDepsObject(root?.dependencies ?? {});
  }

  // npm / bun: object with "dependencies"
  if (parsed && typeof parsed === "object" && parsed.dependencies) {
    return normalizeDepsObject(parsed.dependencies);
  }

  // yarn classic "tree" format (rare when --json is used, but handle it)
  if (parsed?.type === "tree" && Array.isArray(parsed?.data?.trees)) {
    const map: Record<string, { version: string }> = {};
    for (const t of parsed.data.trees) {
      const label: string = t?.name || "";
      const at = label.lastIndexOf("@");
      if (at > 0) {
        const name = label.slice(0, at);
        const version = label.slice(at + 1);
        if (name && version) map[name] = { version };
      }
    }
    return map;
  }

  // Unknown shape → final fallback
  const fb = fallbackDeps(cwd);
  return fb;
}

function normalizeDepsObject(obj: Record<string, any>): Record<string, { version: string }> {
  const out: Record<string, { version: string }> = {};
  for (const [name, info] of Object.entries(obj || {})) {
    const version =
      typeof info === "string" ? info :
      (info?.version ?? info?.specifier ?? "");
    if (version) out[name] = { version };
  }
  return out;
}
