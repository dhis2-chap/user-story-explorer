export const STORY_FILES = [
  "modeling.yaml",
  "modeling-app.yaml",
  "climate-data.yaml",
  "cross-domain.yaml",
] as const;

export const SOURCE_FILES = ["readers.yaml", ...STORY_FILES] as const;
export const UPSTREAM_REPOSITORY = "dhis2-chap/user-stories";

export type Domain = "modeling" | "modeling-app" | "climate-data" | "cross-domain";
export type StoryStatus = "current" | "planned" | "proposed";
export type StoryNeed = "observed" | "plausible";
export type StoryImportance = "primary" | "secondary";
export type StartPoint = { url: string } | { repo: string; path?: string };

export interface SourceLocation {
  file: string;
  line: number;
  /** Permalink to the exact upstream commit and YAML entry. */
  url: string;
}

export interface StoryInput {
  id: string;
  reader: string;
  goal: string;
  status: StoryStatus;
  need: StoryNeed;
  importance: StoryImportance;
  why?: string;
  context?: string;
  notes?: string;
  starts_at: StartPoint[];
  done_when: string[];
  jira: string[];
}

export interface Story extends StoryInput {
  domain: Domain;
  source: SourceLocation;
}

export interface Reader {
  key: string;
  name: string;
  description: string;
  typical?: string;
  evidence: string[];
  open?: string;
  source: SourceLocation;
}

export interface CatalogMetadata {
  repository: string;
  /** Requested branch, tag, or SHA, resolved once before fetching files. */
  ref: string;
  commit: string;
  fetchedAt: string;
}

export interface Catalog {
  schemaVersion: 1;
  metadata: CatalogMetadata;
  readers: Reader[];
  stories: Story[];
}
