import { existsSync } from "fs";
import { resolve } from "path";

export function resolveRepoRoot(start: string): string {
  let cur = resolve(start);
  for (let i=0; i<8; i++) {
    if (existsSync(`${cur}/package.json`)) return cur;
    cur = resolve(cur, "..");
  }
  return start;
}
