import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
if (basePath && (!basePath.startsWith("/") || basePath.endsWith("/"))) {
  throw new Error(
    "NEXT_PUBLIC_BASE_PATH must start with / and have no trailing slash.",
  );
}

export default function config(phase: string): NextConfig {
  // `pnpm editor` sets STORIES_DIR: a local server that writes to a checkout of
  // the story files. It must never become part of the published site.
  if (process.env.STORIES_DIR) {
    if (phase !== PHASE_DEVELOPMENT_SERVER) {
      throw new Error(
        "STORIES_DIR is for `pnpm editor` only; unset it to build.",
      );
    }
    return {
      env: { LOCAL_EDITING: "1" },
      // Files named *.local.ts (the write endpoint) exist only in this mode.
      pageExtensions: ["local.ts", "tsx", "ts"],
      images: { unoptimized: true },
    };
  }
  return {
    // Always set, so that the bundler drops the editor from the published site.
    env: { LOCAL_EDITING: "" },
    output: "export",
    trailingSlash: true,
    basePath,
    images: { unoptimized: true },
  };
}
