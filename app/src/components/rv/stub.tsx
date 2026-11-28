import type { AppState, LedgerEntry } from "@/lib/server/state";
import { explain, INSTRUCTION_LABEL, partyName } from "@/lib/explain";
import { formatAmount, TOKEN_SYMBOL } from "@/lib/config";
import { TxLink } from "./primitives";

export function clock(t: number | null) {
  if (!t) return "";
  return new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function dateTime(t: number | null) {
  if (!t) return "";
  return new Date(t * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

const MONEY_KINDS = new Set(["redeemed", "claimed", "funded", "refunded", "rejected"]);
export const isMoneyEntry = (e: LedgerEntry) => MONEY_KINDS.has(e.kind);

/**
 * The signature artifact: a voucher half (who, cycle, amount) joined by a
 * perforated seam to its counterfoil (who was paid, the payment tx). Rejected
 * attempts print as void stubs. Other money events print as plain slips.
 */
export function Stub({ e, s }: { e: LedgerEntry; s: AppState }) {
  const name = (a: string | null | undefined) => partyName(s, a);
  if (e.kind === "redeemed") {
    return (
      <article className="stub paid">
        <div className="stub-half">
          <p className="stub-kind">Voucher · cycle {e.cycle}</p>
          <div className="stub-main">
            <span className="stub-who">{name(e.recipient)}</span>
            <span className="stub-amt">{formatAmount(e.amount)}</span>
          </div>
          <div className="stub-meta">
            <span className="font-mono">{clock(e.time)}</span>
          </div>
        </div>
        <div className="stub-half">
          <p className="stub-kind counter">Paid</p>
          <div className="stub-main">
            <span className="stub-who">{name(e.vendor)}</span>
            <span className="stub-amt">
              {formatAmount(e.amount)} <span className="text-[0.8em] text-[var(--ink-soft)]">{TOKEN_SYMBOL}</span>
            </span>
          </div>
          <div className="stub-meta">
            <TxLink sig={e.signature}>Payment</TxLink>
          </div>
        </div>
      </article>
    );
  }
  if (e.kind === "rejected") {
    const action = e.instruction === "Redeem" ? "redeem" : e.instruction === "Claim" ? "claim" : undefined;
    return (
      <article className="stub void">
        <div className="stub-half">
          <p className="stub-kind">{INSTRUCTION_LABEL[e.instruction] ?? e.instruction} attempt</p>
          <div className="stub-main">
            <span className="stub-who">{e.actor ? name(e.actor) : "Unknown"}</span>
          </div>
          <div className="stub-meta">
            <span className="font-mono">{clock(e.time)}</span>
          </div>
        </div>
        <div className="stub-half">
          <p className="stub-kind counter">
            Rejected · <span className="font-mono">{e.error}</span>
          </p>
          <div className="stub-meta mt-0">{explain(e.error, action)}</div>
          <div className="stub-meta">
            <TxLink sig={e.signature} className="text-[var(--brick)]">
              Failed transaction
            </TxLink>
          </div>
        </div>
      </article>
    );
  }
  if (e.kind !== "claimed" && e.kind !== "funded" && e.kind !== "refunded") return null;
  const text =
    e.kind === "claimed"
      ? `${name(e.recipient)} ${e.voucher ? "received a voucher" : "claimed cash"} for cycle ${e.cycle}`
      : e.kind === "funded"
        ? `${name(e.funder)} funded the vault`
        : `Leftover returned to ${name(e.refundTo)}`;
  return (
    <article className="stub plain">
      <div className="stub-half">
        <p className="stub-kind">
          {e.kind === "claimed" ? "Claim" : e.kind === "funded" ? "Funding" : "Refund"} · <span className="font-mono">{clock(e.time)}</span>
        </p>
        <div className="stub-main">
          <span className="stub-who">{text}</span>
          <span className="stub-amt">
            {formatAmount(e.amount)} <span className="text-[0.8em] text-[var(--ink-soft)]">{TOKEN_SYMBOL}</span>
          </span>
        </div>
        <div className="stub-meta">
          <TxLink sig={e.signature}>{e.kind === "claimed" ? "Claim tx" : e.kind === "funded" ? "Funding tx" : "Refund tx"}</TxLink>
        </div>
      </div>
    </article>
  );
}
