"use client";

import Link from "next/link";
import { forwardRef, useEffect, useRef, type ComponentType, type ReactNode } from "react";
import { CaretUpDown, Check, X, type IconProps } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

/* Pieces shared by the phone apps (vendor counter and recipient pass). */

export type Tone = "ok" | "neutral" | "bad" | "done";
const DOT: Record<Tone, string> = {
  ok: "bg-[var(--forest)]",
  neutral: "bg-[var(--ink-soft)]/55",
  bad: "bg-[var(--brick)]",
  done: "bg-[var(--ink-faint)]/45",
};

export function Dot({ tone, className }: { tone: Tone; className?: string }) {
  return <span aria-hidden="true" className={cn("size-1.5 flex-none rounded-full", DOT[tone], className)} />;
}

export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className="inline-flex h-6 flex-none items-center gap-1.5 rounded-full bg-[var(--paper)] pr-2.5 pl-2 text-[12px] font-medium whitespace-nowrap">
      <Dot tone={tone} />
      {children}
    </span>
  );
}

/**
 * A layer over the app. `fixed` lands on the viewport on phones; on desktop
 * the phone frame's transform makes the device its containing block, so the
 * inset and radius fit it to the screen inside the bezel.
 */
export const PHONE_OVERLAY = "fixed inset-0 z-40 overflow-hidden overscroll-contain md:[.phone-screen_&]:inset-[15px] md:[.phone-screen_&]:rounded-[55px]";

export function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
}

export const SwitchButton = forwardRef<HTMLButtonElement, { open: boolean; onClick: () => void }>(function SwitchButton({ open, onClick }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      aria-expanded={open}
      className="inline-flex h-10 flex-none items-center gap-1.5 rounded-full bg-[var(--sheet)] pr-3 pl-3.5 text-[13px] font-medium transition-colors hover:bg-white"
    >
      Switch
      <CaretUpDown className="size-4 text-[var(--ink-soft)]" aria-hidden="true" />
    </button>
  );
});

/** Bottom sheet with a title, a one-line note and a list of options. Focus starts on the selected option. */
export function BottomSheet({ title, note, label, links, onClose, children }: { title: string; note: string; label: string; links?: boolean; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEscape(onClose);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('[aria-checked="true"], [aria-current="page"]')?.focus();
  }, []);
  return (
    <div className={cn(PHONE_OVERLAY, "flex flex-col justify-end")}>
      <button type="button" tabIndex={-1} aria-label="Close" className="absolute inset-0 bg-[var(--ink)]/30" onClick={onClose} />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        className="relative rounded-t-[28px] bg-[var(--sheet)] px-5 pt-3 pb-[max(48px,env(safe-area-inset-bottom))] md:[.phone-screen_&]:pb-[60px]"
      >
        <span aria-hidden="true" className="mx-auto mb-5 block h-1 w-9 rounded-full bg-[var(--ink)]/20" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="sheet-title" className="text-[18px] leading-tight font-semibold tracking-[-0.01em]">
              {title}
            </h2>
            <p className="mt-1.5 text-[13px] text-[var(--ink-soft)]">{note}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex size-10 items-center justify-center rounded-full text-[var(--ink-soft)] hover:bg-[var(--paper)]">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        {links ? (
          <nav aria-label={label} className="mt-6 space-y-3">
            {children}
          </nav>
        ) : (
          <div role="radiogroup" aria-label={label} className="mt-6 space-y-3">
            {children}
          </div>
        )}
      </div>
    </div>
  );
}

const OPTION = "flex min-h-[72px] w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left";

/** One row in a BottomSheet: a button (state switch) or a link (route switch). */
export function SheetOption({ on, title, line, tone, onClick, href }: { on: boolean; title: string; line: string; tone: Tone; onClick?: () => void; href?: string }) {
  const body = (
    <>
      <span className="min-w-0">
        <span className="block font-medium">{title}</span>
        <span className="mt-1 flex items-center gap-1.5 text-[13px] text-[var(--ink-soft)]">
          <Dot tone={tone} />
          {line}
        </span>
      </span>
      {on && <Check className="size-5 flex-none text-[var(--forest)]" weight="bold" aria-hidden="true" />}
    </>
  );
  const cls = cn(OPTION, on ? "bg-[var(--paper-deep)]" : "bg-[var(--paper)] hover:bg-[var(--paper-deep)]");
  if (href)
    return (
      <Link href={href} onClick={onClick} aria-current={on ? "page" : undefined} className={cn(cls, "flex")}>
        {body}
      </Link>
    );
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick} className={cls}>
      {body}
    </button>
  );
}

export function TabBar<T extends string>({ label, tabs, active, onChange }: { label: string; tabs: readonly (readonly [T, string, ComponentType<IconProps>])[]; active: T; onChange: (t: T) => void }) {
  return (
    <nav
      aria-label={label}
      className="sticky bottom-0 mt-auto grid border-t border-[var(--rule)] bg-[var(--sheet)] pb-[env(safe-area-inset-bottom)] md:[.phone-screen_&]:pb-[22px]"
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      {tabs.map(([k, text, Icon]) => {
        const on = active === k;
        return (
          <button
            key={k}
            type="button"
            onClick={() => onChange(k)}
            aria-current={on ? "page" : undefined}
            className={cn("flex h-[58px] flex-col items-center justify-center gap-1 text-[12px] font-medium", on ? "text-[var(--ink)]" : "text-[var(--ink-soft)]")}
          >
            <Icon className={cn("size-6", on && "text-[var(--forest)]")} weight={on ? "fill" : "regular"} aria-hidden="true" />
            {text}
          </button>
        );
      })}
    </nav>
  );
}

function dayKey(t: number) {
  const d = new Date(t * 1000);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function isSameDay(a: number, b: number) {
  return dayKey(a) === dayKey(b);
}

/** Consecutive entries grouped under "Today", "Nov 28", … (input newest first). */
export function groupByDay<E extends { time: number | null }>(entries: E[], now: number) {
  const groups: { label: string; items: E[] }[] = [];
  for (const e of entries) {
    const label = e.time === null ? "Undated" : isSameDay(e.time, now) ? "Today" : new Date(e.time * 1000).toLocaleDateString([], { month: "short", day: "numeric" });
    const g = groups.at(-1);
    if (g && g.label === label) g.items.push(e);
    else groups.push({ label, items: [e] });
  }
  return groups;
}

/** The settled-stamp used on receipts and claims. Lands once (globals.css .status-stamp). */
export function Stamp({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("status-stamp inline-flex flex-none -rotate-[8deg] items-center gap-1.5 rounded-lg border-2 border-[var(--forest)] px-2.5 py-1 font-semibold text-[var(--forest)]", className)}
    >
      <Check className="size-4" weight="bold" aria-hidden="true" />
      {children}
    </span>
  );
}
