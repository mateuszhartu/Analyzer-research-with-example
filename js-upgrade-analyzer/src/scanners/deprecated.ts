import { Project, SyntaxKind } from "ts-morph";

export interface DeprecatedRule {
  id: string;
  description: string;
  matcher: {
    importName?: string; // symbol name
    memberName?: string; // property or method
  };
  severity: "low" | "medium" | "high";
  replacementHint?: string;
}

export interface DeprecatedFinding {
  ruleId: string;
  severity: "low" | "medium" | "high";
  file: string;
  line: number;
  column: number;
  message: string;
}

export interface DeprecatedScanResult {
  findings: DeprecatedFinding[];
}

// Minimal starter rule set; can be extended per framework/library
export function defaultDeprecatedRules(pkgName: string): DeprecatedRule[] {
  // For now we provide a generic placeholder rule set; in real usage this
  // would be populated per-library (Next.js, React, etc.).
  return [
    {
      id: `${pkgName}-deprecated-default-export`,
      description: `Detect default import of ${pkgName} (placeholder deprecated rule).`,
      matcher: { importName: "default" },
      severity: "low",
      replacementHint: `Consider using named imports from ${pkgName} instead.`
    }
  ];
}

export async function scanDeprecatedApis(
  repoPath: string,
  pkgName: string,
  rules: DeprecatedRule[] = defaultDeprecatedRules(pkgName)
): Promise<DeprecatedScanResult> {
  const project = new Project({
    tsConfigFilePath: `${repoPath}/tsconfig.json`,
    skipAddingFilesFromTsConfig: false
  });

  const findings: DeprecatedFinding[] = [];

  for (const sf of project.getSourceFiles()) {
    const filePath = sf.getFilePath();

    // Import-based rules
    for (const imp of sf.getImportDeclarations()) {
      if (imp.getModuleSpecifierValue() !== pkgName) continue;

      const defaultImport = imp.getDefaultImport();
      const namedImports = imp.getNamedImports();

      for (const rule of rules) {
        // Match default import deprecation
        if (rule.matcher.importName === "default" && defaultImport) {
          const pos = defaultImport.getStartLinePos();
          const { line, column } = sf.getLineAndColumnAtPos(pos);
          findings.push({
            ruleId: rule.id,
            severity: rule.severity,
            file: filePath,
            line,
            column,
            message: `${rule.description}${rule.replacementHint ? ` Hint: ${rule.replacementHint}` : ""}`
          });
        }

        // Match specific named imports
        if (rule.matcher.importName && rule.matcher.importName !== "default") {
          for (const ni of namedImports) {
            if (ni.getName() === rule.matcher.importName) {
              const pos = ni.getStartLinePos();
              const { line, column } = sf.getLineAndColumnAtPos(pos);
              findings.push({
                ruleId: rule.id,
                severity: rule.severity,
                file: filePath,
                line,
                column,
                message: `${rule.description}${rule.replacementHint ? ` Hint: ${rule.replacementHint}` : ""}`
              });
            }
          }
        }
      }
    }

    // Member access / call rules (very simple starter)
    sf.forEachDescendant(node => {
      if (node.getKind() === SyntaxKind.PropertyAccessExpression) {
        const expr: any = node;
        const name = expr.getName?.();
        for (const rule of rules) {
          if (rule.matcher.memberName && rule.matcher.memberName === name) {
            const pos = node.getStartLinePos();
            const { line, column } = sf.getLineAndColumnAtPos(pos);
            findings.push({
              ruleId: rule.id,
              severity: rule.severity,
              file: filePath,
              line,
              column,
              message: `${rule.description}${rule.replacementHint ? ` Hint: ${rule.replacementHint}` : ""}`
            });
          }
        }
      }
    });
  }

  return { findings };
}
