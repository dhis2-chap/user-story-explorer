import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { buildCatalog, parseCatalog } from "../src/data/catalog.ts";
import { SOURCE_FILES, UPSTREAM_REPOSITORY } from "../src/data/types.ts";

const defaultRoot = fileURLToPath(new URL("../", import.meta.url));
const usage = "Usage: pnpm sync [--check] [--ref <branch, tag, or commit SHA>]";

export function parseArguments(args: string[]) {
  let ref = "main";
  let check = false;
  let hasRef = false;
  for (let index = 0; index < args.length; index++) {
    if (args[index] === "--check" && !check) {
      check = true;
    } else if (
      args[index] === "--ref" &&
      !hasRef &&
      args[index + 1] &&
      !args[index + 1].startsWith("--")
    ) {
      ref = args[++index];
      hasRef = true;
    } else {
      throw new Error(usage);
    }
  }
  return { ref, check };
}

async function fetchText(url: string): Promise<string> {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "chap-user-story-explorer",
  };
  // Only the GitHub API needs authentication; source YAML is fetched publicly.
  if (token && new URL(url).origin === "https://api.github.com") {
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok)
    throw new Error(`Fetch failed (${response.status}): ${url}`);
  return response.text();
}

export async function syncStories({
  ref = "main",
  check = false,
  root = defaultRoot,
  request = fetchText,
  now = () => new Date().toISOString(),
}: {
  ref?: string;
  check?: boolean;
  root?: string;
  request?: (url: string) => Promise<string>;
  now?: () => string;
} = {}) {
  const catalogPath = resolve(root, "src/data/catalog.json");
  let current;
  try {
    current = parseCatalog(JSON.parse(await readFile(catalogPath, "utf8")));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  // Resolve the mutable ref once. Every YAML request below uses this exact SHA.
  const response: unknown = JSON.parse(
    await request(
      `https://api.github.com/repos/${UPSTREAM_REPOSITORY}/commits/${encodeURIComponent(ref)}`,
    ),
  );
  if (
    !response ||
    typeof response !== "object" ||
    !("sha" in response) ||
    typeof response.sha !== "string" ||
    !/^[a-f0-9]{40}$/.test(response.sha)
  ) {
    throw new Error("GitHub did not return a full commit SHA");
  }
  const commit = response.sha;
  const unchanged =
    current?.metadata.repository === UPSTREAM_REPOSITORY &&
    current.metadata.commit === commit;
  const result = {
    repository: UPSTREAM_REPOSITORY,
    ref,
    currentCommit: current?.metadata.commit ?? null,
    latestCommit: commit,
  };
  // No write or fetchedAt churn for the same immutable source revision.
  if (unchanged || check) {
    return {
      ...result,
      status: unchanged ? ("current" as const) : ("update-available" as const),
    };
  }

  const files = Object.fromEntries(
    await Promise.all(
      SOURCE_FILES.map(async (file) => [
        file,
        await request(
          `https://raw.githubusercontent.com/${UPSTREAM_REPOSITORY}/${commit}/${file}`,
        ),
      ]),
    ),
  );
  const catalog = buildCatalog(files, {
    repository: UPSTREAM_REPOSITORY,
    ref,
    commit,
    fetchedAt: now(),
  });

  // Validate before writing. Stage the source directory and publish the catalog last,
  // so the previous catalog remains usable after any failed fetch or validation.
  const sourcesRoot = resolve(root, "source-data");
  const sourceDir = resolve(sourcesRoot, commit);
  await mkdir(sourcesRoot, { recursive: true });
  const stagedSource = await mkdtemp(resolve(sourcesRoot, `.${commit}.tmp-`));
  const temporaryCatalog = `${catalogPath}.${process.pid}.tmp`;
  try {
    for (const file of SOURCE_FILES)
      await writeFile(resolve(stagedSource, file), files[file]);
    await writeFile(
      resolve(stagedSource, "metadata.json"),
      `${JSON.stringify(catalog.metadata, null, 2)}\n`,
    );
    try {
      await rename(stagedSource, sourceDir);
    } catch (error) {
      if (
        !["EEXIST", "ENOTEMPTY"].includes(
          (error as NodeJS.ErrnoException).code ?? "",
        )
      )
        throw error;
      // Revisiting a previously archived SHA must not rewrite its original files.
      for (const file of SOURCE_FILES) {
        if (
          (await readFile(resolve(sourceDir, file), "utf8")) !== files[file]
        ) {
          throw new Error(
            `Archived source differs from GitHub: ${commit}/${file}`,
          );
        }
      }
      const archived = buildCatalog(
        files,
        JSON.parse(await readFile(resolve(sourceDir, "metadata.json"), "utf8")),
      );
      if (
        archived.metadata.commit !== commit ||
        archived.metadata.repository !== UPSTREAM_REPOSITORY
      ) {
        throw new Error(
          "Archived source metadata does not match the requested revision",
        );
      }
      catalog.metadata = archived.metadata;
    }
    await mkdir(resolve(root, "src/data"), { recursive: true });
    await writeFile(temporaryCatalog, `${JSON.stringify(catalog, null, 2)}\n`);
    await rename(temporaryCatalog, catalogPath);
  } finally {
    await rm(stagedSource, { recursive: true, force: true });
    await rm(temporaryCatalog, { force: true });
  }
  return {
    ...result,
    status: "synced" as const,
    stories: catalog.stories.length,
    readers: catalog.readers.length,
  };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const options = parseArguments(process.argv.slice(2));
    const result = await syncStories(options);
    console.log(JSON.stringify(result, null, 2));
    if (options.check && result.status === "update-available")
      process.exitCode = 2;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
