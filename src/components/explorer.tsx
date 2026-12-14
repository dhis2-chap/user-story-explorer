"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  SquaresFour,
  UsersThree,
  MagnifyingGlass,
  X,
  GithubLogo,
  SlidersHorizontal,
  CheckSquare,
  LinkSimple,
  Presentation,
  CaretLeft,
  CaretRight,
  ArrowSquareOut,
  PencilSimple,
  Plus,
} from "@phosphor-icons/react";
import type { Catalog, Domain, Story, Reader } from "@/data/types";
import { FilterMultiSelect } from "./filter-multiselect";
import { Modal } from "./modal";
import {
  domains,
  emptyFilters,
  filterQuery,
  filterStories,
  readFilters,
  type Filters,
} from "@/lib/explorer";

// Only `pnpm editor` includes the editor; next.config.ts sets LOCAL_EDITING.
const StoryEditor = process.env.LOCAL_EDITING
  ? dynamic(() => import("./story-editor"), { ssr: false })
  : () => null;

/** Set by `pnpm editor`: the checkout being edited and its files with uncommitted changes. */
export interface LocalEditing {
  dir: string;
  changed: string[];
}

const repo = "https://github.com/dhis2-chap/user-stories";
const statusHelp = {
  current: "Intended to be supported today; not proof that it works.",
  planned: "Intended for future support.",
  proposed: "A suggestion that still needs discussion.",
};

function RichText({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/(`[^`]+`)/g)
        .map((part, i) =>
          part.startsWith("`") ? (
            <code key={i}>{part.slice(1, -1)}</code>
          ) : (
            part
          ),
        )}
    </>
  );
}

function Badge({ value }: { value: string }) {
  return (
    <span
      className={`badge ${value}`}
      title={statusHelp[value as keyof typeof statusHelp]}
    >
      {value}
    </span>
  );
}

