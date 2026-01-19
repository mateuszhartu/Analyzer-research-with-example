import { Project, SyntaxKind } from "ts-morph";

export async function getUsageStats(repoPath: string, pkgName: string) {
  const project = new Project({
    tsConfigFilePath: `${repoPath}/tsconfig.json`,
    skipAddingFilesFromTsConfig: false
  });
  const files = project.getSourceFiles();
  const imports: Array<{file:string; specifiers:string[]}> = [];
  let symbolRefs = 0;

  for (const sf of files) {
    for (const imp of sf.getImportDeclarations()) {
      if (imp.getModuleSpecifierValue() === pkgName) {
        imports.push({ file: sf.getFilePath(), specifiers: imp.getNamedImports().map(n=>n.getName()) });
      }
    }
    // CommonJS requires
    sf.forEachDescendant(d => {
      if (d.getKind() === SyntaxKind.CallExpression) {
        const callee = (d as any).getExpression?.().getText?.();
        const arg0 = (d as any).getArguments?.()?.[0]?.getText?.()?.replace(/['"]/g, "");
        if (callee === "require" && arg0 === pkgName) {
          imports.push({ file: sf.getFilePath(), specifiers: ["*"] });
        }
      }
    });
  }
  // naive symbol ref count = number of named specifiers found
  symbolRefs = imports.reduce((a, b)=> a + b.specifiers.length, 0);

  return {
    files: files.length,
    imports,
    symbols: [{ name: `${pkgName}/*`, refCount: symbolRefs, kind: "other" }],
    frameworkTouchpoints: []
  };
}
