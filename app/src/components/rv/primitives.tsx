"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { explorerAddress, explorerTx, formatAmount, TOKEN_SYMBOL } from "@/lib/config";

/** Up-right arrow: the record leaves for a public explorer. */
export function Arrow({ className }: { className?: string }) {
  return (
    <svg className={cn("size-2.5 flex-none", className)} viewBox="0 0 10 10" aria-hidden="true">
      <path d="M2.5 7.5 7.5 2.5M3.6 2.5h3.9v3.9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TxLink({ sig, children = "Tx", className }: { sig: string; children?: ReactNode; className?: string }) {
  return (
    <a
      href={explorerTx(sig)}
      target="_blank"
      rel="noreferrer"
      className={cn("inline-flex items-center gap-1 font-medium text-[var(--forest)] underline-offset-2 hover:underline focus-visible:underline", className)}
    >
      {children}
      <Arrow />
      <span className="sr-only">(opens explorer)</span>
    </a>
  );
}

export function AddressLink({ address, children, className }: { address: string; children?: ReactNode; className?: string }) {
  return (
    <a href={explorerAddress(address)} target="_blank" rel="noreferrer" translate="no" className={cn("inline-flex items-center gap-1 font-mono text-[0.8em] text-[var(--ink-soft)] hover:text-[var(--ink)]", className)}>
      {children ?? `${address.slice(0, 4)}…${address.slice(-4)}`}
      <Arrow />
    </a>
  );
}

/** Tabular amount with the token in a quieter voice. */
export function Amount({ raw, className, unit = true, unitClassName }: { raw: string | bigint | number; className?: string; unit?: boolean; unitClassName?: string }) {
  return (
    <span className={cn("tabular-nums whitespace-nowrap", className)}>
      {formatAmount(raw)}
      {unit && <span className={cn("ml-1 text-[0.78em] font-normal text-[var(--ink-soft)]", unitClassName)}>{TOKEN_SYMBOL}</span>}
    </span>
  );
}

export type StatusWord = "Planned" | "Approved" | "Closed" | "Proposed" | "Revoked" | "Redeemed" | "Rejected" | "Accepted" | "Claimed" | "Funded" | "Refunded" | "Active" | "Inactive" | "Open" | "In grace";

type Tone = "neutral" | "ok" | "warn" | "bad" | "done";
const STATUS_TONE: Record<StatusWord, Tone> = {
  Planned: "neutral",
  Proposed: "neutral",
  Approved: "ok",
  Active: "ok",
  Open: "ok",
  Redeemed: "ok",
  Accepted: "ok",
  Claimed: "neutral",
  Funded: "neutral",
  Refunded: "done",
  "In grace": "warn",
  Closed: "done",
  Inactive: "done",
  Revoked: "bad",
  Rejected: "bad",
};
const DOT: Record<Tone, string> = {
  neutral: "bg-[var(--ink-soft)]/55",
  ok: "bg-[var(--forest)]",
  warn: "bg-[var(--ochre)]",
  bad: "bg-[var(--brick)]",
  done: "bg-[var(--ink-faint)]/45",
};

/** Status as a neutral pill; only the dot carries colour, so a column of them reads calmly. */
export function Status({ word, className }: { word: StatusWord; className?: string }) {
  const tone = STATUS_TONE[word];
  // Stamp the dot once when the status changes in front of you, never on first paint.
  const prev = useRef(word);
  const [stamp, setStamp] = useState(0);
  useEffect(() => {
    if (prev.current === word) return;
    prev.current = word;
    const id = requestAnimationFrame(() => setStamp((n) => n + 1));
    return () => cancelAnimationFrame(id);
  }, [word]);
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-[var(--sheet)] pr-2.5 pl-2 text-[12px] font-medium whitespace-nowrap text-[var(--ink)]",
        (tone === "neutral" || tone === "done") && "text-[var(--ink-soft)]",
        className,
      )}
    >
      <span key={stamp} aria-hidden="true" className={cn("size-1.5 rounded-full", DOT[tone], stamp > 0 && "status-stamp")} />
      {word}
    </span>
  );
}

export function PageHeader({ title, lede, children }: { title: string; lede?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="min-w-0 max-w-[62ch]">
        <h1 className="text-[20px] font-semibold tracking-[-0.015em] leading-[1.05] text-[var(--ink)]">{title}</h1>
        {lede && <p className="mt-2 text-[15px] leading-relaxed text-[var(--ink-soft)]">{lede}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

/** A labelled figure. Numbers lead, labels follow quietly. */
export function Figure({ label, children, note, className }: { label: string; children: ReactNode; note?: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-[13px] text-[var(--ink-soft)]">{label}</dt>
      <dd className="mt-1 text-[22px] leading-tight font-medium text-[var(--ink)]">{children}</dd>
      {note && <dd className="mt-1 text-[12px] text-[var(--ink-faint)]">{note}</dd>}
    </div>
  );
}

export function Section({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0", className)}>
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 className="text-[15px] font-semibold text-[var(--ink)]">{title}</h2>
        {aside && <div className="text-[13px] text-[var(--ink-soft)]">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-md bg-[var(--sheet)] px-6 py-8 text-center">
      <p className="font-medium text-[var(--ink)]">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-[52ch] text-[14px] text-[var(--ink-soft)]">{children}</div>}
    </div>
  );
}

/** Brick, bordered, unmistakable. */
export function Mocked({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-md border-2 border-dashed border-[var(--brick)] bg-[var(--brick-tint)]/50 px-4 py-3 text-[14px] text-[var(--ink)]">
      <p className="mb-1 text-[12px] font-bold tracking-[0.12em] text-[var(--brick)]">MOCKED</p>
      {children}
    </div>
  );
}

/** Predicted outcome line under an action. */
export function Predict({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p className="mt-2 flex gap-1.5 text-[12px] leading-snug text-[var(--brick)]">
      <svg viewBox="0 0 10 10" className="mt-[3px] size-2.5 flex-none" aria-hidden="true">
        <path d="M2.4 2.4 7.6 7.6M7.6 2.4 2.4 7.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      <span>{text}</span>
    </p>
  );
}
