# Universal JavaScript Dependency-Upgrade Assistant

## Recent Improvements

This tool has been recently enhanced with several key features:

✅ **Multi-provider AI support** - Works with OpenAI, Google Gemini, Anthropic, and OpenAI-compatible APIs

✅ **Enhanced migration planning** - AI generates comprehensive step-by-step migration tasks with:
  - Clear acceptance criteria for each task
  - Critical attention flags for high-risk changes
  - Edge cases that require manual verification
  - Package-specific recommendations

✅ **Professional HTML reports** - Beautiful, easy-to-read reports with:
  - Color-coded effort estimation badges
  - Numbered migration steps
  - Visual distinction for critical tasks
  - Edge cases and manual verification sections

✅ **Complete prompt transparency** - Full debugging support with:
  - Final prompts sent to AI saved in `_debug/*.final-prompt.json`
  - Raw AI responses before normalization
  - Human-readable markdown versions of all prompts

✅ **Flexible AI response handling** - Automatically normalizes different AI response formats, no strict JSON requirement

---

## What this tool does

This project is a CLI assistant that helps you understand the **risk, effort, and benefits of upgrading a single JavaScript/TypeScript dependency** in a real-world codebase.

Given a target package and version, it will:

- **Detect your package manager** (npm / pnpm / yarn) and read the current version in your project.
- **Fetch release notes** for the package between your current and target versions.
- **Scan your codebase** to see *how* you use that package (imports / requires and basic symbol usage).
- **Build a transitive dependency graph** of your project and write it to a JSON artifact.
- **Generate and merge SBOMs** (CycloneDX-style) and use them to scan the **full dependency tree for vulnerabilities** via OSV.
- **Scan for deprecated / breaking API usage** based on simple, pluggable rules.
- **Call an LLM (or a stubbed offline pipeline)** to:
  - Extract likely **breaking changes** from release notes.
  - Produce an **upgrade plan** with effort bucket, suggested steps, and checks.
- **Assemble everything into a structured report** (JSON + Markdown + HTML) describing:
  - Overall upgrade difficulty and rationale.
  - Suggested upgrade sequence and tasks.
  - Vulnerabilities fixed by upgrading.
  - Where in your code the risky usage lives.

The current implementation focuses on **per-package analysis** for a JS/TS repo and is intended as a foundation for a richer, plugin-based upgrade assistant.

---

## Installation

This repo is currently wired as a Node CLI tool.

1. **Install dependencies**:

```bash
npm install
```

2. **Build the TypeScript sources** (if you plan to run from `dist/`):

```bash
npm run build
```

You can run the CLI via `node` using the compiled entry point, or configure a `bin` entry in `package.json` and install it globally. A typical pattern is:

```bash
npm install -g .
```

which will expose the CLI name defined in `package.json` on your `$PATH`.

> Note: this README describes the behavior of the implemented engine. The exact published package name / CLI command may differ depending on how you publish it.

---

## Basic usage

From **inside the project you want to analyze** (the repo that depends on the package you want to upgrade), run:

```bash
node dist/cli.js --pkg <package-name> [--to <target-version>] [--provider <provider>]
```

- **`--pkg <package-name>` (required)**  
  Name of the dependency you want to analyze (e.g. `next`, `react`, `axios`).

- **`--to <target-version>` (optional)**  
  Target version you’re considering. Defaults to `latest` (resolved via the registry).

- **`--provider <provider>` (optional)**  
  LLM provider identifier used by the LLM layer. Options:
  - `openai` (default) - Requires `OPENAI_API_KEY` environment variable
  - `anthropic` - Requires `ANTHROPIC_API_KEY` environment variable
  - `google` - Uses Google Gemini (currently with hardcoded API key)
  - `openai-compatible` - For OpenAI-compatible APIs (requires `OPENAI_API_KEY` and optionally `OPENAI_BASE_URL`)

The CLI automatically:

- Locates the **repository root** starting from your current working directory.
- Detects the **package manager** and its lockfile.
- Determines the **current version** of the package from your manifest.

### Required environment variables

The tool checks for appropriate API keys based on the selected provider:

- **For `--provider openai` or `--provider openai-compatible`:**  
  `OPENAI_API_KEY` - OpenAI API key. Optionally set `OPENAI_BASE_URL` and `OPENAI_MODEL`.

