# planner prompt

**Schema:** PlannerOutput
**Notes:** Keep steps short; add checks that are runnable in CI.

## System
```text
You are a migration planner. Combine breaking changes, vulnerabilities, and usage risk to produce an ordered upgrade path, tasks, and checks. Return ONLY JSON matching PlannerOutput. Prefer majors-in-sequence. Do not invent unsupported changes.
```

### Example 1 — input
```json
{
  "project": "web-monorepo",
  "package": "next",
  "fromVersion": "12.3.0",
  "toVersion": "13.4.0",
  "breaking": {
    "breakingChanges": [
      {
        "id": "next13-image",
        "summary": "next/image loader behavior changed",
        "impactArea": "API",
        "severity": "medium",
        "versions": {
          "introducedIn": "13.0.0"
        }
      }
    ],
    "nonBreakingHighlights": []
  },
  "vulns": {
    "affectedFindings": [],
    "fixedByUpgrade": false
  },
  "usage": {
    "riskScore": 0.55,
    "affectedFilesEstimate": 0.1,
    "hotspots": []
  },
  "constraints": {
    "packageManager": "pnpm"
  }
}
```

### Example 1 — output
```json
{
  "overview": "Upgrade next 12.3.0→13.4.0 with attention to image loader.",
  "effort": {
    "bucket": "M",
    "rationale": "Image API changes; limited surface",
    "affectedCodePct": 0.1
  },
  "orderedSteps": [
    {
      "toVersion": "13.0.0",
      "why": "Introduce major with image changes"
    },
    {
      "toVersion": "13.4.0",
      "why": "Stabilize app router"
    }
  ],
  "tasks": [
    {
      "id": "T-IMG-1",
      "title": "Migrate Image usage",
      "acceptanceCriteria": "No image warnings"
    }
  ],
  "checks": [
    "pnpm build",
    "pnpm test -w"
  ]
}
```

## Live Input
```json
{
  "project": "C:\\Users\\mateu\\Desktop\\playground\\next-example",
  "package": "next",
  "fromVersion": "12.1.4",
  "toVersion": "16.1.3",
  "breaking": {
    "breakingChanges": [],
    "nonBreakingHighlights": []
  },
  "vulns": {
    "affectedFindings": [
      {
        "id": "EXAMPLE-VULN-123",
        "summary": "Example vulnerability (not a real finding)",
        "severity": "HIGH",
        "fixedIn": "1.2.3"
      }
    ],
    "fixedByUpgrade": true
  },
  "usage": {
    "files": 11,
    "imports": [
      {
        "file": "C:/Users/mateu/Desktop/playground/next-example/pages/csr.tsx",
        "specifiers": [
          "NextPage"
        ]
      },
      {
        "file": "C:/Users/mateu/Desktop/playground/next-example/pages/index.tsx",
        "specifiers": [
          "NextPage"
        ]
      },
      {
        "file": "C:/Users/mateu/Desktop/playground/next-example/pages/isr.tsx",
        "specifiers": [
          "GetStaticProps",
          "NextPage"
        ]
      },
      {
        "file": "C:/Users/mateu/Desktop/playground/next-example/pages/ssg.tsx",
        "specifiers": [
          "GetStaticProps",
          "NextPage"
        ]
      },
      {
        "file": "C:/Users/mateu/Desktop/playground/next-example/pages/ssr.tsx",
        "specifiers": [
          "GetServerSideProps",
          "NextPage"
        ]
      },
      {
        "file": "C:/Users/mateu/Desktop/playground/next-example/pages/api/hello.ts",
        "specifiers": [
          "NextApiRequest",
          "NextApiResponse"
        ]
      }
    ],
    "symbols": [
      {
        "name": "next/*",
        "refCount": 10,
        "kind": "other"
      }
    ],
    "frameworkTouchpoints": []
  },
  "constraints": {
    "allowMajorsInSequence": true
  }
}
```