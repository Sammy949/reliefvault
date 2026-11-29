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

export type StatusWord = "Planned" | "Approved" | "Closed" | "Proposed" | "Revoked" | "Redeemed" | "Rejected" | "Accepted" | "Active" | "Inactive" | "Open" | "In grace";

const STATUS_STYLE: Record<StatusWord, { glyph: ReactNode; tone: string }> = {
  Planned: { glyph: <circle cx="5" cy="5" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.4" />, tone: "text-[var(--ink-soft)]" },
  Proposed: { glyph: <circle cx="5" cy="5" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2 1.6" />, tone: "text-[var(--ink-soft)]" },
  Approved: { glyph: <circle cx="5" cy="5" r="3.6" fill="currentColor" />, tone: "text-[var(--forest)]" },
  Active: { glyph: <circle cx="5" cy="5" r="3.6" fill="currentColor" />, tone: "text-[var(--forest)]" },
  Open: { glyph: <circle cx="5" cy="5" r="3.6" fill="currentColor" />, tone: "text-[var(--forest)]" },
  "In grace": { glyph: <path d="M5 1.4a3.6 3.6 0 1 0 0 7.2Z" fill="currentColor" />, tone: "text-[var(--ochre)]" },
  Accepted: { glyph: <path d="M2 5.2 4.1 7.3 8 2.9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />, tone: "text-[var(--ink-soft)]" },
  Redeemed: { glyph: <path d="M2 5.2 4.1 7.3 8 2.9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />, tone: "text-[var(--forest)]" },
  Closed: { glyph: <rect x="1.8" y="1.8" width="6.4" height="6.4" rx="1" fill="currentColor" />, tone: "text-[var(--ink-faint)]" },
  Inactive: { glyph: <rect x="1.8" y="1.8" width="6.4" height="6.4" rx="1" fill="currentColor" />, tone: "text-[var(--ink-faint)]" },
  Revoked: { glyph: <path d="M2.4 2.4 7.6 7.6M7.6 2.4 2.4 7.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />, tone: "text-[var(--brick)]" },
  Rejected: { glyph: <path d="M2.4 2.4 7.6 7.6M7.6 2.4 2.4 7.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />, tone: "text-[var(--brick)]" },
};

/** Status as glyph + word in its tone. Never a filled pill. */
export function Status({ word, className }: { word: StatusWord; className?: string }) {
  const s = STATUS_STYLE[word];
  // Stamp the glyph once when the status changes in front of you (Planned →
  // Approved), never on first paint.
  const prev = useRef(word);
  const [stamp, setStamp] = useState(0);
  useEffect(() => {
    if (prev.current === word) return;
    prev.current = word;
    const id = requestAnimationFrame(() => setStamp((n) => n + 1));
    return () => cancelAnimationFrame(id);
  }, [word]);
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap", s.tone, className)}>
      <svg key={stamp} viewBox="0 0 10 10" className={cn("size-2.5 flex-none", stamp > 0 && "status-stamp")} aria-hidden="true">
        {s.glyph}
      </svg>
      {word}
    </span>
  );
}

export function PageHeader({ title, lede, children }: { title: string; lede?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="min-w-0 max-w-[62ch]">
        <h1 className="font-display text-[34px] leading-[1.05] text-[var(--ink)]">{title}</h1>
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
      {note && <dd className="mt-1 text-[12.5px] text-[var(--ink-faint)]">{note}</dd>}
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
    <p className="mt-2 flex gap-1.5 text-[12.5px] leading-snug text-[var(--brick)]">
      <svg viewBox="0 0 10 10" className="mt-[3px] size-2.5 flex-none" aria-hidden="true">
        <path d="M2.4 2.4 7.6 7.6M7.6 2.4 2.4 7.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      <span>{text}</span>
    </p>
  );
}
