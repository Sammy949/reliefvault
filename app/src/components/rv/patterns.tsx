"use client";

import type { ComponentType, ReactNode, SVGProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Composition patterns shared with the developer's other apps (dlaxpress,
 * GrowALE): an airy stat strip with dividers instead of boxes, filter tabs
 * that carry counts, a search pill on the same row, and tables with a
 * rounded tinted header row and two-line cells.
 */

type Glyph = ComponentType<SVGProps<SVGSVGElement>>;

export function StatStrip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("mt-2 mb-10 grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-3 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none lg:gap-x-0 lg:divide-x lg:divide-[var(--rule)]", className)}>
      {children}
    </div>
  );
}

/** Icon + label, a big number, a quiet caption. A filled accent marks a tile with something live in it. */
export function Stat({
  icon: Icon,
  label,
  value,
  hint,
  onClick,
  live,
}: {
  icon: Glyph;
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  onClick?: () => void;
  live?: boolean;
}) {
  const body = (
    <>
      <span className="flex items-center gap-1.5 text-[13px] text-[var(--ink-soft)]">
        <Icon className={cn("size-4 flex-none", live ? "text-[var(--forest)]" : "text-[var(--ink-soft)]")} />
        {label}
      </span>
      <span className="mt-2.5 block truncate text-[28px] leading-none font-semibold tracking-[-0.02em] tabular-nums text-[var(--ink)]">{value}</span>
      {hint && <span className="mt-2 block truncate text-[12px] text-[var(--ink-soft)]">{hint}</span>}
    </>
  );
  const box = "min-w-0 text-left lg:px-6 lg:first:pl-0";
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(box, "group flex cursor-pointer items-start")}>
      <span className="-m-2 block w-full rounded-xl p-2 transition-colors group-hover:bg-[var(--sheet)]">{body}</span>
    </button>
  ) : (
    <div className={box}>{body}</div>
  );
}

export type TabItem<T extends string> = { value: T; label: string; count?: number };

/** Underlined tabs with counts. Empty filters hide unless selected, so the row stays honest. */
export function FilterTabs<T extends string>({
  items,
  value,
  onChange,
  label,
  className,
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  const shown = items.filter((i, idx) => idx === 0 || i.value === value || i.count === undefined || i.count > 0);
  return (
    <div role="tablist" aria-label={label} className={cn("flex gap-6 overflow-x-auto border-b border-[var(--rule)] [scrollbar-width:none]", className)}>
      {shown.map((item) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(item.value)}
            className={cn(
              "relative -mb-px flex shrink-0 items-center gap-1.5 pb-2.5 text-[13px] font-medium whitespace-nowrap transition-colors outline-none focus-visible:text-[var(--ink)]",
              "after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:rounded-full after:transition-colors",
              selected ? "text-[var(--ink)] after:bg-[var(--ink)]" : "text-[var(--ink-soft)] after:bg-transparent hover:text-[var(--ink)]",
            )}
          >
            {item.label}
            {item.count !== undefined && <span className={cn("text-[12px] tabular-nums", selected ? "text-[var(--ink-soft)]" : "opacity-70")}>{item.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

function SearchMark() {
  return (
    <svg viewBox="0 0 16 16" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[var(--ink-soft)]" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true">
      <circle cx="7" cy="7" r="4.25" />
      <path d="m10.2 10.2 3.3 3.3" />
    </svg>
  );
}

export function SearchPill({ value, onChange, label, placeholder = "Search…", className }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string; className?: string }) {
  return (
    <label className={cn("relative block sm:w-64", className)}>
      <span className="sr-only">{label}</span>
      <SearchMark />
      <input
        type="search"
        name="search"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-9 w-full rounded-full bg-[var(--sheet)] pr-3 pl-9 text-[13px] outline-none transition-shadow placeholder:text-[var(--ink-soft)] focus-visible:ring-2 focus-visible:ring-[var(--forest)]/50"
      />
    </label>
  );
}

/** Tabs on the left, search on the right, one row; stacks on phones. */
export function FilterRow({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">{children}</div>;
}

/** Table header row: a rounded, tinted band. Put on <tr> inside <thead>. */
export const theadRow =
  "text-[13px] text-[var(--ink-soft)] [&>th]:h-10 [&>th]:bg-[var(--sheet)] [&>th]:px-3 [&>th]:text-left [&>th]:font-normal [&>th:first-child]:rounded-l-xl [&>th:first-child]:pl-4 [&>th:last-child]:rounded-r-xl [&>th:last-child]:pr-4";

/** Body row: hairline under each row, soft hover, comfortable padding. Put on <tr> inside <tbody>. */
export const tbodyRow =
  "transition-colors hover:bg-[var(--sheet)]/55 [&>td]:border-b [&>td]:border-[var(--rule)] last:[&>td]:border-0 [&>td]:px-3 [&>td]:py-3 [&>td]:align-middle [&>td:first-child]:pl-4 [&>td:last-child]:pr-4";

export function Cell2({ top, sub, className }: { top: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="truncate text-[14px] text-[var(--ink)]">{top}</div>
      {sub && <div className="mt-0.5 truncate text-[12px] text-[var(--ink-soft)]">{sub}</div>}
    </div>
  );
}

/** The palette opener that sits at the end of every page's header row. */
export function JumpPill() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event("rv:palette"))}
      className="hidden h-9 items-center gap-2 rounded-full bg-[var(--sheet)] pr-1.5 pl-3 text-[13px] text-[var(--ink-soft)] transition-colors hover:text-[var(--ink)] md:flex"
    >
      <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true">
        <circle cx="7" cy="7" r="4.25" />
        <path d="m10.2 10.2 3.3 3.3" />
      </svg>
      Go to or act as
      <kbd className="rounded-full bg-[var(--paper)] px-2 py-0.5 font-sans text-[11px] text-[var(--ink)]">Ctrl&nbsp;K</kbd>
    </button>
  );
}

/** Page header: title and a one-line subtitle on the left; the page's actions, then the jump pill, on the right. */
export function PageTop({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-7 flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-[22px] leading-tight font-semibold tracking-[-0.01em] text-[var(--ink)]">{title}</h1>
        {sub && <p className="mt-1 text-[14px] text-[var(--ink-soft)]">{sub}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {children}
        <JumpPill />
      </div>
    </header>
  );
}
