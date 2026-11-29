"use client";

import { Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { PageSkeleton, WithProgramme } from "@/components/console/shell";
import { useQueryParam } from "@/lib/client/use-query-param";
import { ActingNote, SignedAction } from "@/components/console/signed-action";
import { AddressLink, Amount, Arrow, Empty, Status, TxLink } from "@/components/rv/primitives";
import { CycleGlyph, PassGlyph, StampGlyph, VaultGlyph } from "@/components/rv/glyphs";
import { Cell2, FilterRow, FilterTabs, PageTop, SearchPill, Stat, StatStrip, tbodyRow, theadRow } from "@/components/rv/patterns";
import { liveCycle } from "@/lib/cycles";
import { formatAmount } from "@/lib/config";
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

type Filter = "all" | "active" | "inactive" | "unenrolled";

function Recipients({ s }: { s: S }) {
  const { actor } = useChain();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  // The helpdesk panel is in the URL, so a support link can open one person directly.
  const [open, setOpen] = useQueryParam<RecipientParty>("r", RECIPIENTS, null);
  const rec = (who: RecipientParty) => s.recipients.find((x) => x.party === who);
  const state = (who: RecipientParty): Exclude<Filter, "all"> => {
    const r = rec(who);
    return !r ? "unenrolled" : r.active ? "active" : "inactive";
  };
  const count = (f: Filter) => (f === "all" ? RECIPIENTS.length : RECIPIENTS.filter((w) => state(w) === f).length);
  const q = query.trim().toLowerCase();
  const rows = RECIPIENTS.filter(
    (w) => (filter === "all" || state(w) === filter) && (!q || PARTY_INFO[w].name.toLowerCase().includes(q) || s.parties[w].address.toLowerCase().includes(q)),
  );
  const live = liveCycle(s.cycles, s.program, s.now);
  const claimedLive = live ? s.recipients.filter((r) => r.lastClaimedCycle >= live.index).length : 0;
  const unspent = s.recipients.reduce((a, r) => a + BigInt(r.voucherBalance), 0n);

  return (
    <div>
      <PageTop title="Recipients" sub="Field officers enrol and deactivate. Names stay in the organisation's records; on-chain each person is a key." />

      <StatStrip>
        <Stat icon={PassGlyph} label="Active" value={count("active")} hint={`${count("unenrolled")} not enrolled yet`} live={count("active") > 0} />
        <Stat icon={CycleGlyph} label={live ? `Claimed cycle ${live.index}` : "Claimed this cycle"} value={live ? `${claimedLive} / ${s.program.activeRecipients}` : "–"} hint={live ? "one claim per person per cycle" : "no cycle open"} />
        <Stat icon={VaultGlyph} label="Unspent vouchers" value={formatAmount(unspent)} hint="dUSDC reserved in the vault" />
        <Stat icon={StampGlyph} label="Inactive" value={count("inactive")} hint="can't claim or spend" onClick={count("inactive") ? () => setFilter("inactive") : undefined} />
      </StatStrip>

      <ActingNote need="Field officer" verb="enrol or deactivate recipients" />
      <FilterRow>
        <FilterTabs
          label="Filter recipients"
          value={filter}
          onChange={setFilter}
          items={[
            { value: "all", label: "All", count: count("all") },
            { value: "active", label: "Active", count: count("active") },
            { value: "inactive", label: "Inactive", count: count("inactive") },
            { value: "unenrolled", label: "Not enrolled", count: count("unenrolled") },
          ]}
        />
        <SearchPill value={query} onChange={setQuery} label="Find a recipient by name or wallet" placeholder="Find by name or wallet…" />
      </FilterRow>

      {rows.length === 0 ? (
        <div className="mt-6">
          <Empty title="No recipients match">Try another filter or search.</Empty>
        </div>
      ) : (
        <table className="mt-6 w-full border-separate border-spacing-0 text-left text-[13px]">
          <thead className="hidden md:table-header-group">
            <tr className={theadRow}>
              <th scope="col">Recipient</th>
              <th scope="col">Status</th>
              <th scope="col">Last claimed</th>
              <th scope="col" className="!text-right">Voucher left</th>
              <th scope="col" className="!text-right">Claimed to date</th>
              <th scope="col">Enrolled by</th>
              <th scope="col" className="!text-right">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((who) => {
              const r = rec(who);
              return (
                <tr key={who} className={tbodyRow}>
                  <td>
                    <div className="flex items-center gap-3">
                      <span className="grid size-10 flex-none place-items-center rounded-full bg-[var(--sheet)] text-[13px] font-semibold text-[var(--ink)]">{PARTY_INFO[who].name[0]}</span>
                      <div className="min-w-0">
                        <button className="block truncate text-left text-[14px] font-medium underline-offset-2 hover:underline" onClick={() => setOpen(who)}>
                          {PARTY_INFO[who].name}
                        </button>
                        <AddressLink address={s.parties[who].address} />
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 md:hidden">
                          {r ? <Status word={r.active ? "Active" : "Inactive"} /> : <span className="text-[var(--ink-soft)]">Not enrolled</span>}
                          {r && BigInt(r.voucherBalance) > 0n && <Amount raw={r.voucherBalance} />}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="hidden md:table-cell">{r ? <Status word={r.active ? "Active" : "Inactive"} /> : <span className="text-[var(--ink-soft)]">Not enrolled</span>}</td>
                  <td className="hidden tabular-nums md:table-cell">{r && r.lastClaimedCycle >= 0 ? `Cycle ${r.lastClaimedCycle}` : "–"}</td>
                  <td className="hidden text-right md:table-cell">
                    {r && BigInt(r.voucherBalance) > 0n ? <Cell2 top={<Amount raw={r.voucherBalance} />} sub={`cycle ${r.voucherCycle}`} /> : <span className="text-[var(--ink-soft)]">–</span>}
                  </td>
                  <td className="hidden text-right md:table-cell">{r ? <Amount raw={r.totalClaimed} /> : "–"}</td>
                  <td className="hidden md:table-cell">{r ? partyName(s, r.enrolledBy) : "–"}</td>
                  <td className="w-0 text-right">
                    <div className="flex justify-end gap-1">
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
                                      ? `${PARTY_INFO[who].name} loses the unspent voucher (${formatAmount(r.voucherBalance)} dUSDC) and can't claim until reactivated. The money stays in the vault.`
                                      : `${PARTY_INFO[who].name} can't claim or spend until reactivated.`,
                                  action: "Deactivate",
                                }
                              : undefined
                          }
                        />
                      )}
                      <Button variant="ghost" size="sm" onClick={() => setOpen(who)} className="hidden md:inline-flex">
                        History <Arrow />
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="mt-4 text-[12.5px] text-[var(--ink-soft)]">Pseudonymous but linkable: anyone can follow a wallet&apos;s activity, but no names are stored on-chain.</p>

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
