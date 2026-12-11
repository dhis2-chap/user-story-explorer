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
  status: string;
  need: string;
  importance: string;
  view: "stories" | "map";
  story: string;
};
export const emptyFilters: Filters = {
  q: "",
  reader: "",
  domain: "",
  status: "",
  need: "",
  importance: "",
  view: "stories",
  story: "",
};

export function readFilters(search: string): Filters {
  const params = new URLSearchParams(search);
  const values = Object.fromEntries(
    Object.keys(emptyFilters).map((key) => [key, params.get(key) ?? ""]),
  );
  return {
    ...emptyFilters,
    ...values,
    view: values.view === "map" ? "map" : "stories",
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
      ["reader", "domain", "status", "need", "importance"].some(
        (key) =>
          filters[key as keyof Filters] &&
          story[key as keyof Story] !== filters[key as keyof Filters],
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
  for (const [key, value] of Object.entries(filters))
    if (value && !(key === "view" && value === "stories"))
      params.set(key, value);
  const query = params.toString();
  return query ? `?${query}` : "";
}
