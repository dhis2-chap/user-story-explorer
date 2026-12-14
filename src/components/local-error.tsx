"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { WarningCircle } from "@phosphor-icons/react";

/** `pnpm editor` when the working copy cannot be read: say why, and retry when the window gets focus. */
export default function LocalError({
  dir,
  error,
}: {
  dir: string;
  error: string;
}) {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => router.refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [router]);
  return (
    <main className="local-error">
      <WarningCircle size={35} />
      <h1>The story files cannot be read</h1>
      <p>
        The explorer reads the YAML in <code>{dir}</code>. Fix the file, then
        come back to this window or reload.
      </p>
      <pre>{error}</pre>
      <button className="button primary" onClick={() => router.refresh()}>
        Reload
      </button>
    </main>
  );
}
