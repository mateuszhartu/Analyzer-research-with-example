import { readFileSync, mkdirSync, writeFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join, resolve } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export type PromptSpec = {
  schema: string;
  system: string;
  examples?: Array<{ input: any; output: any }>;
  notes?: string;
};

/**
 * Load a prompt spec JSON file by name (e.g. "extract-breaking").
 * Looks under ../prompts relative to dist/.
 */
export function loadPromptSpec(
  name: "extract-breaking" | "usage-risk" | "planner"
): PromptSpec {
  // When built, dist/prompts should contain the JSON files.
  const file = resolve(__dirname, "../prompts", `${name}.json`);
  const raw = readFileSync(file, "utf8");
  return JSON.parse(raw);
}

/**
 * For non-AI mode: write out the exact LLM messages we would send.
 * Generates both JSON and Markdown debug artifacts.
 */
export function writePromptDebug(
  outDir: string,
  callName: string,
  spec: PromptSpec,
  liveInput: any
) {
  mkdirSync(outDir, { recursive: true });

  const messages = [
    { role: "system", content: spec.system },
    ...(spec.examples?.flatMap((ex) => [
      { role: "user", content: JSON.stringify(ex.input, null, 2) },
      { role: "assistant", content: JSON.stringify(ex.output, null, 2) },
    ]) ?? []),
    { role: "user", content: JSON.stringify(liveInput, null, 2) },
  ];

  writeFileSync(
    join(outDir, `${callName}.messages.json`),
    JSON.stringify(messages, null, 2),
    "utf8"
  );

  const md = [
    `# ${callName} prompt`,
    ``,
    `**Schema:** ${spec.schema}`,
    spec.notes ? `**Notes:** ${spec.notes}` : "",
    "",
    "## System",
    "```text",
    spec.system,
    "```",
    "",
    ...(spec.examples?.map((ex, i) => [
      `### Example ${i + 1} — input`,
      "```json",
      JSON.stringify(ex.input, null, 2),
      "```",
      "",
      `### Example ${i + 1} — output`,
      "```json",
      JSON.stringify(ex.output, null, 2),
      "```",
      ""
    ]).flat() ?? []),
    "## Live Input",
    "```json",
    JSON.stringify(liveInput, null, 2),
    "```"
  ].join("\n");

  writeFileSync(join(outDir, `${callName}.prompt.md`), md, "utf8");
}
