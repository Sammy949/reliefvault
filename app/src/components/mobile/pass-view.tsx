"use client";

import Link from "next/link";
import { useState } from "react";
import { useChain } from "@/lib/client/chain";
import { partyName } from "@/lib/explain";
import { formatAmount, short, TOKEN_SYMBOL } from "@/lib/config";
import { PARTY_INFO, RECIPIENTS, isRecipient, type RecipientParty } from "@/lib/parties";
import { Empty, Status, TxLink } from "@/components/rv/primitives";
import { dateTime } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { Gate, Qr, fmtDate, recipientView, type Live } from "./shared";

const NOTE = "Real deployments need key custody and recovery (embedded wallet on the roadmap). This demo holds keys on the server.";

export function PassView({ who }: { who: string }) {
  if (!isRecipient(who)) {
    return (
      <main className="mx-auto max-w-[440px] px-4 py-10">
        <h1 className="text-[20px] font-semibold tracking-[-0.015em] leading-tight">No such pass</h1>
        <p className="mt-2 text-[14px] text-[var(--ink-soft)]">There is no pass for &ldquo;{who}&rdquo;. Try one of these.</p>
        <Switcher current={null} />
      </main>
    );
  }
  return (
    <main className="mx-auto w-full max-w-[440px] px-4 py-6">
      <Gate>{(s) => <Pass s={s} who={who} />}</Gate>
    </main>
  );
}

function Switcher({ current }: { current: RecipientParty | null }) {
  return (
    <nav aria-label="Switch pass" className="no-print mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[14px]">
      {RECIPIENTS.map((r) =>
        r === current ? (
          <span key={r} aria-current="page" className="py-2 font-medium">
            {PARTY_INFO[r].name}
          </span>
        ) : (
          <Link key={r} href={`/pass/${r}`} className="py-2 font-medium text-[var(--forest)] underline underline-offset-2">
            {PARTY_INFO[r].name}
          </Link>
        ),
      )}
    </nav>
  );
}

function Pass({ s, who }: { s: Live; who: RecipientParty }) {
  const { act, pending } = useChain();
  const v = recipientView(s, who);
  const [claimedNow, setClaimedNow] = useState<number | null>(null);
  const redemptions = s.ledger.filter((e) => e.kind === "redeemed" && e.recipient === v.wallet).slice(0, 8);
  const name = PARTY_INFO[who].name;
  const claim = (cycle: number) => act({ action: "claim", recipient: who, cycle });
  const retryIndex = v.retryCycle?.index ?? (claimedNow !== null && !v.claimable ? claimedNow : null);

  return (
    <>
      <div className="print:hidden">
        <p className="text-[13px] text-[var(--ink-soft)]">ReliefVault · recipient pass</p>
        <h1 className="text-[20px] font-semibold tracking-[-0.015em] leading-tight">{name}</h1>
        <p className="mt-1 text-[14px]">{v.rec ? <Status word={v.rec.active ? "Active" : "Inactive"} /> : <span className="text-[var(--brick)]">Not enrolled in this programme</span>}</p>

        <div className="mt-4 rounded-md bg-[var(--sheet)] px-4 py-4">
          <p className="text-[13px] text-[var(--ink-soft)]">Voucher balance</p>
          <p className="text-[40px] font-semibold tracking-[-0.03em] leading-none tabular-nums">
            {formatAmount(v.balance)} <span className="font-sans text-[16px] text-[var(--ink-soft)]">{TOKEN_SYMBOL}</span>
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[14px]">
            <div>
              <dt className="text-[var(--ink-soft)]">Cycle</dt>
              <dd className="font-medium">{v.cycle ? `Cycle ${v.cycle.index}` : "None yet"}</dd>
            </div>
            <div>
              <dt className="text-[var(--ink-soft)]">Expires</dt>
              <dd className="font-medium tabular-nums">{v.expiry ? fmtDate(v.expiry) : "No voucher"}</dd>
            </div>
          </dl>
          {v.lapsed && v.balance > 0n && <p className="mt-3 text-[14px] text-[var(--brick)]">This voucher lapsed. It can&apos;t be spent.</p>}
        </div>

        {v.claimable && (
          <Button
            className="mt-4 h-14 w-full text-[16px] font-medium"
            disabled={pending !== null}
            onClick={async () => {
              const idx = v.claimable!.index;
              const r = await claim(idx);
              if (r.ok) setClaimedNow(idx);
            }}
          >
            {pending === "claim" ? "Sending to devnet…" : `Claim cycle ${v.claimable.index} · ${formatAmount(v.claimable.entitlement)} ${TOKEN_SYMBOL}`}
          </Button>
        )}
        {!v.claimable && retryIndex === null && (
          <p className="mt-4 text-[14px] text-[var(--ink-soft)]">{v.rec ? "No cycle is open to claim right now." : "Ask a field officer to enrol this pass."}</p>
        )}
        {retryIndex !== null && (
          <div className="mt-4">
            <p className="text-[14px] text-[var(--ink-soft)]">Cycle {retryIndex} is claimed.</p>
            <Button variant="outline" className="mt-1 h-12 w-full" disabled={pending !== null} onClick={() => claim(retryIndex)}>
              Try to claim again
            </Button>
            <p className="mt-1 text-[12px] text-[var(--ink-faint)]">The program will reject it: one claim per cycle.</p>
          </div>
        )}

        <section className="mt-8">
          <h2 className="mb-2 text-[15px] font-semibold">Recent spending</h2>
          {redemptions.length === 0 ? (
            <Empty title="Nothing spent yet" />
          ) : (
            <ul className="divide-y divide-[var(--rule)] rounded-md bg-[var(--sheet)]">
              {redemptions.map(
                (e) =>
                  e.kind === "redeemed" && (
                    <li key={e.signature} className="flex items-center justify-between gap-3 px-4 py-3 text-[14px]">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{partyName(s, e.vendor)}</p>
                        <p className="text-[12px] text-[var(--ink-soft)] tabular-nums">{dateTime(e.time)}</p>
                      </div>
                      <div className="text-right">
                        <p className="tabular-nums font-medium">
                          {formatAmount(e.amount)} <span className="text-[0.8em] font-normal text-[var(--ink-soft)]">{TOKEN_SYMBOL}</span>
                        </p>
                        <p className="text-[12px]">
                          <TxLink sig={e.signature} />
                        </p>
                      </div>
                    </li>
                  ),
              )}
            </ul>
          )}
        </section>

        <section className="mt-8">
          <h2 className="mb-2 text-[15px] font-semibold">Show this at the counter</h2>
          {v.wallet && <Qr value={v.wallet} label={`QR code for ${name}'s pass`} className="mx-auto block w-full max-w-[320px] rounded-md" />}
          <p className="mt-2 text-center font-mono text-[12px] text-[var(--ink-soft)] break-all">{v.wallet}</p>
          <Button variant="outline" className="mt-4 h-12 w-full" onClick={() => window.print()}>
            Print card
          </Button>
          <p className="mt-3 text-[12px] leading-snug text-[var(--ink-faint)]">{NOTE}</p>
        </section>

        <Switcher current={who} />
      </div>

      {/* Wallet-card sized print layout. Hidden on screen. */}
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
    </>
  );
}