- **For `--provider anthropic`:**  
  `ANTHROPIC_API_KEY` - Anthropic API key. Optionally set `ANTHROPIC_MODEL`.

- **For `--provider google`:**  
  Currently uses a hardcoded API key (for development/testing).

If **no valid API key** is present for the chosen provider, the CLI:
- Falls back to **prompt-spec debugging mode** (see below).
- Produces **stubbed, non-AI** results so the rest of the pipeline still completes.
- Saves the exact prompts it would have sent to `upgrade-out/_debug/` for manual review.

---

## What gets produced

All artifacts are written under two directories at the project root:

- **`.dep-upgrade/`** – intermediate machine-readable artifacts.
- **`upgrade-out/`** – final human-readable outputs and AI prompt/debug artifacts.

### `.dep-upgrade/` contents

- **`graph.json`** – transitive dependency graph of your project:
  - Nodes (`name@version`, path).
  - Edges (`dependency` relationships).
  - Cycle and orphan information.
  - `truncated` flag when a configurable node limit is exceeded.

- **`deprecated.json`** – findings from the deprecated-API scanner:
  - For each match: rule ID, severity, file, line/column, and a human-readable message.

- **`vulns.tree.json`** – full-tree vulnerability report (when SBOM+OSV scan succeeds):
  - Each finding includes package name, version, OSV ID, severity, and `fixedIn` version.

Additional SBOM-related artifacts are created by the SBOM merger as needed.

### `upgrade-out/` contents

- **`plan.json`** – the LLM (or stub) output describing:
  - Overview of the upgrade.
  - Effort bucket and rationale.
  - Ordered upgrade steps.
  - Concrete tasks and checks to run.

- **`report.json`** – structured JSON combining:
  - Upgrade plan.
  - Usage statistics for the target package.
  - Single-package vulnerability findings.
  - Full-tree vulnerability findings (if available).
  - Dependency graph and SBOM metadata.
  - Deprecated / breaking API call-site findings.

- **`report.md`** – Markdown report suitable for pasting into issues/PRs.

- **`report.html`** – HTML report for easy viewing in a browser or CI artifacts.

- **`_debug/` directory** – contains **AI prompt debug files and raw responses**:
  - `extract-breaking.final-prompt.json` – the complete prompt sent to the AI for breaking-change extraction, including system prompt, input data, provider info, and timestamp.
  - `extract-breaking.raw-response.json` – the raw AI response before normalization.
  - `extract-breaking.prompt.md` – human-readable markdown version of the prompt.
  - `extract-breaking.messages.json` – the exact messages that would be sent to the AI API.
  - `planner.final-prompt.json` – the complete prompt sent to the AI for migration planning.
  - `planner.raw-response.json` – the raw AI response before normalization.
  - `planner.prompt.md` – human-readable markdown version of the planning prompt.
  - `planner.messages.json` – the exact messages for the planning phase.
  - `usage-risk.prompt.md` – prompt about usage statistics and risk (currently debug-only).
  - `usage-risk.messages.json` – messages for the usage risk analysis.

These files are useful when you want to:
- Review what prompts are being sent to the AI
- Debug AI responses and understand how they're being normalized
- Tune the AI prompts for better results
- Run the prompts manually in another tool or LLM interface

---

## Analyses performed

### 1. Package manager & registry adapters

The CLI uses adapter modules to:

- Detect whether you’re using **npm, pnpm, or yarn**.
- List top-level dependencies and their versions.
- Resolve the **latest version** (or a specific target version) from the npm registry.
- Fetch basic **package metadata**, including the repository URL, for release-note lookup.

### 2. Release-note & changelog harvesting

Using the repository URL (when it points at GitHub), the tool:

- Tries a small set of common changelog paths on `main`/`master` (e.g. `CHANGELOG.md`, `RELEASE_NOTES.md`).
- Downloads and trims the content to keep it at a manageable size.
- Falls back to a generic text template if no notes can be found.

The resulting text is fed into the LLM (when enabled) to extract **breaking changes and highlights** between your current and target versions.

### 3. Usage analysis for the target package

The `usage` scanner uses **ts-morph** on your TypeScript project to:

- Load your project via `tsconfig.json`.
- Inspect import declarations and CommonJS `require()` calls for the given package.
- Produce stats including:
  - Which files import the package.
  - Which named specifiers are used.
  - A simple symbol reference count.

