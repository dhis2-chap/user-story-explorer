import { mkdir, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { buildCatalog } from "../src/data/catalog.ts";
import { SOURCE_FILES, UPSTREAM_REPOSITORY } from "../src/data/types.ts";

const args = process.argv.slice(2);
if (args.length !== 0 && (args.length !== 2 || args[0] !== "--ref" || !args[1])) {
  throw new Error("Usage: node --experimental-strip-types scripts/sync-stories.ts [--ref <branch, tag, or commit SHA>]");
}
const ref = args[1] ?? "main";
const root = fileURLToPath(new URL("../", import.meta.url));

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "chap-user-story-explorer" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Fetch failed (${response.status}): ${url}`);
  return response.text();
}

// Resolve the mutable ref once; all five files are fetched using the returned SHA.
const commitResponse: unknown = JSON.parse(await fetchText(`https://api.github.com/repos/${UPSTREAM_REPOSITORY}/commits/${encodeURIComponent(ref)}`));
if (!commitResponse || typeof commitResponse !== "object" || !("sha" in commitResponse) || typeof commitResponse.sha !== "string" || !/^[a-f0-9]{40}$/.test(commitResponse.sha)) {
  throw new Error("GitHub did not return a full commit SHA");
}
const commit = commitResponse.sha;
const files = Object.fromEntries(await Promise.all(SOURCE_FILES.map(async (file) => [
  file,
  await fetchText(`https://raw.githubusercontent.com/${UPSTREAM_REPOSITORY}/${commit}/${file}`),
])));
const catalog = buildCatalog(files, {
  repository: UPSTREAM_REPOSITORY,
  ref,
  commit,
  fetchedAt: new Date().toISOString(),
});

// Validate everything before any output is replaced. Immutable source directories keep
// old catalog snapshots reproducible even if a process stops during synchronization.
const sourceDir = resolve(root, "source-data", commit);
await mkdir(sourceDir, { recursive: true });
for (const file of SOURCE_FILES) await writeFile(resolve(sourceDir, file), files[file]);
await writeFile(resolve(sourceDir, "metadata.json"), `${JSON.stringify(catalog.metadata, null, 2)}\n`);
const catalogPath = resolve(root, "src/data/catalog.json");
await mkdir(resolve(root, "src/data"), { recursive: true });
const temporaryPath = `${catalogPath}.${process.pid}.tmp`;
await writeFile(temporaryPath, `${JSON.stringify(catalog, null, 2)}\n`);
await rename(temporaryPath, catalogPath);
console.log(`Synced ${catalog.stories.length} stories and ${catalog.readers.length} readers from ${UPSTREAM_REPOSITORY}@${commit}`);
