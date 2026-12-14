/**
 * pnpm editor [path to a user-stories checkout]
 *
 * Runs the explorer on this machine against a local checkout of
 * dhis2-chap/user-stories. Edits made in the page are written to its YAML
 * files; commit and push them with git as usual.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SOURCE_FILES } from "../src/data/types.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const usage =
  "Usage: pnpm editor [path to a checkout of dhis2-chap/user-stories] [--port <port>]";

export function parseArguments(
  args: string[],
  env: Record<string, string | undefined> = process.env,
) {
  let dir: string | undefined;
  let port = 3043;
  for (let index = 0; index < args.length; index++) {
    if (args[index] === "--port" && /^\d+$/.test(args[index + 1] ?? "")) {
      port = Number(args[++index]);
    } else if (!args[index].startsWith("-") && dir === undefined) {
      dir = args[index];
    } else {
      throw new Error(usage);
    }
  }
  return {
    dir: resolve(dir ?? env.STORIES_DIR ?? resolve(root, "../user-stories")),
    port,
  };
}

function main() {
  const { dir, port } = parseArguments(
    process.argv.slice(2).filter((arg) => arg !== "--"),
  );
  const missing = SOURCE_FILES.filter(
    (file) => !existsSync(resolve(dir, file)),
  );
  if (missing.length) {
    console.error(
      `${dir} is not a checkout of dhis2-chap/user-stories: missing ${missing.join(", ")}.`,
    );
    console.error(usage);
    process.exit(1);
  }
  console.log(`Editing the story files in ${dir}`);
  console.log(
    `Open http://127.0.0.1:${port}. Changes are written to the YAML files; commit and push with git.`,
  );
  const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
  const child = spawn(
    process.execPath,
    [next, "dev", "--hostname", "127.0.0.1", "--port", String(port)],
    {
      cwd: root,
      stdio: "inherit",
      env: { ...process.env, STORIES_DIR: dir },
    },
  );
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.on(signal, () => child.kill(signal));
  child.on("exit", (code) => process.exit(code ?? 0));
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main();
