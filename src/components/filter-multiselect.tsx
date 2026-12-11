"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CaretDown, X } from "@phosphor-icons/react";
import styles from "./filter-multiselect.module.css";

type Option = { value: string; label: string };

/** Modeling App's compact DHIS2 selection pattern, without its React 18 runtime. */
export function FilterMultiSelect({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: Option[];
  selected: string[];
  onChange: (values: string[]) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const labels = options
    .filter(({ value }) => selected.includes(value))
    .map(({ label }) => label);
  const summary =
    labels.length > 1 ? `${labels.length} selected` : (labels[0] ?? "All");

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  function openOptions() {
    setOpen(true);
    requestAnimationFrame(() =>
      panel.current?.querySelector<HTMLInputElement>("input")?.focus(),
    );
  }

  return (
    <div
      ref={root}
      className={styles.field}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <label
        id={`${id}-label`}
        className="field-label"
        htmlFor={`${id}-trigger`}
      >
        {label}
      </label>
      <div className={`${styles.control} ${open ? styles.open : ""}`}>
        <button
          ref={trigger}
          id={`${id}-trigger`}
          type="button"
          className={styles.trigger}
          aria-expanded={open}
          aria-controls={open ? `${id}-options` : undefined}
          aria-label={`${label}: ${labels.join(", ") || "All"}`}
          title={labels.join(", ") || `All ${label.toLowerCase()} values`}
          onClick={() => setOpen(!open)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              openOptions();
            }
          }}
        >
          <span className={labels.length === 1 ? styles.chip : styles.summary}>
            {summary}
          </span>
          <CaretDown size={16} aria-hidden="true" />
        </button>
        {labels.length === 1 && (
          <button
            type="button"
            className={styles.remove}
            aria-label={`Remove ${labels[0]} ${label.toLowerCase()} filter`}
            onClick={() => {
              onChange([]);
              trigger.current?.focus();
            }}
          >
            <X size={12} aria-hidden="true" />
          </button>
        )}
      </div>
      {open && (
        <div
          ref={panel}
          id={`${id}-options`}
          className={styles.panel}
          role="group"
          aria-labelledby={`${id}-label`}
          onKeyDown={(event) => {
            if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key))
              return;
            const controls = Array.from(
              event.currentTarget.querySelectorAll<
                HTMLInputElement | HTMLButtonElement
              >("input:not(:disabled), button:not(:disabled)"),
            );
            const index = controls.indexOf(
              document.activeElement as HTMLInputElement,
            );
            const next =
              event.key === "Home"
                ? 0
                : event.key === "End"
                  ? controls.length - 1
                  : (index +
                      (event.key === "ArrowDown" ? 1 : -1) +
                      controls.length) %
                    controls.length;
            event.preventDefault();
            controls[next]?.focus();
          }}
        >
          {options.map((option) => (
            <label
              key={option.value}
              className={`${styles.option} ${selected.includes(option.value) ? styles.selected : ""}`}
            >
              <input
                type="checkbox"
                checked={selected.includes(option.value)}
                onChange={() =>
                  onChange(
                    selected.includes(option.value)
                      ? selected.filter((value) => value !== option.value)
                      : options
                          .filter(
                            ({ value }) =>
                              selected.includes(value) ||
                              value === option.value,
                          )
                          .map(({ value }) => value),
                  )
                }
              />
              <span>{option.label}</span>
            </label>
          ))}
          <div className={styles.actions}>
            <button
              type="button"
              disabled={!selected.length}
              onClick={() => {
                onChange([]);
                trigger.current?.focus();
                setOpen(false);
              }}
            >
              Clear
            </button>
            <span>Choose one or more</span>
          </div>
        </div>
      )}
    </div>
  );
}
