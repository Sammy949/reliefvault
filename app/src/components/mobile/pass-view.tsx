"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { ArrowsOut, ArrowUpRight, Check, ClockCounterClockwise, IdentificationCard, Printer, X } from "@phosphor-icons/react";
import { useChain, type ActResult } from "@/lib/client/chain";
import { partyName } from "@/lib/explain";
import { explorerTx, formatAmount, short, TOKEN_SYMBOL } from "@/lib/config";
import { PARTY_INFO, RECIPIENTS, isRecipient, type RecipientParty } from "@/lib/parties";
import { Amount, Empty, TxLink } from "@/components/rv/primitives";
import { LogoMark } from "@/components/rv/logo";
import { clock } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BottomSheet, Dot, groupByDay, PHONE_OVERLAY, SheetOption, Stamp, SwitchButton, TabBar, useEscape, type Tone } from "./kit";
import { Gate, Qr, fmtDate, recipientView, type Live } from "./shared";

type Tab = "pass" | "activity";
const BIG = "h-14 w-full rounded-xl text-[16px] font-medium";

/* ---------- what to say about a pass ---------- */

function headerStatus(v: ReturnType<typeof recipientView>): { word: string; tone: Tone } {
  if (!v.rec) return { word: "Not enrolled", tone: "done" };
  if (!v.rec.active) return { word: "Deactivated", tone: "bad" };
  return { word: "Enrolled", tone: "ok" };
}

function sheetLine(s: Live, who: RecipientParty): { line: string; tone: Tone } {
  const v = recipientView(s, who);
  if (!v.rec) return { line: "Not enrolled", tone: "done" };
  if (!v.rec.active) return { line: "Deactivated", tone: "bad" };
  if (v.balance > 0n && !v.lapsed) return { line: `${formatAmount(v.balance)} ${TOKEN_SYMBOL} · cycle ${v.cycle?.index ?? ""} voucher`, tone: "ok" };
  if (v.claimable) return { line: `No voucher · cycle ${v.claimable.index} open to claim`, tone: "neutral" };
  if (v.lapsed && v.balance > 0n) return { line: "Voucher expired", tone: "bad" };
  return { line: "No voucher", tone: "neutral" };
}

function nextCycle(s: Live) {
  return s.cycles
    .filter((c) => (c.status === "Approved" || c.status === "Planned") && c.opensTs > s.now)
    .sort((a, b) => a.opensTs - b.opensTs)[0];
}

/* ---------- desktop caption switch (links, so the URL stays a deep link) ---------- */

