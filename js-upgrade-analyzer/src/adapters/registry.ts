export async function getPackageMeta(
  pkg: string
): Promise<{ repositoryUrl?: string }> {
  const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(pkg)}`);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`npm registry error (${res.status}): ${body}`);
  }
  const data: any = await res.json();

  const latest = data?.["dist-tags"]?.latest;
  const repoField =
    data?.versions?.[latest]?.repository ??
    data?.repository ??
    undefined;

  let repositoryUrl: string | undefined;
  if (typeof repoField === "string") repositoryUrl = repoField;
  else if (repoField?.url) repositoryUrl = repoField.url;

  if (repositoryUrl) {
    repositoryUrl = repositoryUrl.replace(/^git\+/, "").replace(/\.git$/, "");
  }

  return { repositoryUrl };
}

export async function getLatestVersion(pkg: string): Promise<string> {
  const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(pkg)}`);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`npm registry error (${res.status}): ${body}`);
  }
  const data: any = await res.json();
  const latest = data?.["dist-tags"]?.latest;
  if (!latest) throw new Error(`No "latest" dist-tag found for ${pkg}`);
  return latest;
}