This gives a rough picture of **how widely the package is used** in your codebase.

### 4. Vulnerability checks for the single package

The `vulnerabilities` scanner:

- Calls the **OSV.dev API** for the specific `package@currentVersion`.
- Normalizes vulnerabilities into a small, CLI-friendly shape:
  - OSV ID, summary, severity score, and the `fixedIn` version (when known).
- Indicates whether upgrading to the chosen target version would **fix any of those issues**.

### 5. Dependency-graph and full-tree OSV scan

The dependency-graph builder:

- Reads your root `package.json` and walks `node_modules`.
- Builds a **transitive dependency graph** up to a configurable node limit.
- Records cycles, orphaned nodes, and whether the graph had to be truncated.

The SBOM module then:

- Generates or merges **CycloneDX SBOMs** for your project.
- The merged SBOM is used by the OSV-tree scanner to:
  - Query OSV for *every component* in the SBOM.
  - Emit `vulns.tree.json` with findings across the entire dependency tree.

### 6. Deprecated / breaking API calls

The deprecated-API scanner uses **ts-morph** to:

- Load your TS project via `tsconfig.json`.
- Apply a simple rule set per target package (e.g. “flag default import usage”).
- Record findings with severity and optional replacement hints.

The rule system is intentionally minimal but can be extended per framework/library.

### 7. LLM-based breaking-change extraction & planning

When an appropriate API key is set for the chosen provider, the LLM layer:

- **`extractBreakingLLM`**: analyzes release notes and extracts a structured list of breaking changes with:
  - Unique IDs for each breaking change
  - Clear summaries of what changed
  - Impact areas (API, Config, Build, Runtime)
  - Severity levels (low/medium/high)
  - Migration hints when available
  - Notable non-breaking updates and improvements

- **`planLLM`**: creates a comprehensive migration plan by combining:
  - Project and package names
  - From/to versions
  - Breaking-change summary
  - Vulnerability data
  - Usage statistics showing how the package is used in the codebase
  - High-level constraints (e.g. package manager, major version sequencing)
  
  The plan includes:
  - **Overview**: A clear summary of what the migration entails
  - **Effort estimation**: Categorized as S/M/L (Small/Medium/Large) with detailed rationale
    - S: < 2 hours, minimal changes, low risk
    - M: 2-8 hours, moderate changes, some testing needed
    - L: > 8 hours, significant refactoring, extensive testing
  - **Ordered upgrade steps**: Breaking down large version jumps (e.g., 12 → 13 → 14 → 15)
  - **Migration tasks**: Specific, actionable tasks with:
    - Unique IDs (T1, T2, etc.)
    - Clear titles and descriptions
    - Acceptance criteria for each task
    - Critical attention flags for tasks requiring special care
  - **Edge cases and risks**: Scenarios that might not be covered by the tasks but require manual verification:
    - What could go wrong
    - Why it's not covered in automated tasks
    - Recommendations for how to check/handle it
  - **Validation checks**: Shell commands to run after migration (build, test, lint)

The AI prompts are designed to be:
- **Package-specific**: References the actual package being upgraded by name
- **Context-aware**: Includes information about current and target versions
- **Comprehensive**: Covers code changes, configuration updates, and testing strategies

When AI is **disabled** (no valid API key), the pipeline still runs:
- The CLI loads **prompt specs** from the `prompts/` directory
- Writes the exact prompts it *would* have sent into `_debug/*.prompt.md` and `_debug/*.final-prompt.json`
- Produces **stubbed plan outputs** so `plan.json`, `report.json`, and the Markdown/HTML reports are still generated

The AI response format is flexible - the tool automatically normalizes different field names and structures to match the expected schema, making it compatible with various LLM outputs.

### 8. Report generation

The `report` builder combines all of the above into:

- A **JSON representation** for programmatic consumption.
- A **Markdown report** (`report.md`) for easy sharing in issues or documentation.
- A **styled HTML report** (`report.html`) suitable for viewing in browsers or CI artifacts.

The **HTML report** is now enhanced with:

