"use client";

// Loaded only by `pnpm editor`: the form that writes a story to the local YAML.
import { useId, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  FloppyDisk,
  Plus,
  Trash,
  WarningCircle,
} from "@phosphor-icons/react";
import { storyInputSchema } from "@/data/catalog";
import type {
  Domain,
  Reader,
  Story,
  StoryImportance,
  StoryNeed,
  StoryStatus,
} from "@/data/types";
import { domains } from "@/lib/explorer";
import { Modal } from "./modal";
import styles from "./story-editor.module.css";

const MAX_PRIMARY = 20;
const ENDPOINT = "/api/local/stories";

const choices = {
  status: {
    current: "We mean to support it today.",
    planned: "We think we will support it.",
    proposed: "The author is unsure and wants someone else to look at it.",
  },
  need: {
    plausible: "We believe someone needs it.",
    observed: "We have seen someone who needs it; say what in notes.",
  },
  importance: {
    secondary: "A small group of users, or a side path.",
    primary: "One of the few stories that matter most.",
  },
} as const;

interface Draft {
  id: string;
  domain: Domain;
  reader: string;
  goal: string;
  why: string;
  context: string;
  status: StoryStatus;
  need: StoryNeed;
  importance: StoryImportance;
  starts_at: { place: string; path: string }[];
  done_when: string[];
  jira: string;
  notes: string;
}

function toDraft(
  story: Story | undefined,
  defaults: { reader: string; domain: Domain },
): Draft {
  return {
    id: story?.id ?? "",
    domain: story?.domain ?? defaults.domain,
    reader: story?.reader ?? defaults.reader,
    goal: story?.goal ?? "",
    why: story?.why ?? "",
    context: story?.context ?? "",
    status: story?.status ?? "planned",
    need: story?.need ?? "plausible",
    importance: story?.importance ?? "secondary",
    starts_at: (story?.starts_at ?? []).map((start) =>
      "url" in start
        ? { place: start.url, path: "" }
        : { place: start.repo, path: start.path ?? "" },
    ),
    done_when: story?.done_when ?? [],
    jira: (story?.jira ?? []).join(", "),
    notes: story?.notes ?? "",
  };
}

/** The story as it goes into the file: empty fields and defaults left out, as upstream editor.py does. */
function fromDraft(draft: Draft): Record<string, unknown> {
  const text = (value: string) => value.trim() || undefined;
  const startsAt = draft.starts_at
    .filter((start) => start.place.trim() || start.path.trim())
    .map((start) =>
      /^[a-z]+:\/\//i.test(start.place.trim())
        ? { url: start.place.trim() }
        : {
            repo: start.place.trim(),
            ...(start.path.trim() ? { path: start.path.trim() } : {}),
          },
    );
  const doneWhen = draft.done_when.map((item) => item.trim()).filter(Boolean);
  const jira = draft.jira.split(/[\s,]+/).filter(Boolean);
  const story: Record<string, unknown> = {
    id: draft.id.trim(),
    reader: draft.reader,
    goal: text(draft.goal),
    why: text(draft.why),
    context: text(draft.context),
    status: draft.status,
    need: draft.need === "plausible" ? undefined : draft.need,
    importance: draft.importance === "secondary" ? undefined : draft.importance,
    starts_at: startsAt.length ? startsAt : undefined,
    done_when: doneWhen.length ? doneWhen : undefined,
    jira: jira.length ? jira : undefined,
    notes: text(draft.notes),
  };
  return Object.fromEntries(
    Object.entries(story).filter(
      ([, value]) => value !== undefined && value !== "",
    ),
  );
}

