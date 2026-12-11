import type { Story } from "../data/types";

export const domains = {
  modeling: "Modeling platform",
  "modeling-app": "Modeling App",
  "climate-data": "Climate data",
  "cross-domain": "Cross-domain",
} as const;

export type Filters = {
  q: string;
  reader: string;
  domain: string;
  status: string[];
  need: string[];
  importance: string[];
  view: "stories" | "map";
  story: string;
};
export const emptyFilters: Filters = {
  q: "",
  reader: "",
  domain: "",
  status: [],
  need: [],
  importance: [],
  view: "stories",
  story: "",
};

const multiFilterValues = {
  status: ["current", "planned", "proposed"],
  need: ["observed", "plausible"],
  importance: ["primary", "secondary"],
};
const multiFilterKeys = ["status", "need", "importance"] as const;

function validSelections(
  key: (typeof multiFilterKeys)[number],
  values: string[],
) {
  return [...new Set(values)].filter((value) =>
    multiFilterValues[key].includes(value),
  );
}

export function readFilters(search: string): Filters {
  const params = new URLSearchParams(search);
  return {
    q: params.get("q") ?? "",
    reader: params.get("reader") ?? "",
    domain: params.get("domain") ?? "",
    status: validSelections("status", params.getAll("status")),
    need: validSelections("need", params.getAll("need")),
    importance: validSelections("importance", params.getAll("importance")),
    view: params.get("view") === "map" ? "map" : "stories",
    story: params.get("story") ?? "",
  };
}

export function filterStories(
  stories: Story[],
  filters: Filters,
  readerNames: Record<string, string>,
): Story[] {
  const terms = filters.q.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return stories.filter((story) => {
    if (
      (filters.reader && story.reader !== filters.reader) ||
      (filters.domain && story.domain !== filters.domain) ||
      multiFilterKeys.some(
        (key) => filters[key].length > 0 && !filters[key].includes(story[key]),
      )
    )
      return false;
    const text = [
      story.id,
      story.goal,
      story.why,
      story.context,
      story.notes,
      ...story.done_when,
      ...story.jira,
      readerNames[story.reader],
      domains[story.domain],
    ]
      .join(" ")
      .toLowerCase();
    return terms.every((term) => text.includes(term));
  });
}

export function filterQuery(filters: Filters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (Array.isArray(value)) {
      for (const selection of validSelections(
        key as (typeof multiFilterKeys)[number],
        value,
      ))
        params.append(key, selection);
    } else if (value && !(key === "view" && value === "stories")) {
      params.set(key, value);
    }
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}
