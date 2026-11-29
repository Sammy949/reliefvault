"use client";

import { Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageSkeleton, WithProgramme } from "@/components/console/shell";
import { useQueryParam } from "@/lib/client/use-query-param";
import { ActingNote, SignedAction } from "@/components/console/signed-action";
import { AddressLink, Amount, PageHeader, Status, TxLink } from "@/components/rv/primitives";
import { dateTime } from "@/components/rv/stub";
import { useChain } from "@/lib/client/chain";
import { explain, INSTRUCTION_LABEL, partyName } from "@/lib/explain";
import { PARTY_INFO, RECIPIENTS, type RecipientParty } from "@/lib/parties";
import type { AppState, LedgerEntry, ProgramState } from "@/lib/server/state";

type S = AppState & { program: ProgramState };

export default function RecipientsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <WithProgramme>{(s) => <Recipients s={s} />}</WithProgramme>
    </Suspense>
  );
}

function Recipients({ s }: { s: S }) {
  const { actor } = useChain();
  const [query, setQuery] = useState("");
  // The helpdesk panel is in the URL, so a support link can open one person directly.
  const [open, setOpen] = useQueryParam<RecipientParty>("r", RECIPIENTS, null);
  const q = query.trim().toLowerCase();
  const rows = RECIPIENTS.filter((r) => !q || PARTY_INFO[r].name.toLowerCase().includes(q) || s.parties[r].address.toLowerCase().includes(q));

  return (
    <div>
      <PageHeader
        title="Recipients"
        lede="Field officers enrol and deactivate. On-chain each person is a pseudonymous key; names stay in the organisation's records."
      >
        <Input
          type="search"
          name="recipient-search"
          autoComplete="off"
          spellCheck={false}
          placeholder="Find by name or wallet…"
          aria-label="Find a recipient by name or wallet"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-10 w-64 bg-[var(--sheet)]"
        />
      </PageHeader>

      <ActingNote need="Field officer" verb="enrol or deactivate recipients" />
      <div className="overflow-x-auto rounded-md bg-[var(--sheet)]">
        <Table className="min-w-[860px]">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-5">Recipient</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Last claimed</TableHead>
              <TableHead className="text-right">Voucher left</TableHead>
              <TableHead className="text-right">Claimed to date</TableHead>
              <TableHead>Enrolled by</TableHead>
              <TableHead className="pr-5 text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((who) => {
              const r = s.recipients.find((x) => x.party === who);
              return (
                <TableRow key={who} className="align-top hover:bg-[var(--paper)]/40">
                  <TableCell className="py-4 pl-5">
                    <button className="text-left font-medium underline-offset-2 hover:underline" onClick={() => setOpen(who)}>
                      {PARTY_INFO[who].name}
                    </button>
                    <div>
                      <AddressLink address={s.parties[who].address} />
                    </div>
                  </TableCell>
                  <TableCell className="py-4">{r ? <Status word={r.active ? "Active" : "Inactive"} /> : <span className="text-[13px] text-[var(--ink-faint)]">Not enrolled</span>}</TableCell>
                  <TableCell className="py-4 text-right tabular-nums">{r && r.lastClaimedCycle >= 0 ? `Cycle ${r.lastClaimedCycle}` : "–"}</TableCell>
                  <TableCell className="py-4 text-right">
                    {r && BigInt(r.voucherBalance) > 0n ? (
                      <>
                        <Amount raw={r.voucherBalance} />
                        <p className="text-[12px] text-[var(--ink-soft)]">cycle {r.voucherCycle}</p>
                      </>
                    ) : (
                      <span className="text-[var(--ink-faint)]">–</span>
                    )}
                  </TableCell>
                  <TableCell className="py-4 text-right">{r ? <Amount raw={r.totalClaimed} /> : "–"}</TableCell>
                  <TableCell className="py-4">{r ? partyName(s, r.enrolledBy) : "–"}</TableCell>
                  <TableCell className="py-4 pr-5">
                    <div className="flex justify-end gap-2">
                      {!r && <SignedAction body={{ action: "enrol", actor, recipient: who }} label="Enrol" size="sm" compact />}
                      {r && (
                        <SignedAction
                          body={{ action: "setActive", actor, recipient: who, active: !r.active }}
                          label={r.active ? "Deactivate" : "Reactivate"}
                          variant="ghost"
                          size="sm"
                          compact
                          confirm={
                            r.active
                              ? {
                                  title: `Deactivate ${PARTY_INFO[who].name}?`,
                                  body:
                                    BigInt(r.voucherBalance) > 0n
                                      ? `${PARTY_INFO[who].name} loses the unspent voucher (${(Number(BigInt(r.voucherBalance)) / 1e6).toLocaleString()} dUSDC) and can't claim until reactivated. The money stays in the vault.`
                                      : `${PARTY_INFO[who].name} can't claim or spend until reactivated.`,
                                  action: "Deactivate",
                                }
                              : undefined
                          }
                        />
                      )}
                      <Button variant="ghost" size="sm" onClick={() => setOpen(who)}>
                        History
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <p className="mt-3 text-[12.5px] text-[var(--ink-soft)]">
        Deactivating forfeits any unspent voucher; its reservation returns to the vault. Pseudonymous but linkable: anyone can follow a wallet&apos;s activity, but no names are stored on-chain.
      </p>

      <Helpdesk s={s} who={open} onClose={() => setOpen(null)} />
    </div>
  );
}

type Row = { key: string; time: number | null; text: string; ok: boolean; reason?: string; amount?: string; sig: string };

function Helpdesk({ s, who, onClose }: { s: S; who: RecipientParty | null; onClose: () => void }) {
  const addr = who ? s.parties[who].address : "";
  const rows: Row[] = who
    ? s.ledger.flatMap((e: LedgerEntry): Row[] => {
        const key = `${e.signature}-${e.kind}`;
        if (e.kind === "claimed" && e.recipient === addr) return [{ key, time: e.time, text: `Claimed cycle ${e.cycle}`, ok: true, amount: e.amount, sig: e.signature }];
        if (e.kind === "redeemed" && e.recipient === addr) return [{ key, time: e.time, text: `Paid ${partyName(s, e.vendor)}`, ok: true, amount: e.amount, sig: e.signature }];
        if (e.kind === "enrolled" && e.recipient === addr) return [{ key, time: e.time, text: `Enrolled by ${partyName(s, e.actor)}`, ok: true, sig: e.signature }];
        if (e.kind === "rejected" && e.actor === addr) {
          const action = e.instruction === "Redeem" ? "redeem" : e.instruction === "Claim" ? "claim" : undefined;
          // Redeem accounts: wallet, aid_program, cycle, recipient, vendor, ...
          const vendor = e.instruction === "Redeem" ? s.vendors.find((v) => v.address === e.accounts[4]) : undefined;
          const at = e.instruction === "Redeem" ? ` at ${vendor ? partyName(s, vendor.wallet) : "a shop that isn't a vendor"}` : "";
          return [{ key, time: e.time, text: `${INSTRUCTION_LABEL[e.instruction] ?? e.instruction}${at}${e.cycle !== null ? ` (cycle ${e.cycle})` : ""}`, ok: false, reason: `${e.error}: ${explain(e.error, action)}`, sig: e.signature }];
        }
        return [];
      })
    : [];
  const r = who ? s.recipients.find((x) => x.party === who) : undefined;

  return (
    <Sheet open={who !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full bg-[var(--sheet)] sm:max-w-lg">
        {who && (
          <>
            <SheetHeader>
              <SheetTitle className="font-display text-[28px] font-normal">{PARTY_INFO[who].name}</SheetTitle>
              <SheetDescription>
                Helpdesk view. Every claim, payment and rejection for this wallet, with the program&apos;s own reason for each rejection.
              </SheetDescription>
            </SheetHeader>
            <div className="grid gap-6 overflow-y-auto px-4 pb-8">
              <dl className="grid grid-cols-3 gap-4 rounded-md bg-[var(--paper)] p-4 text-[13px]">
                <div>
                  <dt className="text-[var(--ink-soft)]">Status</dt>
                  <dd className="mt-1">{r ? <Status word={r.active ? "Active" : "Inactive"} /> : "Not enrolled"}</dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-soft)]">Voucher left</dt>
                  <dd className="mt-1">{r ? <Amount raw={r.voucherBalance} /> : "–"}</dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-soft)]">Last claimed</dt>
                  <dd className="mt-1 tabular-nums">{r && r.lastClaimedCycle >= 0 ? `Cycle ${r.lastClaimedCycle}` : "–"}</dd>
                </div>
              </dl>
              {rows.length === 0 ? (
                <p className="text-[14px] text-[var(--ink-soft)]">No activity on the visible record yet.</p>
              ) : (
                <ol className="grid gap-0 divide-y divide-[var(--rule)]">
                  {rows.map((row) => (
                    <li key={row.key} className="py-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className={row.ok ? "font-medium" : "font-medium text-[var(--brick)]"}>
                          {row.ok ? "" : "Rejected · "}
                          {row.text}
                        </p>
                        {row.amount && <Amount raw={row.amount} className="text-[14px]" />}
                      </div>
                      {row.reason && <p className="mt-0.5 text-[13px] text-[var(--ink-soft)]">{row.reason}</p>}
                      <p className="mt-1 flex gap-3 text-[12px] text-[var(--ink-soft)]">
                        <span>{dateTime(row.time)}</span>
                        <TxLink sig={row.sig} className={row.ok ? "" : "text-[var(--brick)]"}>Tx</TxLink>
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