- **Professional styling** with a clean, modern design
- **Overview section** with clear migration summary
- **Effort estimation badge** (S/M/L) with color coding and detailed rationale
- **Step-by-step migration guide** with numbered steps showing the recommended upgrade path
- **Migration tasks** presented as cards with:
  - Task IDs and clear titles
  - Critical attention badges (⚠️) for high-risk tasks
  - Acceptance criteria for each task
  - Visual distinction between regular and critical tasks
- **Edge cases and manual verification section** highlighting:
  - Scenarios that might not be covered by automated tasks
  - Reasons why they require manual attention
  - Specific recommendations for how to handle them
- **Validation checks** presented as actionable shell commands
- **Vulnerability information** for both single package and full dependency tree
- **Deprecated API call sites** with file locations and severity

The Markdown report includes:
- All the same information as the HTML report
- Checkbox format for tasks (great for tracking in issues)
- Critical task markers (⚠️)
- Edge cases section with detailed explanations

Both reports are designed to be:
- **Actionable**: Clear next steps for developers
- **Comprehensive**: Covering all aspects of the migration
- **Risk-aware**: Highlighting areas that need special attention

---

## Typical workflow

1. **Prepare the target repo**
   - Ensure dependencies are installed (`npm install`, `pnpm install`, or `yarn install`).
   - Ensure there is a **`tsconfig.json`** at the repo root (required for the AST-based scanners used here).

2. **Decide which package and version to analyze**
   - Example: upgrading `next` from `13.x` to `15.x`.

3. **Run the analyzer**

   ```bash
   # Using OpenAI (requires OPENAI_API_KEY)
   OPENAI_API_KEY=sk-... node dist/cli.js --pkg next --to 15.0.0 --provider openai

   # Using Google Gemini
   node dist/cli.js --pkg next --to 15.0.0 --provider google

   # Using Anthropic (requires ANTHROPIC_API_KEY)
   ANTHROPIC_API_KEY=... node dist/cli.js --pkg next --to 15.0.0 --provider anthropic

   # Without AI (generates debug prompts only)
   node dist/cli.js --pkg next --to 15.0.0
   ```

4. **Inspect outputs**
   - Check `.dep-upgrade/graph.json`, `deprecated.json`, and `vulns.tree.json` for raw data.
   - Open `upgrade-out/report.html` in a browser for a comprehensive, visually-organized migration guide.
   - Review `upgrade-out/_debug/` directory to see:
     - The exact prompts sent to the AI (`*.final-prompt.json`)
     - Raw AI responses before normalization (`*.raw-response.json`)
     - Human-readable prompt versions (`*.prompt.md`)
   - Share `upgrade-out/report.md` in issues or PRs as a migration checklist.
   - Use `upgrade-out/plan.json` for programmatic access to the migration plan.

5. **Iterate**
   - Adjust target versions and rerun.
   - Review edge cases identified in the report and verify them manually.
   - Extend deprecated-API rules or prompts for your specific framework.
   - Fine-tune AI prompts by reviewing the `_debug/*.final-prompt.json` files.
   - Use the migration tasks as a checklist to track your progress.

---

## Limitations & assumptions

- The current implementation assumes a **Node/JS project with `tsconfig.json`** at the repo root.
- It relies on the **OSV.dev API**, which requires network access.
- The deprecated-API rule set is intentionally small and mostly demonstrative.
- Large monorepos may hit the configured node limit for the dependency graph; in that case, `truncated` will be `true` in `graph.json`.
- AI responses are flexible and automatically normalized, but different LLM providers may produce varying quality of results.
- The Google provider currently uses a hardcoded API key (intended for development/testing).
- Edge cases identified by the AI are suggestions and should be verified based on your specific project requirements.

---

## Extending the analyzer

This codebase is meant to be extensible:

- **Add new LLM providers**: Extend `src/llm/providers.ts` to support additional AI services.
- **Customize AI prompts**: Edit the prompt files in `prompts/` directory to fine-tune the AI's output for your specific needs.
- **Add new deprecated-API rules** for specific frameworks or libraries in `src/scanners/deprecated.ts`.
- **Extend SBOM handling** or integrate other scanners for additional security analysis.
- **Enhance the report generator** in `src/report.ts` to embed graphs, additional metrics, or custom visualizations.
- **Improve schema validation**: Modify `src/schemas.ts` to adapt to your specific requirements or add new validation rules.
- **Add response normalization**: Update the normalization logic in `src/llm/planner.ts` and `src/llm/extract.ts` to handle new AI response formats.
