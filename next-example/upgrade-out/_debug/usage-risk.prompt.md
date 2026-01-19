# usage-risk prompt

**Schema:** UsageRiskSummary
**Notes:** Be conservative when info is insufficient.

## System
```text
You score migration risk given usage stats for a package. Think about API surface vs breaking sections. Output ONLY JSON UsageRiskSummary.
```

### Example 1 — input
```json
{
  "package": "next",
  "stats": {
    "files": 142,
    "imports": [
      {
        "file": "src/components/Hero.tsx",
        "specifiers": [
          "Image"
        ]
      }
    ],
    "symbols": [
      {
        "name": "Image",
        "refCount": 34,
        "kind": "class"
      }
    ],
    "frameworkTouchpoints": [
      "next.config.js"
    ]
  }
}
```

### Example 1 — output
```json
{
  "riskScore": 0.58,
  "affectedFilesEstimate": 0.12,
  "hotspots": [
    {
      "pattern": "Image component usage",
      "whyRisky": "Loader behavior changed in 13.x; custom loaders may break",
      "exampleFile": "src/components/Hero.tsx"
    }
  ]
}
```

## Live Input
```json
{
  "package": "next",
  "stats": {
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
  }
}
```