export function PassCaption({ who }: { who: string }) {
  return (
    <nav aria-labelledby="view-as" className="mt-8">
      <p id="view-as" className="mb-2 text-[13px] font-medium">
        View pass as
      </p>
      <div className="space-y-1.5">
        {RECIPIENTS.map((r) => {
          const on = r === who;
          return (
            <Link
              key={r}
              href={`/pass/${r}`}
              aria-current={on ? "page" : undefined}
              className={cn(
                "flex h-10 w-full items-center justify-between rounded-xl px-3 text-[13px] font-medium transition-colors",
                on ? "bg-[var(--ink)] text-[var(--sheet)]" : "bg-[var(--sheet)] text-[var(--ink)] hover:bg-white",
              )}
            >
              <span>{PARTY_INFO[r].name}</span>
              <span className={cn("text-[12px]", on ? "text-[var(--sheet)]/80" : "text-[var(--ink-soft)]")} translate="no">
                /pass/{r}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/* ---------- the app ---------- */

export function PassView({ who }: { who: string }) {
  const [tab, setTab] = useState<Tab>("pass");
  if (!isRecipient(who)) {
    return (
      <main className="mx-auto max-w-[440px] px-4 py-10">
        <h1 className="text-[20px] leading-tight font-semibold tracking-[-0.015em]">No such pass</h1>
        <p className="mt-2 text-[14px] text-[var(--ink-soft)]">There is no pass for &ldquo;{who}&rdquo;. Try one of these.</p>
        <ul className="mt-4 space-y-2">
          {RECIPIENTS.map((r) => (
            <li key={r}>
              <Link href={`/pass/${r}`} className="flex h-12 items-center rounded-xl bg-[var(--sheet)] px-4 font-medium hover:bg-white">
                {PARTY_INFO[r].name}
              </Link>
            </li>
          ))}
        </ul>
      </main>
    );
  }
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col md:[.phone-screen_&]:min-h-full">
      <Gate>
        {(s) => (
          <>
            <div className="flex flex-1 flex-col print:hidden">
              <Header s={s} who={who} />
              <main className="flex flex-1 flex-col px-4 pt-2 pb-4">
                {/* key resets claim state when the pass changes */}
                {tab === "pass" ? <PassHome key={who} s={s} who={who} /> : <Activity s={s} who={who} />}
              </main>
            </div>
            <PrintCard s={s} who={who} />
          </>
        )}
      </Gate>
      <div className="contents print:hidden">
        <TabBar
          label="Pass sections"
          tabs={[
            ["pass", "Pass", IdentificationCard],
            ["activity", "Activity", ClockCounterClockwise],
          ]}
          active={tab}
          onChange={setTab}
        />
      </div>
    </div>
  );
}

function Header({ s, who }: { s: Live; who: RecipientParty }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const st = headerStatus(recipientView(s, who));
  const close = useCallback(() => {
    setOpen(false);
    trigger.current?.focus();
  }, []);
  return (
    <header className="flex items-center justify-between gap-3 px-4 pt-4 pb-1">
      <div className="min-w-0">
        <h1 className="truncate text-[20px] leading-tight font-semibold tracking-[-0.015em]">{PARTY_INFO[who].name}</h1>
        <p className="mt-1 flex items-center gap-1.5 text-[13px] text-[var(--ink-soft)]">
          <Dot tone={st.tone} />
          {st.word}
        </p>
      </div>
      <SwitchButton ref={trigger} open={open} onClick={() => setOpen(true)} />
      {open && (
        <BottomSheet title="Switch pass" note="Demo control. A real pass belongs to one person." label="Passes" links onClose={close}>
          {RECIPIENTS.map((r) => {
            const l = sheetLine(s, r);
            return <SheetOption key={r} on={r === who} href={`/pass/${r}`} title={PARTY_INFO[r].name} line={l.line} tone={l.tone} onClick={() => setOpen(false)} />;
          })}
        </BottomSheet>
      )}
    </header>
  );
}

/* ---------- pass tab ---------- */

function PassHome({ s, who }: { s: Live; who: RecipientParty }) {
  const { act, pending } = useChain();
  const v = recipientView(s, who);
  const [show, setShow] = useState(false);
  const [claimed, setClaimed] = useState<{ idx: number; amount: string } | null>(null);
  const [claimErr, setClaimErr] = useState<ActResult | null>(null);
  const [retry, setRetry] = useState<ActResult | null>(null);
  const name = PARTY_INFO[who].name;
  const next = nextCycle(s);
  const settledIdx = claimed?.idx ?? v.retryCycle?.index ?? null;
  const closeShow = useCallback(() => setShow(false), []);

  let right = "";
  if (v.lapsed && v.balance > 0n) right = `Expired ${fmtDate(v.expiry)}`;
  else if (v.expiry && v.balance > 0n) right = `Expires ${fmtDate(v.expiry)}`;
  else if (v.claimable) right = `Claim to add ${formatAmount(v.claimable.entitlement)}`;

  return (
    <>
      {/* The pass: balance, voucher and the code the vendor scans, as one object. */}
      <div className="rounded-2xl bg-[var(--ink)] p-4 text-[var(--sheet)]">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-[13px] font-medium" translate="no">
            <LogoMark className="size-6" />
            ReliefVault
          </span>
          <span className="text-[13px] text-[var(--sheet)]/70">{v.cycle && v.balance > 0n ? `Cycle ${v.cycle.index} voucher` : "No voucher yet"}</span>
        </div>
        <div className="mt-4 flex items-end justify-between gap-3">
          <div>
            <p className="text-[13px] text-[var(--sheet)]/70">Voucher balance</p>
            <p className="mt-1 text-[44px] leading-none font-semibold tracking-[-0.03em] tabular-nums">
              {formatAmount(v.balance)} <span className="text-[16px] font-normal tracking-normal text-[var(--sheet)]/70">{TOKEN_SYMBOL}</span>
            </p>
          </div>
          {right && <p className={cn("pb-1 text-right text-[13px] tabular-nums", v.lapsed && v.balance > 0n ? "text-[#f2b8ad]" : "text-[var(--sheet)]/70")}>{right}</p>}
        </div>
        {v.wallet && (
          <button type="button" onClick={() => setShow(true)} className="mt-4 flex w-full items-center gap-4 rounded-xl bg-white p-3 text-left text-[var(--ink)]">
            <Qr value={v.wallet} label={`Pass code for ${name}`} className="size-[120px] flex-none" />
            <span className="min-w-0">
              <span className="block text-[14px] font-semibold">Show at the counter</span>
              <span className="mt-1 block font-mono text-[12px] text-[var(--ink-soft)]" translate="no">
                {short(v.wallet)}
              </span>
              <span className="mt-3 inline-flex items-center gap-1 text-[13px] font-medium text-[var(--forest)]">
                <ArrowsOut className="size-4" aria-hidden="true" />
                Enlarge
              </span>
            </span>
          </button>
        )}
      </div>

      <div className="mt-4" aria-live="polite">
        {v.claimable && !claimed ? (
          <>
            <Button
              className={BIG}
              disabled={pending !== null}
              onClick={async () => {
                const c = v.claimable!;
                setClaimErr(null);
                const r = await act({ action: "claim", recipient: who, cycle: c.index }, { quiet: true });
                if (r.ok) setClaimed({ idx: c.index, amount: c.entitlement });
                else setClaimErr(r);
              }}
            >
              {pending === "claim" ? "Sending to devnet…" : `Claim cycle ${v.claimable.index} · ${formatAmount(v.claimable.entitlement)} ${TOKEN_SYMBOL}`}
            </Button>
            {claimErr && !claimErr.ok ? (
              <Rejected r={claimErr} title="Not claimed" />
            ) : (
              <p className="mt-2 text-center text-[12px] text-[var(--ink-soft)] tabular-nums">
                Cycle {v.claimable.index} is open until {fmtDate(v.claimable.closesTs + s.program.grace)}
              </p>
            )}
          </>
        ) : settledIdx !== null ? (
          <>
            <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--sheet)] px-4 py-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[14px] font-medium">
                  <Check className="size-4 text-[var(--forest)]" weight="bold" aria-hidden="true" />
                  Cycle {settledIdx} claimed
                </p>
                <p className="mt-0.5 text-[13px] text-[var(--ink-soft)] tabular-nums">
                  {claimed ? `${formatAmount(claimed.amount)} ${TOKEN_SYMBOL} added to the voucher.` : next ? `Cycle ${next.index} opens ${fmtDate(next.opensTs)}. One claim per cycle.` : "One claim per cycle."}
                </p>
              </div>
              {claimed && <Stamp className="px-2 py-0.5 text-[13px]">Claimed</Stamp>}
            </div>
            {retry && !retry.ok ? (
              <Rejected r={retry} title="Not claimed" />
            ) : (
              <>
                <Button
                  variant="outline"
                  className="mt-3 h-11 w-full rounded-xl"
                  disabled={pending !== null}
                  onClick={async () => setRetry(await act({ action: "claim", recipient: who, cycle: settledIdx }, { quiet: true }))}
                >
                  {pending === "claim" ? "Sending to devnet…" : `Try claiming cycle ${settledIdx} again`}
                </Button>
                <p className="mt-1.5 text-center text-[12px] text-[var(--ink-soft)]">Demo: the program allows one claim per cycle.</p>
              </>
            )}
          </>
        ) : (
          <StateLine v={v} next={next} />
        )}
      </div>

      {show && v.wallet && <ShowCode name={name} wallet={v.wallet} balance={v.balance} onClose={closeShow} />}
    </>
  );
}

function Rejected({ r, title }: { r: Extract<ActResult, { ok: false }>; title: string }) {
  return (
    <div role="status" className="mt-3 rounded-xl bg-[var(--brick-tint)]/60 px-4 py-3">
      <p className="text-[14px] font-medium text-[var(--brick)]">{title}</p>
      <p className="mt-1 text-[14px] leading-snug">{r.reason}</p>
      <p className="mt-2 text-[13px]">
        {r.signature ? (
          <TxLink sig={r.signature} className="text-[var(--brick)]">
            View failed transaction
          </TxLink>
        ) : r.explorer ? (
          <a href={r.explorer} target="_blank" rel="noreferrer" className="font-medium text-[var(--brick)] underline">
            View failed transaction
          </a>
        ) : (
          <span className="text-[var(--ink-soft)]">Not sent.</span>
        )}
      </p>
    </div>
  );
}

function StateLine({ v, next }: { v: ReturnType<typeof recipientView>; next: ReturnType<typeof nextCycle> }) {
  let k: string, tone: Tone, line: string;
  if (!v.rec) [k, tone, line] = ["Not enrolled", "done", "This pass isn't enrolled. Ask a field officer to enrol it."];
  else if (!v.rec.active) [k, tone, line] = ["Deactivated", "bad", "This pass was deactivated. Claims and payments will be rejected."];
  else if (v.lapsed && v.balance > 0n)
    [k, tone, line] = ["Voucher expired", "bad", `This voucher lapsed on ${fmtDate(v.expiry)}. It can't be spent; claim the next cycle when it opens.`];
  else [k, tone, line] = ["No cycle open", "neutral", next ? `No cycle is open to claim. The next one opens ${fmtDate(next.opensTs)}.` : "No cycle is open to claim right now."];
  return (
    <div className="rounded-xl bg-[var(--sheet)] px-4 py-3">
      <p className="flex items-center gap-1.5 text-[13px] font-medium">
        <Dot tone={tone} />
        {k}
      </p>
      <p className="mt-1 text-[13px] leading-snug text-[var(--ink-soft)]">{line}</p>
    </div>
  );
}

/** Full screen, white, high contrast: what the vendor's camera reads. */
function ShowCode({ name, wallet, balance, onClose }: { name: string; wallet: string; balance: bigint; onClose: () => void }) {
  useEscape(onClose);
  return (
    <div role="dialog" aria-modal="true" aria-label={`${name}'s pass code`} className={cn(PHONE_OVERLAY, "flex flex-col bg-white px-6 pt-[max(24px,env(safe-area-inset-top))] pb-10 md:[.phone-screen_&]:pt-[60px]")} onClick={onClose}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[22px] leading-tight font-semibold tracking-[-0.015em]">{name}</p>
          <p className="mt-1 text-[14px] text-[var(--ink-soft)] tabular-nums">{balance > 0n ? `${formatAmount(balance)} ${TOKEN_SYMBOL} on the voucher` : "No voucher yet"}</p>
        </div>
        <button type="button" autoFocus onClick={onClose} aria-label="Close" className="flex size-11 items-center justify-center rounded-full bg-[var(--paper)]">
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center">
        <Qr value={wallet} label={`Pass code for ${name}`} className="w-full max-w-[300px]" />
        <p className="mt-4 font-mono text-[14px] text-[var(--ink-soft)]" translate="no">
          {short(wallet)}
        </p>
      </div>
      <p className="text-center text-[14px] text-[var(--ink-soft)]">Hold the phone still for the vendor&apos;s camera.</p>
    </div>
  );
}

/* ---------- activity tab ---------- */

function Activity({ s, who }: { s: Live; who: RecipientParty }) {
  const v = recipientView(s, who);
  const rows = s.ledger.flatMap((e) => ((e.kind === "redeemed" || e.kind === "claimed") && e.recipient === v.wallet ? [e] : []));
  const groups = groupByDay(rows, s.now);
  return (
    <section>
      <h2 className="sr-only">Activity</h2>
      {rows.length === 0 ? (
        <div className="mt-2">
          <Empty title="Nothing yet">Claims and payments at a vendor appear here.</Empty>
        </div>
      ) : (
        groups.map((g) => (
          <div key={g.label}>
            <h3 className="mt-3 mb-2 text-[13px] font-semibold text-[var(--ink-soft)]">{g.label}</h3>
            <ul className="divide-y divide-[var(--rule)] overflow-hidden rounded-xl bg-[var(--sheet)]">
              {g.items.map((e) => {
                const inflow = e.kind === "claimed";
                return (
                  <li key={e.signature}>
                    <a href={explorerTx(e.signature)} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-3 px-4 py-3 text-[14px] hover:bg-white/60">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{inflow ? `Claimed cycle ${e.cycle}` : partyName(s, e.vendor)}</span>
                        <span className="block text-[12px] text-[var(--ink-soft)] tabular-nums">{clock(e.time)}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        <span className={cn("font-medium tabular-nums", inflow && "text-[var(--forest)]")}>
                          {inflow ? "+" : "−"}
                          <Amount raw={e.amount} className="font-medium" />
                        </span>
                        <ArrowUpRight className="size-4 text-[var(--forest)]" aria-hidden="true" />
                        <span className="sr-only">(opens explorer)</span>
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}
      <Button variant="outline" className="mt-5 h-11 w-full gap-2 rounded-xl" onClick={() => window.print()}>
        <Printer className="size-5" aria-hidden="true" />
        Print a wallet card
      </Button>
      <p className="mt-2 text-[12px] leading-snug text-[var(--ink-soft)]">
        For people without a smartphone. Real deployments need key custody and recovery (embedded wallet on the roadmap); this demo holds keys on the server.
      </p>
    </section>
  );
}

/* ---------- print ---------- */

/** Wallet-card sized print layout. Hidden on screen. */
function PrintCard({ s, who }: { s: Live; who: RecipientParty }) {
  const v = recipientView(s, who);
  const name = PARTY_INFO[who].name;
  return (
    <div className="hidden print:block">
      <div className="flex h-[54mm] w-[85.6mm] items-center gap-[4mm] border border-black p-[4mm] text-black">
        {v.wallet && <Qr value={v.wallet} label={`QR code for ${name}'s pass`} className="size-[38mm] flex-none" />}
        <div className="min-w-0">
          <p style={{ fontSize: "9pt" }}>ReliefVault · recipient pass</p>
          <p style={{ fontSize: "16pt", lineHeight: 1.1, fontWeight: 600 }}>{name}</p>
          <p className="font-mono" style={{ fontSize: "8pt", marginTop: "2mm" }}>
            {v.wallet ? short(v.wallet) : ""}
          </p>
          <p style={{ fontSize: "7pt", marginTop: "2mm", lineHeight: 1.25 }}>Show this code at an approved vendor. Devnet demo, no real funds.</p>
        </div>
      </div>
    </div>
  );
}