function StoryTable({
  stories,
  readers,
  onOpen,
}: {
  stories: Story[];
  readers: Record<string, Reader>;
  onOpen: (story: Story) => void;
}) {
  return (
    <div
      className="story-table-wrap"
      role="region"
      aria-label="User stories"
      tabIndex={0}
    >
      <table className="story-table">
        <caption className="sr-only">
          User stories with reader, status, need, importance and number of
          outcomes. Select a goal to read the full story.
        </caption>
        <thead>
          <tr>
            <th scope="col">Story</th>
            <th scope="col">Reader</th>
            <th scope="col">Status</th>
            <th scope="col">Need</th>
            <th scope="col">Importance</th>
            <th scope="col">Outcomes</th>
          </tr>
        </thead>
        <tbody>
          {stories.map((story) => (
            <tr key={story.id}>
              <td data-label="Story">
                <button
                  className="story-title"
                  onClick={() => onOpen(story)}
                  aria-label={`Read story: ${story.goal}`}
                >
                  <RichText text={story.goal} />
                </button>
                <div className="story-meta">
                  <span>{domains[story.domain]}</span>
                  <code>{story.id}</code>
                </div>
              </td>
              <td data-label="Reader">{readers[story.reader].name}</td>
              <td data-label="Status">
                <Badge value={story.status} />
              </td>
              <td data-label="Need">
                <span className="table-label">{story.need}</span>
              </td>
              <td data-label="Importance">
                <span
                  className={`table-label ${story.importance === "primary" ? "important" : ""}`}
                >
                  {story.importance}
                </span>
              </td>
              <td data-label="Outcomes" className="outcomes-cell">
                {story.done_when.length}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StoryDetail({
  story,
  reader,
  catalog,
  present,
  setPresent,
  onClose,
  onNavigate,
  position,
  total,
  onEdit,
}: {
  story: Story;
  reader: Reader;
  catalog: Catalog;
  present: boolean;
  setPresent: (value: boolean) => void;
  onClose: () => void;
  onNavigate: (offset: number) => void;
  position: number;
  total: number;
  /** Set when editing local files. */
  onEdit?: () => void;
}) {
  const [copyStatus, setCopyStatus] = useState("Copy link");
  useEffect(() => {
    if (!present) return;
    function navigate(event: KeyboardEvent) {
      if (
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.defaultPrevented
      )
        return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable=true]"))
        return;
      if (event.key === "ArrowLeft" && position > 0) {
        event.preventDefault();
        onNavigate(-1);
      } else if (
        event.key === "ArrowRight" &&
        position >= 0 &&
        position < total - 1
      ) {
        event.preventDefault();
        onNavigate(1);
      }
    }
    window.addEventListener("keydown", navigate);
    return () => window.removeEventListener("keydown", navigate);
  }, [present, position, total, onNavigate]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopyStatus("Link copied");
    } catch {
      setCopyStatus("Copy the address bar link");
    }
  }
  return (
    <Modal label={`Story: ${story.id}`} onClose={onClose} wide={present}>
      <div className="detail-eyebrow">
        <span className={`domain-label domain-${story.domain}`}>
          {domains[story.domain]}
        </span>
        <span>{story.id}</span>
      </div>
      <p className="detail-reader">
        As {/^[aeiou]/i.test(reader.name) ? "an" : "a"}{" "}
        {reader.name.toLowerCase()},
      </p>
      <h2 className="story-heading">
        <RichText text={`I want to ${story.goal}`} />
      </h2>
      <div className="detail-tags">
        <Badge value={story.status} />
        <Badge value={story.need} />
        <Badge value={story.importance} />
      </div>
      <p className="status-explainer">
        {statusHelp[story.status]}{" "}
        {story.need === "plausible"
          ? "This need is an assumption, not yet observed."
          : "This need is based on something observed in a user."}
      </p>
      {story.why && (
        <section className="detail-section">
          <h3>Why it matters</h3>
          <p>
            <RichText text={story.why} />
          </p>
        </section>
      )}
      {story.context && (
        <section className="detail-section">
          <h3>Starting context</h3>
          <p>
            <RichText text={story.context} />
          </p>
        </section>
      )}
      <section className="detail-section outcomes">
        <h3>
          <CheckSquare size={20} />
          Done when <span>{story.done_when.length} outcomes</span>
        </h3>
        {story.done_when.length ? (
          <ol>
            {story.done_when.map((outcome, index) => (
              <li key={index}>
                <span className="outcome-number">{index + 1}</span>
                <span>
                  <RichText text={outcome} />
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">No outcomes defined in this story yet.</p>
        )}
        <p className="outcome-note">
          These are success criteria, not completed tasks or documentation
          review results.
        </p>
      </section>
      <section className="detail-section">
        <h3>
          <BookOpen size={19} />
          Where the reader starts
        </h3>
        <div className="starting-links">
          {story.starts_at.length ? (
            story.starts_at.map((start, i) => {
              const href =
                "url" in start
                  ? start.url
                  : `https://github.com/${start.repo}${start.path ? `/blob/HEAD/${start.path.split("/").map(encodeURIComponent).join("/")}` : ""}`;
              return (
                <a key={i} href={href} target="_blank" rel="noreferrer">
                  {"url" in start
                    ? start.url.replace("https://", "")
                    : `${start.repo}${start.path ? `/${start.path}` : ""}`}
                  <ArrowSquareOut size={16} />
                </a>
              );
            })
          ) : (
            <p className="muted">No starting point defined yet.</p>
          )}
        </div>
      </section>
      {!present && (
        <>
          <details className="notes">
            <summary>Evidence & team notes</summary>
            <p>
              {story.notes ? (
                <RichText text={story.notes} />
              ) : (
                "No team notes recorded."
              )}
            </p>
          </details>
          <details className="notes">
            <summary>About this reader</summary>
            <p>{reader.description}</p>
            {reader.typical && (
              <p>
                <strong>Typically:</strong> {reader.typical}
              </p>
            )}
            {reader.open && (
              <p>
                <strong>Open question:</strong> {reader.open}
              </p>
            )}
          </details>
          {story.jira.length > 0 && (
            <div className="jira-links">
              {story.jira.map((key) => (
                <a
                  href={`https://dhis2.atlassian.net/browse/${key}`}
                  key={key}
                  target="_blank"
                  rel="noreferrer"
                >
                  {key}
                  <ArrowSquareOut size={14} />
                </a>
              ))}
            </div>
          )}
        </>
      )}
      <div className="detail-actions">
        {onEdit ? (
          <button className="button primary" onClick={onEdit}>
            <PencilSimple size={18} />
            Edit story
          </button>
        ) : (
          <>
            <a
              href={story.source.url}
              target="_blank"
              rel="noreferrer"
              className="button secondary"
            >
              <GithubLogo size={18} />
              View YAML
            </a>
            <a
              href={`${repo}/edit/main/${story.source.file}`}
              target="_blank"
              rel="noreferrer"
              className="button secondary"
            >
              Edit on GitHub
            </a>
          </>
        )}
        <button className="button secondary" onClick={copy}>
          <LinkSimple size={17} />
          {copyStatus}
        </button>
        <button
          className="icon-button"
          aria-label={present ? "Exit presentation" : "Present this story"}
          aria-pressed={present}
          onClick={() => setPresent(!present)}
        >
          <Presentation size={21} />
        </button>
      </div>
      {present && (
        <p className="presentation-hint">
          Use the ← and → keys to change stories. Esc closes presentation.
        </p>
      )}
      <div className="detail-footer">
        <span>
          {onEdit
            ? `Local file ${story.source.file}:${story.source.line}`
            : `Source ${catalog.metadata.commit.slice(0, 7)} · ${story.source.file}`}
        </span>
        <div>
          <button
            className="icon-button"
            aria-label="Previous story"
            disabled={position <= 0}
            onClick={() => onNavigate(-1)}
          >
            <CaretLeft size={19} />
          </button>
          <span>
            {position >= 0 ? `${position + 1} of ${total}` : "Shared story"}
          </span>
          <button
            className="icon-button"
            aria-label="Next story"
            disabled={position < 0 || position >= total - 1}
            onClick={() => onNavigate(1)}
          >
            <CaretRight size={19} />
          </button>
        </div>
      </div>
    </Modal>
  );
}

export default function Explorer({
  catalog,
  local,
}: {
  catalog: Catalog;
  local?: LocalEditing;
}) {
  const router = useRouter();
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [editing, setEditing] = useState<{ story?: Story } | null>(null);
  const [notice, setNotice] = useState("");
  const [opening, setOpening] = useState("");
  const [present, setPresent] = useState(false);
  const [info, setInfo] = useState<"source" | null>(null);
  const [mobileFilters, setMobileFilters] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);
  const filterToggleRef = useRef<HTMLButtonElement>(null);
  const [shareStatus, setShareStatus] = useState("Share view");
  const readerMap = Object.fromEntries(
    catalog.readers.map((reader) => [reader.key, reader]),
  );
  const names = Object.fromEntries(
    catalog.readers.map((reader) => [reader.key, reader.name]),
  );
  useEffect(() => {
    const sync = () => setFilters(readFilters(window.location.search));
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  useEffect(() => {
    if (!local) return;
    // Pick up changes made to the files outside the page, for example in a text editor.
    const refresh = () => router.refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [local, router]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (!mobileFilters) return;
    sidebarRef.current?.querySelector<HTMLButtonElement>(".nav-item")?.focus();
    function dismiss(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileFilters(false);
        filterToggleRef.current?.focus();
      }
    }
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [mobileFilters]);
  function update(patch: Partial<Filters>, replace = false) {
    const next = { ...filters, ...patch };
    setFilters(next);
    setShareStatus("Share view");
    if (mobileFilters) {
      setMobileFilters(false);
      filterToggleRef.current?.focus();
    }
    window.history[replace ? "replaceState" : "pushState"](
      null,
      "",
      `${window.location.pathname}${filterQuery(next)}`,
    );
  }
  function reset() {
    update(emptyFilters);
  }
  const filtered = filterStories(catalog.stories, filters, names);
  const selected = catalog.stories.find((story) => story.id === filters.story);
  // A story just saved opens once the refreshed files contain it.
  const waiting = !!opening && opening === filters.story && !selected;
  useEffect(() => {
    if (opening && catalog.stories.some((story) => story.id === opening))
      setOpening("");
  }, [opening, catalog]);
  const reviewCount = catalog.stories.filter(
    (story) => story.status === "current" && story.importance === "primary",
  ).length;
  const reviewActive =
    filters.status.length === 1 &&
    filters.status[0] === "current" &&
    filters.importance.length === 1 &&
    filters.importance[0] === "primary";
  const hasFilters = !!(
    filters.reader ||
    filters.domain ||
    filters.status.length ||
    filters.need.length ||
    filters.importance.length ||
    filters.q
  );
  const selectedReader = readerMap[filters.reader];
  async function share() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setShareStatus("Link copied");
    } catch {
      setShareStatus("Copy address bar link");
    }
  }

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to stories
      </a>
      <header className="app-header">
        <div className="header-brand">
          <button
            ref={filterToggleRef}
            className="button secondary mobile-toggle"
            aria-label={mobileFilters ? "Close filters" : "Open filters"}
            aria-expanded={mobileFilters}
            aria-controls="explorer-navigation"
            onClick={() => setMobileFilters(!mobileFilters)}
          >
            <SlidersHorizontal size={18} />
          </button>
          <a href="https://chap-sandbox.dhis2.org/" className="chap-home">
            <img
              className="chap-mark"
              src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/chap-icon.svg`}
              alt=""
              width={36}
              height={28}
            />
            <strong>Chap</strong>
          </a>
          <span className="app-title">User stories</span>
        </div>
        {local && (
          <div className="local-badge" title={local.dir}>
            <PencilSimple size={16} />
            <span>
              Editing local files
              <small>
                {local.dir.split("/").slice(-2).join("/")}
                {local.changed.length > 0 &&
                  ` · ${local.changed.length} changed: ${local.changed.join(", ")}`}
              </small>
            </span>
          </div>
        )}
        <span className="local-notice" role="status">
          {notice}
        </span>
      </header>
      <aside
        ref={sidebarRef}
        id="explorer-navigation"
        className={`sidebar ${mobileFilters ? "mobile-open" : ""}`}
        aria-label="Explore stories"
      >
        <button
          className="mobile-close icon-button"
          onClick={() => {
            setMobileFilters(false);
            filterToggleRef.current?.focus();
          }}
          aria-label="Close filters"
        >
          <X size={22} />
        </button>
        <div className="sidebar-section">
          <span className="nav-caption">User stories</span>
          <button
            className={`nav-item ${!hasFilters && filters.view === "stories" ? "active" : ""}`}
            onClick={reset}
          >
            <BookOpen size={20} />
            All stories<span className="count">{catalog.stories.length}</span>
          </button>
          <button
            className={`nav-item ${reviewActive ? "active" : ""}`}
            onClick={() =>
              update({
                ...emptyFilters,
                status: ["current"],
                importance: ["primary"],
              })
            }
          >
            <CheckSquare size={20} />
            Docs review scope<span className="count">{reviewCount}</span>
          </button>
          <button
            className={`nav-item ${filters.view === "map" ? "active" : ""}`}
            onClick={() => update({ view: "map", story: "" })}
          >
            <UsersThree size={20} />
            Reader map
          </button>
        </div>
        <div className="sidebar-section">
          <span className="nav-caption">Domain</span>
          {Object.entries(domains).map(([key, label]) => (
            <button
              key={key}
              className={`nav-item ${filters.domain === key ? "active" : ""}`}
              onClick={() =>
                update({ domain: filters.domain === key ? "" : key, story: "" })
              }
            >
              {label}
              <span className="count">
                {catalog.stories.filter((story) => story.domain === key).length}
              </span>
            </button>
          ))}
        </div>
        <div className="sidebar-section reader-nav">
          <span className="nav-caption">Reader</span>
          {catalog.readers.map((reader) => (
            <button
              key={reader.key}
              className={`nav-item ${filters.reader === reader.key ? "active" : ""}`}
              onClick={() =>
                update({
                  reader: filters.reader === reader.key ? "" : reader.key,
                  story: "",
                })
              }
            >
              <span className="reader-name">{reader.name}</span>
              <span className="count">
                {
                  catalog.stories.filter((story) => story.reader === reader.key)
                    .length
                }
              </span>
            </button>
          ))}
        </div>
        <div className="sidebar-bottom">
          <a href={repo} target="_blank" rel="noreferrer">
            Source repository <ArrowSquareOut size={14} />
          </a>
          <button onClick={() => setInfo("source")}>About these stories</button>
        </div>
      </aside>
      <div className="workspace">
        <main id="main-content">
          <section className="page-intro">
            <div>
              <h1>User stories</h1>
              <p>
                Browse the goals and needs of people using Chap and the climate
                data tools.
              </p>
            </div>
            <div className="page-actions">
              {local && (
                <button
                  className="button secondary"
                  onClick={() => setEditing({})}
                >
                  <Plus size={16} />
                  New story
                </button>
              )}
              <button className="button secondary" onClick={share}>
                <LinkSimple size={16} />
                {shareStatus}
              </button>
              <button
                className="button primary"
                disabled={!filtered.length}
                onClick={() => {
                  setPresent(true);
                  update({ story: filtered[0].id });
                }}
              >
                <Presentation size={18} />
                Present stories
              </button>
            </div>
          </section>
          <div className="view-bar">
            <div className="view-tabs" aria-label="Display">
              <button
                className={filters.view === "stories" ? "selected" : ""}
                aria-pressed={filters.view === "stories"}
                onClick={() => update({ view: "stories" })}
              >
                <SquaresFour size={19} />
                Stories
              </button>
              <button
                className={filters.view === "map" ? "selected" : ""}
                aria-pressed={filters.view === "map"}
                onClick={() => update({ view: "map" })}
              >
                <UsersThree size={19} />
                Reader map
              </button>
            </div>
          </div>
          <section className="filters" aria-label="Story filters">
            <label className="search-field">
              <span className="field-label">Search</span>
              <span className="search">
                <MagnifyingGlass size={21} />
                <input
                  aria-label="Search stories"
                  placeholder="Search goals, readers, outcomes…"
                  value={filters.q}
                  onChange={(event) =>
                    update({ q: event.target.value, story: "" }, true)
                  }
                />
                {filters.q && (
                  <button
                    className="icon-button"
                    aria-label="Clear search"
                    onClick={() => update({ q: "" })}
                  >
                    <X size={16} />
                  </button>
                )}
              </span>
            </label>
            <div className="select-filters">
              {(["status", "need", "importance"] as const).map((key) => (
                <FilterMultiSelect
                  key={key}
                  label={key[0].toUpperCase() + key.slice(1)}
                  selected={filters[key]}
                  options={(key === "status"
                    ? ["current", "planned", "proposed"]
                    : key === "need"
                      ? ["observed", "plausible"]
                      : ["primary", "secondary"]
                  ).map((value) => ({
                    value,
                    label: value[0].toUpperCase() + value.slice(1),
                  }))}
                  onChange={(values) => update({ [key]: values, story: "" })}
                />
              ))}
            </div>
          </section>
          {reviewActive && (
            <div className="scope-notice">
              <CheckSquare size={20} />
              <span>
                <strong>Documentation review scope</strong> · Primary + current
                stories. These still need to be walked through the docs; this is
                not a coverage score.
              </span>
            </div>
          )}
          {selectedReader && (
            <div className="reader-context">
              <div>
                <h2>{selectedReader.name}</h2>
                <p>{selectedReader.description}</p>
              </div>
              <button
                className="icon-button"
                aria-label="Clear reader filter"
                onClick={() => update({ reader: "" })}
              >
                <X size={19} />
              </button>
            </div>
          )}
          <div className="results-heading">
            <h2 aria-live="polite">
              {filtered.length} {filtered.length === 1 ? "story" : "stories"}
              <span>{hasFilters ? ` of ${catalog.stories.length}` : ""}</span>
            </h2>
            <div>
              {filters.domain && (
                <button
                  className="filter-chip"
                  onClick={() => update({ domain: "" })}
                >
                  {domains[filters.domain as keyof typeof domains] ??
                    filters.domain}
                  <X size={13} />
                </button>
              )}
              {hasFilters && (
                <button className="reset-button" onClick={reset}>
                  Clear filters
                </button>
              )}
            </div>
          </div>
          {filtered.length === 0 ? (
            <div className="empty-state">
              <MagnifyingGlass size={35} />
              <h3>No matching stories</h3>
              <p>Try another search or broaden the filters.</p>
              <button className="button secondary" onClick={reset}>
                Clear filters
              </button>
            </div>
          ) : filters.view === "stories" ? (
            <StoryTable
              stories={filtered}
              readers={readerMap}
              onOpen={(story) => {
                setPresent(false);
                update({ story: story.id });
              }}
            />
          ) : (
            <div className="matrix-wrap">
              <table className="reader-matrix">
                <caption>
                  Story count by reader and domain. Select a count to explore
                  that intersection.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Reader</th>
                    {Object.entries(domains).map(([key, label]) => (
                      <th scope="col" key={key}>
                        {label}
                      </th>
                    ))}
                    <th scope="col">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {catalog.readers.map((reader) => {
                    const stories = filtered.filter(
                      (story) => story.reader === reader.key,
                    );
                    return (
                      <tr key={reader.key}>
                        <th scope="row">
                          <button
                            onClick={() =>
                              update({ reader: reader.key, view: "stories" })
                            }
                          >
                            {reader.name}
                          </button>
                        </th>
                        {Object.keys(domains).map((domain) => {
                          const count = stories.filter(
                            (story) => story.domain === domain,
                          ).length;
                          return (
                            <td key={domain}>
                              {count ? (
                                <button
                                  className={`matrix-cell intensity-${Math.min(count, 4)}`}
                                  aria-label={`${count} ${reader.name} stories in ${domains[domain as keyof typeof domains]}`}
                                  onClick={() =>
                                    update({
                                      reader: reader.key,
                                      domain,
                                      view: "stories",
                                    })
                                  }
                                >
                                  {count}
                                </button>
                              ) : (
                                <span className="matrix-zero">—</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="matrix-total">{stories.length}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="matrix-legend">
                <span>Fewer stories</span>
                {[1, 2, 3, 4].map((level) => (
                  <i key={level} className={`intensity-${level}`} />
                ))}
                <span>More stories</span>
              </div>
            </div>
          )}
          <footer className="page-footer">
            <span>
              Stories describe intended outcomes, not verified product
              capabilities.
            </span>
            <button onClick={() => setInfo("source")}>
              {local ? "Local files at " : "Source snapshot "}
              {catalog.metadata.commit.slice(0, 7)}
              <ArrowSquareOut size={13} />
            </button>
          </footer>
        </main>
      </div>
      {filters.story && !selected && !waiting && (
        <Modal
          label="Story not found"
          onClose={() => {
            setPresent(false);
            update({ story: "" });
          }}
        >
          <h2>
            {local
              ? "Story not in the local files"
              : "Story not in this snapshot"}
          </h2>
          <p>
            {local
              ? "It may have been deleted or moved. Check the YAML files."
              : "This link may refer to a newer or removed story. Check the source repository."}
          </p>
          <a href={repo}>Open user-stories repository</a>
        </Modal>
      )}
      {selected && !editing && (
        <StoryDetail
          key={selected.id}
          story={selected}
          reader={readerMap[selected.reader]}
          catalog={catalog}
          present={present}
          setPresent={setPresent}
          onClose={() => {
            setPresent(false);
            update({ story: "" });
          }}
          onNavigate={(offset) => {
            const next =
              filtered[
                filtered.findIndex((story) => story.id === selected.id) + offset
              ];
            if (next) update({ story: next.id });
          }}
          position={filtered.findIndex((story) => story.id === selected.id)}
          total={filtered.length}
          onEdit={
            local
              ? () => {
                  setPresent(false);
                  setEditing({ story: selected });
                }
              : undefined
          }
        />
      )}
      {local && editing && (
        <StoryEditor
          key={editing.story?.id ?? "new"}
          story={editing.story}
          readers={catalog.readers}
          defaults={{
            reader: filters.reader,
            domain: (filters.domain in domains
              ? filters.domain
              : "modeling") as Domain,
          }}
          primaryCount={
            catalog.stories.filter(
              (story) =>
                story.importance === "primary" &&
                story.id !== editing.story?.id,
            ).length
          }
          dir={local.dir}
          onClose={() => setEditing(null)}
          onSaved={(id, message) => {
            setEditing(null);
            setNotice(message);
            if (id) setOpening(id);
            update({ story: id ?? "" });
            router.refresh();
          }}
        />
      )}
      {info === "source" && (
        <Modal label="About this source" onClose={() => setInfo(null)}>
          <div className="modal-symbol">
            <GithubLogo size={28} />
          </div>
          <h2>About these stories</h2>
          <p>
            The explorer reads the YAML in{" "}
            <strong>dhis2-chap/user-stories</strong>. The original files stay
            there; this app is a separate viewer.
          </p>
          <dl className="source-details">
            <dt>Snapshot</dt>
            <dd>
              <a
                href={`${repo}/commit/${catalog.metadata.commit}`}
                target="_blank"
                rel="noreferrer"
              >
                {catalog.metadata.commit.slice(0, 12)}
              </a>
            </dd>
            <dt>Fetched</dt>
            <dd>
              {new Date(catalog.metadata.fetchedAt).toISOString().slice(0, 10)}
            </dd>
            <dt>Content</dt>
            <dd>
              {catalog.stories.length} stories · {catalog.readers.length}{" "}
              readers
            </dd>
          </dl>
          <p className="muted">
            {local
              ? `These stories are read from ${local.dir} on every load. Saving a story writes to its YAML file there; commit and push with git as usual.`
              : "Changes appear after the next data sync and build. “Edit on GitHub” opens the original file using your GitHub access."}
          </p>
          <div className="reading-guide">
            <h3>How to read the labels</h3>
            <p>
              <strong>Current / planned / proposed</strong> describes intended
              support.
            </p>
            <p>
              <strong>Observed / plausible</strong> separates evidence from an
              assumption.
            </p>
            <p>
              <strong>Primary / secondary</strong> describes importance.
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
}
