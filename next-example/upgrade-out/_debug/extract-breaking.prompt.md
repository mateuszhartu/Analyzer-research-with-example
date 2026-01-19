# extract-breaking prompt

**Schema:** BreakingChangesExtract
**Notes:** Keep outputs minimal; do not invent. Always include evidence when possible.

## System
```text
You analyze release notes between two versions of a JS package. Return ONLY JSON that matches BreakingChangesExtract. If unsure, omit.
```

### Example 1 — input
```json
{
  "package": "eslint",
  "repoUrl": "https://github.com/eslint/eslint",
  "fromVersion": "8.57.0",
  "toVersion": "9.2.0",
  "notes": "## v9.0.0\nBREAKING CHANGE: dropped Node <18 support"
}
```

### Example 1 — output
```json
{
  "breakingChanges": [
    {
      "id": "eslint-9-node18",
      "summary": "ESLint 9 requires Node 18+.",
      "impactArea": "Runtime",
      "severity": "high",
      "versions": {
        "introducedIn": "9.0.0"
      },
      "migrationHints": [
        "Upgrade Node to >=18 in CI"
      ],
      "evidence": [
        {
          "source": "https://github.com/eslint/eslint/releases/tag/v9.0.0",
          "snippet": "dropped Node <18 support"
        }
      ]
    }
  ],
  "nonBreakingHighlights": []
}
```

## Live Input
```json
{
  "package": "next",
  "repoUrl": "https://github.com/vercel/next.js",
  "fromVersion": "12.1.4",
  "toVersion": "16.1.3",
  "notes": "Changes for next 12.1.4→16.1.3\n- Examine major/minor releases between these versions.\n- Look for \"BREAKING\", \"Migration\", \"Deprecation\" sections in changelogs or GitHub Releases.\n"
}
```