import rawCatalog from "@/data/catalog.json";
import { parseCatalog } from "@/data/catalog";
import Explorer from "@/components/explorer";

export default function Page() {
  return <Explorer catalog={parseCatalog(rawCatalog)} />;
}