/** Problems the server would refuse, keyed by field; "" holds those for the whole story. */
function check(
  story: Record<string, unknown>,
  readers: Reader[],
): Record<string, string[]> {
  const found: Record<string, string[]> = {};
  const add = (field: string, message: string) =>
    (found[field] ??= []).push(message);
  const result = storyInputSchema.safeParse(story);
  if (!result.success) {
    for (const issue of result.error.issues) {
      const field = String(issue.path[0] ?? "");
      const message =
        issue.code === "invalid_type" && issue.input === undefined
          ? "Required"
          : issue.message;
      add(
        field,
        issue.path.length > 1
          ? `${issue.path
              .slice(1)
              .map((part) =>
                typeof part === "number" ? `#${part + 1}` : String(part),
              )
              .join(" ")}: ${message}`
          : message,
      );
    }
  }
  if (
    typeof story.reader === "string" &&
    story.reader &&
    !readers.some((reader) => reader.key === story.reader)
  ) {
    add("reader", "Not a reader in readers.yaml");
  }
  return found;
}

function Errors({ messages }: { messages?: string[] }) {
  if (!messages?.length) return null;
  return (
    <span className={styles.fieldErrors}>
      {messages.map((message) => (
        <span key={message}>{message}</span>
      ))}
    </span>
  );
}

function Choice<K extends keyof typeof choices>({
  name,
  value,
  onChange,
}: {
  name: K;
  value: keyof (typeof choices)[K];
  onChange: (value: keyof (typeof choices)[K]) => void;
}) {
  const options = choices[name] as Record<string, string>;
  return (
    <fieldset className={styles.choice}>
      <legend className="field-label">
        {name[0].toUpperCase() + name.slice(1)}
      </legend>
      <div className={styles.segments}>
        {Object.keys(options).map((option) => (
          <label
            key={option}
            className={value === option ? styles.selected : undefined}
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option as keyof (typeof choices)[K])}
            />
            {option}
          </label>
        ))}
      </div>
      <p className={styles.help}>{options[value as string]}</p>
    </fieldset>
  );
}

export default function StoryEditor({
  story,
  readers,
  defaults,
  primaryCount,
  dir,
  onClose,
  onSaved,
}: {
  /** The story to change; absent for a new story. */
  story?: Story;
  readers: Reader[];
  defaults: { reader: string; domain: Domain };
  /** Primary stories in the files, not counting this one. */
  primaryCount: number;
  dir: string;
  onClose: () => void;
  onSaved: (id: string | null, message: string) => void;
}) {
  const formId = useId();
  const [initial] = useState(() => toDraft(story, defaults));
  const [draft, setDraft] = useState(initial);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const output = useMemo(() => fromDraft(draft), [draft]);
  const problems = useMemo(() => check(output, readers), [output, readers]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const shown = attempted ? problems : {};
  const file = `${draft.domain}.yaml`;
  const base = story
    ? Object.fromEntries(
        Object.entries(story).filter(
          ([key]) => key !== "domain" && key !== "source",
        ),
      )
    : undefined;

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setServerErrors([]);
  }
  function close() {
    if (
      !dirty ||
      window.confirm("Leave this story without saving the changes?")
    )
      onClose();
  }
  async function send(body: unknown): Promise<boolean> {
    setBusy(true);
    setServerErrors([]);
    try {
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = (await response.json().catch(() => null)) as {
        errors?: string[];
      } | null;
      if (!response.ok) {
        setServerErrors(
          result?.errors ?? [`The local server answered ${response.status}.`],
        );
        return false;
      }
      return true;
    } catch {
      setServerErrors([
        "The local server did not answer. Is `pnpm editor` still running?",
      ]);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setAttempted(true);
    if (Object.keys(problems).length) {
      document.getElementById(`${formId}-problems`)?.focus();
      return;
    }
    const saved = await send({
      action: "save",
      file,
      originalId: story?.id,
      base,
      story: output,
    });
    if (saved) onSaved(String(output.id), `Saved ${output.id} to ${file}.`);
  }
  async function remove() {
    if (
      !story ||
      !window.confirm(`Delete ${story.id}? Its id cannot be used again.`)
    )
      return;
    if (await send({ action: "delete", id: story.id, base })) {
      onSaved(null, `Deleted ${story.id} from ${story.source.file}.`);
    }
  }

  const problemCount = Object.values(problems).flat().length;
  const primaryAfter = primaryCount + (draft.importance === "primary" ? 1 : 0);
  return (
    <Modal
      label={story ? `Edit story ${story.id}` : "New story"}
      onClose={close}
      wide
    >
      <form className={styles.form} onSubmit={save} noValidate>
        <div className="detail-eyebrow">
          <span className={`domain-label domain-${draft.domain}`}>
            {domains[draft.domain]}
          </span>
          <span>Writes to {file}</span>
        </div>
        <h2>{story ? "Edit story" : "New story"}</h2>

        <div className={styles.row}>
          <label className={styles.field}>
            <span className="field-label">Id</span>
            <input
              className={styles.mono}
              value={draft.id}
              readOnly={!!story}
              onChange={(event) => set("id", event.target.value)}
              placeholder="reader-does-something"
              aria-describedby={`${formId}-id-help`}
              aria-invalid={!!shown.id}
              autoFocus={!story}
            />
            <span className={styles.help} id={`${formId}-id-help`}>
              {story
                ? "Tools refer to a story by its id. To rename, add a new story and delete this one."
                : "kebab-case, unique, never used before."}
            </span>
            <Errors messages={shown.id} />
          </label>
          <label className={styles.field}>
            <span className="field-label">File</span>
            <select
              value={draft.domain}
              onChange={(event) => set("domain", event.target.value as Domain)}
            >
              {(Object.keys(domains) as Domain[]).map((domain) => (
                <option key={domain} value={domain}>
                  {domain}.yaml · {domains[domain]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className={styles.field}>
          <span className="field-label">Reader</span>
          <select
            value={draft.reader}
            onChange={(event) => set("reader", event.target.value)}
            aria-invalid={!!shown.reader}
          >
            {!draft.reader && <option value="">Choose a reader</option>}
            {readers.map((reader) => (
              <option key={reader.key} value={reader.key}>
                {reader.name}
              </option>
            ))}
          </select>
          <Errors messages={shown.reader} />
        </label>

        <label className={styles.field}>
          <span className="field-label">Goal</span>
          <span className={styles.prefixed}>
            <span aria-hidden>I want to</span>
            <textarea
              rows={2}
              value={draft.goal}
              onChange={(event) => set("goal", event.target.value)}
              placeholder="get a first model running and evaluated"
              aria-invalid={!!shown.goal}
              autoFocus={!!story}
            />
          </span>
          <span className={styles.help}>
            One sentence. Split a story that needs more than one goal.
          </span>
          <Errors messages={shown.goal} />
        </label>

        <div className={styles.row}>
          <label className={styles.field}>
            <span className="field-label">Why (optional)</span>
            <textarea
              rows={2}
              value={draft.why}
              onChange={(event) => set("why", event.target.value)}
            />
            <span className={styles.help}>
              What the reader gets from reaching the goal.
            </span>
            <Errors messages={shown.why} />
          </label>
          <label className={styles.field}>
            <span className="field-label">Context (optional)</span>
            <textarea
              rows={2}
              value={draft.context}
              onChange={(event) => set("context", event.target.value)}
            />
            <span className={styles.help}>
              What the reader already has and knows when they start.
            </span>
            <Errors messages={shown.context} />
          </label>
        </div>

        <div className={styles.choices}>
          <Choice
            name="status"
            value={draft.status}
            onChange={(value) => set("status", value)}
          />
          <Choice
            name="need"
            value={draft.need}
            onChange={(value) => set("need", value)}
          />
          <Choice
            name="importance"
            value={draft.importance}
            onChange={(value) => set("importance", value)}
          />
        </div>
        {draft.importance === "primary" && primaryAfter > MAX_PRIMARY && (
          <p className={styles.note}>
            This makes {primaryAfter} primary stories; the team aims for at most{" "}
            {MAX_PRIMARY}.
          </p>
        )}

        <fieldset className={styles.list}>
          <legend className="field-label">Done when</legend>
          <p className={styles.help}>
            Outcomes someone can check, not steps.
            {draft.status === "current" &&
              draft.importance === "primary" &&
              " Required for a primary, current story."}
          </p>
          {draft.done_when.map((outcome, index) => (
            <div className={styles.item} key={index}>
              <span className="outcome-number">{index + 1}</span>
              <textarea
                rows={2}
                value={outcome}
                aria-label={`Outcome ${index + 1}`}
                onChange={(event) =>
                  set(
                    "done_when",
                    draft.done_when.map((item, i) =>
                      i === index ? event.target.value : item,
                    ),
                  )
                }
              />
              <span className={styles.itemActions}>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Move outcome ${index + 1} up`}
                  disabled={index === 0}
                  onClick={() => {
                    const next = [...draft.done_when];
                    [next[index - 1], next[index]] = [
                      next[index],
                      next[index - 1],
                    ];
                    set("done_when", next);
                  }}
                >
                  <ArrowUp size={16} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Move outcome ${index + 1} down`}
                  disabled={index === draft.done_when.length - 1}
                  onClick={() => {
                    const next = [...draft.done_when];
                    [next[index + 1], next[index]] = [
                      next[index],
                      next[index + 1],
                    ];
                    set("done_when", next);
                  }}
                >
                  <ArrowDown size={16} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove outcome ${index + 1}`}
                  onClick={() =>
                    set(
                      "done_when",
                      draft.done_when.filter((_, i) => i !== index),
                    )
                  }
                >
                  <Trash size={16} />
                </button>
              </span>
            </div>
          ))}
          <button
            type="button"
            className="button text"
            onClick={() => set("done_when", [...draft.done_when, ""])}
          >
            <Plus size={16} />
            Add outcome
          </button>
          <Errors messages={shown.done_when} />
        </fieldset>

        <fieldset className={styles.list}>
          <legend className="field-label">Where the reader starts</legend>
          <p className={styles.help}>
            A place the reader finds on their own: the docs front page
            (https://chap.dhis2.org) or a repo as org/name. A path in the repo
            is rarely needed.
          </p>
          {draft.starts_at.map((start, index) => (
            <div className={styles.item} key={index}>
              <input
                value={start.place}
                placeholder="https://chap.dhis2.org or dhis2-chap/chap-core"
                aria-label={`Starting point ${index + 1}: web address or repository`}
                onChange={(event) =>
                  set(
                    "starts_at",
                    draft.starts_at.map((item, i) =>
                      i === index
                        ? { ...item, place: event.target.value }
                        : item,
                    ),
                  )
                }
              />
              <input
                value={start.path}
                placeholder="path in the repo (optional)"
                aria-label={`Starting point ${index + 1}: path in the repository`}
                disabled={/^[a-z]+:\/\//i.test(start.place.trim())}
                onChange={(event) =>
                  set(
                    "starts_at",
                    draft.starts_at.map((item, i) =>
                      i === index
                        ? { ...item, path: event.target.value }
                        : item,
                    ),
                  )
                }
              />
              <span className={styles.itemActions}>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove starting point ${index + 1}`}
                  onClick={() =>
                    set(
                      "starts_at",
                      draft.starts_at.filter((_, i) => i !== index),
                    )
                  }
                >
                  <Trash size={16} />
                </button>
              </span>
            </div>
          ))}
          <button
            type="button"
            className="button text"
            onClick={() =>
              set("starts_at", [...draft.starts_at, { place: "", path: "" }])
            }
          >
            <Plus size={16} />
            Add starting point
          </button>
          <Errors messages={shown.starts_at} />
        </fieldset>

        <div className={styles.row}>
          <label className={styles.field}>
            <span className="field-label">Jira (optional)</span>
            <input
              className={styles.mono}
              value={draft.jira}
              onChange={(event) => set("jira", event.target.value)}
              placeholder="CLIM-374, CLIM-1298"
            />
            <Errors messages={shown.jira} />
          </label>
          <span />
        </div>

        <label className={styles.field}>
          <span className="field-label">
            Notes
            {draft.status === "proposed" || draft.need === "observed"
              ? ""
              : " (optional)"}
          </span>
          <textarea
            rows={3}
            value={draft.notes}
            onChange={(event) => set("notes", event.target.value)}
          />
          <span className={styles.help}>
            {draft.status === "proposed"
              ? "Required for a proposed story: who asked for it and what you are unsure about."
              : draft.need === "observed"
                ? "Required for an observed need: what was seen."
                : "Context for the team. No names of people; the repo is public."}
          </span>
          <Errors messages={shown.notes} />
        </label>

        {(serverErrors.length > 0 || (attempted && problemCount > 0)) && (
          <div
            className={styles.problems}
            id={`${formId}-problems`}
            tabIndex={-1}
            role="alert"
          >
            <WarningCircle size={20} />
            <div>
              <strong>
                {serverErrors.length
                  ? "Not saved"
                  : `Fix ${problemCount} ${problemCount === 1 ? "problem" : "problems"} before saving`}
              </strong>
              <ul>
                {(serverErrors.length
                  ? serverErrors
                  : Object.entries(problems).flatMap(([field, messages]) =>
                      messages.map((message) =>
                        field ? `${field}: ${message}` : message,
                      ),
                    )
                ).map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <div className="detail-actions">
          <button type="submit" className="button primary" disabled={busy}>
            <FloppyDisk size={18} />
            {busy ? "Saving…" : "Save to YAML"}
          </button>
          <button
            type="button"
            className="button secondary"
            onClick={close}
            disabled={busy}
          >
            Cancel
          </button>
          {story && (
            <button
              type="button"
              className={`button secondary ${styles.danger}`}
              onClick={remove}
              disabled={busy}
            >
              <Trash size={17} />
              Delete story
            </button>
          )}
        </div>
        <p className={styles.footer}>
          Saving rewrites only this story in {dir}/{file}. Commit and push with
          git as usual.
        </p>
      </form>
    </Modal>
  );
}
