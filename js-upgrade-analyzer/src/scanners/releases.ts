export async function getReleaseNotes(
  repoUrl: string | undefined,
  from: string,
  to: string,
  pkg: string
): Promise<string> {
  // Only attempt raw GitHub fetch if we have a plausible GitHub URL
  if (repoUrl && repoUrl.includes("github.com")) {
    try {
      const path = repoUrl.split("github.com/")[1]; // owner/name or owner/name/...
      const [owner, name] = path.split("/");

      const candidates = [
        `https://raw.githubusercontent.com/${owner}/${name}/main/CHANGELOG.md`,
        `https://raw.githubusercontent.com/${owner}/${name}/master/CHANGELOG.md`,
        `https://raw.githubusercontent.com/${owner}/${name}/main/RELEASE_NOTES.md`,
        `https://raw.githubusercontent.com/${owner}/${name}/master/RELEASE_NOTES.md`
      ];

      for (const url of candidates) {
        const res = await fetch(url);
        if (res.ok) {
          const text = await res.text();
          if (text?.trim()) {
            // Cap length to keep the first slice snappy
            const capped = text.slice(0, 30_000);
            return `# ${pkg} changes ${from}→${to}\n` + capped;
          }
        }
      }
    } catch {
      // ignore and fall through to fallback
    }
  }

  // Fallback content (keeps pipeline running even if notes weren’t found)
  return `Changes for ${pkg} ${from}→${to}
- Examine major/minor releases between these versions.
- Look for "BREAKING", "Migration", "Deprecation" sections in changelogs or GitHub Releases.
`;
}
