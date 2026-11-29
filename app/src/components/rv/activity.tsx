"use client";

import type { AppState, LedgerEntry } from "@/lib/server/state";
import { explain, INSTRUCTION_LABEL, partyName } from "@/lib/explain";
import { clock, dateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { CycleGlyph, StubGlyph, VaultGlyph } from "./glyphs";
import { Amount, Status, TxLink, type StatusWord } from "./primitives";
import { tbodyRow, theadRow } from "./patterns";

/** Ledger entries that move or try to move money. */
const MONEY = new Set(["redeemed", "claimed", "funded", "refunded", "rejected"]);
export const isMoneyEntry = (e: LedgerEntry) => MONEY.has(e.kind);

export type Activity = {
  key: string;
  sig: string;
  time: number | null;
  title: string;
  sub: string;
  amount: string | null;
  status: StatusWord;
  icon: "pay" | "claim" | "fund" | "bad";
};

/** One plain sentence per event: who did what, to whom, and why it failed if it did. */
export function toActivity(s: AppState, e: LedgerEntry): Activity | null {
  const n = (a: string | null | undefined) => partyName(s, a);
  const base = { key: `${e.signature}-${e.kind}`, sig: e.signature, time: e.time };
  switch (e.kind) {
    case "redeemed":
      return { ...base, title: `${n(e.recipient)} paid ${n(e.vendor)}`, sub: `Voucher, cycle ${e.cycle}`, amount: e.amount, status: "Redeemed", icon: "pay" };
    case "claimed":
      return { ...base, title: `${n(e.recipient)} claimed cycle ${e.cycle}`, sub: e.voucher ? "Voucher issued" : "Paid as cash", amount: e.amount, status: "Claimed", icon: "claim" };
    case "funded":
      return { ...base, title: `${n(e.funder)} funded the vault`, sub: "Deposit", amount: e.amount, status: "Funded", icon: "fund" };
    case "refunded":
      return { ...base, title: `Remainder returned to ${n(e.refundTo)}`, sub: "Refund", amount: e.amount, status: "Refunded", icon: "fund" };
    case "rejected": {
      const action = e.instruction === "Redeem" ? "redeem" : e.instruction === "Claim" ? "claim" : undefined;
      let what = (INSTRUCTION_LABEL[e.instruction] ?? e.instruction).toLowerCase();
      if (e.cycle !== null) what = what.includes("cycle") ? what.replace("cycle", `cycle ${e.cycle}`) : `${what} (cycle ${e.cycle})`;
      return {
        ...base,
        title: `${e.actor ? n(e.actor) : "Someone"} tried to ${what}`,
        sub: explain(e.error, action),
        amount: null,
        status: "Rejected",
        icon: "bad",
      };
    }
    default:
      return null;
  }
}

function Mark({ icon }: { icon: Activity["icon"] }) {
  const cls = "size-5";
  return (
    <span className={cn("grid size-10 flex-none place-items-center rounded-xl", icon === "bad" ? "bg-[var(--brick-tint)] text-[var(--brick)]" : "bg-[var(--sheet)] text-[var(--ink)]")}>
      {icon === "pay" ? (
        <StubGlyph className={cls} />
      ) : icon === "claim" ? (
        <CycleGlyph className={cls} />
      ) : icon === "fund" ? (
        <VaultGlyph className={cls} />
      ) : (
        <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true">
          <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
        </svg>
      )}
    </span>
  );
}

/** The ledger as a list: one row per event, amount right-aligned, proof one click away. */
export function ActivityTable({ rows, compact = false }: { rows: Activity[]; compact?: boolean }) {
  return (
    <table className="w-full border-separate border-spacing-0 text-left text-[13px]">
      {!compact && (
        <thead className="hidden md:table-header-group">
          <tr className={theadRow}>
            <th scope="col">Activity</th>
            <th scope="col">Status</th>
            <th scope="col">When</th>
            <th scope="col" className="!text-right">
              Amount
            </th>
            <th scope="col" className="!text-right">
              Record
            </th>
          </tr>
        </thead>
      )}
      <tbody>
        {rows.map((a) => (
          <tr key={a.key} className={tbodyRow}>
            {/* max-w-0 + w-full lets the long lines truncate inside a table cell. */}
            <td className="w-full max-w-0">
              <div className="flex items-center gap-3">
                <Mark icon={a.icon} />
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-medium text-[var(--ink)]">{a.title}</p>
                  <p className={cn("mt-0.5 truncate text-[12px]", a.status === "Rejected" ? "text-[var(--brick)]" : "text-[var(--ink-soft)]")}>
                    {a.sub}
                    {compact && <span className="text-[var(--ink-soft)]"> · {clock(a.time)}</span>}
                  </p>
                </div>
              </div>
            </td>
            {!compact && (
              <>
                <td className="hidden md:table-cell">
                  <Status word={a.status} />
                </td>
                <td className="hidden tabular-nums text-[var(--ink-soft)] md:table-cell">{dateTime(a.time)}</td>
              </>
            )}
            <td className="text-right whitespace-nowrap">{a.amount ? <Amount raw={a.amount} className="text-[14px] font-medium" /> : <span className="text-[var(--ink-soft)]">–</span>}</td>
            <td className="w-0 text-right">
              <TxLink sig={a.sig} className={a.status === "Rejected" ? "text-[var(--brick)]" : ""}>
                Tx
              </TxLink>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
