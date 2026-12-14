import rawCatalog from "@/data/catalog.json";
import { parseCatalog } from "@/data/catalog";
import Explorer from "@/components/explorer";
import LocalError from "@/components/local-error";

export default async function Page() {
  // `pnpm editor`: read the working copy on every request instead of the snapshot.
  const dir = process.env.STORIES_DIR;
  if (dir) {
    const { connection } = await import("next/server");
    await connection();
    const { loadLocal } = await import("@/lib/local-stories");
    const local = await loadLocal(dir);
    if (!local.ok) return <LocalError dir={local.dir} error={local.error} />;
    return (
      <Explorer
        catalog={local.catalog}
        local={{ dir: local.dir, changed: local.changed }}
      />
    );
  }
  return <Explorer catalog={parseCatalog(rawCatalog)} />;
}
