"use client";

import { Fragment, useState } from "react";
import { WithProgramme } from "@/components/console/shell";
import { ActingNote, SignedAction } from "@/components/console/signed-action";
import { AddressLink, Amount, Empty, Status, TxLink } from "@/components/rv/primitives";
import { CounterGlyph, StampGlyph, StubGlyph, VaultGlyph } from "@/components/rv/glyphs";
import { Cell2, FilterRow, FilterTabs, PageTop, SearchPill, Stat, StatStrip, tbodyRow, theadRow } from "@/components/rv/patterns";
import { useChain } from "@/lib/client/chain";
import { explain, partyName } from "@/lib/explain";
import { formatAmount } from "@/lib/config";
import { PARTY_INFO, VENDORS } from "@/lib/parties";
import type { AppState, LedgerEntry, ProgramState, VendorState } from "@/lib/server/state";

type S = AppState & { program: ProgramState };
type Filter = "all" | "Approved" | "Proposed" | "Revoked";

export default function VendorsPage() {
  return <WithProgramme>{(s) => <Vendors s={s} />}</WithProgramme>;
}

/** Sum of Redeemed events per vendor wallet, from the record we can see. */
export function eventTotals(s: AppState, wallet: string) {
  const rows = s.ledger.filter((e): e is Extract<LedgerEntry, { kind: "redeemed" }> => e.kind === "redeemed" && e.vendor === wallet);
  return { count: rows.length, total: rows.reduce((a, e) => a + BigInt(e.amount), 0n) };
}

function Vendors({ s }: { s: S }) {
  const { actor } = useChain();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const unlisted = VENDORS.filter((v) => !s.vendors.some((x) => x.party === v));
  const count = (st: Filter) => (st === "all" ? s.vendors.length : s.vendors.filter((v) => v.status === st).length);
  const paid = s.vendors.reduce((a, v) => a + BigInt(v.totalRedeemed), 0n);
  const redemptions = s.vendors.reduce((a, v) => a + v.redemptionCount, 0);
  const allMatch = s.vendors.every((v) => {
    const ev = eventTotals(s, v.wallet);
    return v.redemptionCount === 0 || (ev.total === BigInt(v.totalRedeemed) && ev.count === v.redemptionCount);
  });
  const q = query.trim().toLowerCase();
  const rows = s.vendors.filter(
    (v) => (filter === "all" || v.status === filter) && (!q || PARTY_INFO[v.party].name.toLowerCase().includes(q) || v.wallet.toLowerCase().includes(q)),
  );

  return (
    <div>
      <PageTop title="Vendors" sub="Proposed by a programme manager, approved by a second person in Finance." />

      <StatStrip>
        <Stat icon={CounterGlyph} label="Approved" value={count("Approved")} hint="can be paid now" live={count("Approved") > 0} />
        <Stat
          icon={StampGlyph}
          label="Waiting for Finance"
          value={count("Proposed")}
          hint={count("Proposed") ? "proposed, not yet approved" : "nothing waiting"}
          onClick={count("Proposed") ? () => setFilter("Proposed") : undefined}
        />
        <Stat icon={VaultGlyph} label="Paid to vendors" value={formatAmount(paid)} hint="dUSDC, straight from the vault" />
        <Stat icon={StubGlyph} label="Redemptions" value={redemptions} hint={allMatch ? "events match every vendor counter" : "some events are older than this page"} />
      </StatStrip>

      <ActingNote need="Finance" verb="approve vendors" />
      <FilterRow>
        <FilterTabs
          label="Filter vendors by status"
          value={filter}
          onChange={setFilter}
          items={(["all", "Approved", "Proposed", "Revoked"] as Filter[]).map((f) => ({ value: f, label: f === "all" ? "All" : f, count: count(f) }))}
        />
        <SearchPill value={query} onChange={setQuery} label="Search vendors" placeholder="Search vendors…" />
      </FilterRow>

      {rows.length === 0 ? (
        <div className="mt-6">
          <Empty title={s.vendors.length ? "No vendors match" : "No vendors yet"}>
            {s.vendors.length ? "Try another filter or search." : "A programme manager proposes the first vendor below."}
          </Empty>
        </div>
      ) : (
        <table className="mt-6 w-full border-separate border-spacing-0 text-left text-[13px]">
          <thead className="hidden md:table-header-group">
            <tr className={theadRow}>
              <th scope="col">Vendor</th>
              <th scope="col">Status</th>
              <th scope="col">Proposed by</th>
              <th scope="col">Approved by</th>
              <th scope="col" className="!text-right">
                Paid
              </th>
              <th scope="col" className="!text-right">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((v) => (
              <VendorRow key={v.party} v={v} s={s} actor={actor} />
            ))}
          </tbody>
        </table>
      )}

      <section className="mt-14 max-w-[680px]">
        <h2 className="text-[15px] font-semibold">Propose a vendor</h2>
        <p className="mt-1 mb-4 text-[13.5px] text-[var(--ink-soft)]">The Corner Shop is kept off the programme on purpose, so you can watch a payment to it get refused.</p>
        {unlisted.length === 0 ? (
          <p className="text-[14px] text-[var(--ink-soft)]">Every demo vendor has been proposed.</p>
        ) : (
          <ul className="divide-y divide-[var(--rule)] rounded-xl bg-[var(--sheet)]">
            {unlisted.map((v) => (
              <li key={v} className="flex flex-wrap items-center justify-between gap-4 px-4 py-3">
                <Cell2 top={<span className="font-medium">{PARTY_INFO[v].name}</span>} sub={<AddressLink address={s.parties[v].address} />} />
                <SignedAction body={{ action: "proposeVendor", actor, vendor: v }} label="Propose" variant="outline" size="sm" compact />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function VendorRow({ v, s, actor }: { v: VendorState; s: S; actor: ReturnType<typeof useChain>["actor"] }) {
  const ev = eventTotals(s, v.wallet);
  const matches = ev.total === BigInt(v.totalRedeemed) && ev.count === v.redemptionCount;
  const proposedTx = s.ledger.find((e) => e.kind === "vendorProposed" && e.vendor === v.wallet);
  const approvedTx = s.ledger.find((e) => e.kind === "vendorApproved" && e.vendor === v.wallet);
  const rejections = s.ledger.filter(
    (e): e is Extract<LedgerEntry, { kind: "rejected" }> => e.kind === "rejected" && e.instruction === "ApproveVendor" && e.accounts.includes(v.address),
  );
  const action =
    v.status === "Proposed" ? (
      <SignedAction body={{ action: "approveVendor", actor, vendor: v.party }} label="Approve" size="sm" compact />
    ) : v.status === "Approved" ? (
      <SignedAction
        body={{ action: "revokeVendor", actor, vendor: v.party }}
        label="Revoke"
        variant="ghost"
        size="sm"
        compact
        confirm={{
          title: `Revoke ${PARTY_INFO[v.party].name}?`,
          body: "Every payment to this vendor is refused from the next transaction. Revocation is final: a revoked vendor cannot be approved again on this programme.",
          action: "Revoke vendor",
        }}
      />
    ) : null;

  return (
    <Fragment>
      <tr className={tbodyRow}>
        <td>
          <div className="flex items-center gap-3">
            <span className="grid size-10 flex-none place-items-center rounded-xl bg-[var(--sheet)] text-[var(--ink)]">
              <CounterGlyph className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[14px] font-medium">{PARTY_INFO[v.party].name}</p>
              <AddressLink address={v.wallet} />
              {/* Phones: the columns fold under the name. */}
              <div className="mt-1.5 flex flex-wrap items-center gap-2 md:hidden">
                <Status word={v.status} />
                <Amount raw={v.totalRedeemed} className="text-[13px]" />
              </div>
            </div>
          </div>
        </td>
        <td className="hidden md:table-cell">
          <Status word={v.status} />
        </td>
        <td className="hidden md:table-cell">
          <Cell2 top={partyName(s, v.proposedBy)} sub={proposedTx ? <TxLink sig={proposedTx.signature}>Tx</TxLink> : undefined} />
        </td>
        <td className="hidden md:table-cell">
          {v.approvedBy ? (
            <Cell2 top={partyName(s, v.approvedBy)} sub={approvedTx ? <TxLink sig={approvedTx.signature}>Tx</TxLink> : undefined} />
          ) : (
            <span className="text-[var(--ink-soft)]">Awaiting Finance</span>
          )}
        </td>
        <td className="hidden text-right md:table-cell">
          <Cell2
            top={<Amount raw={v.totalRedeemed} />}
            sub={v.redemptionCount === 0 ? "no redemptions" : `${v.redemptionCount} redemption${v.redemptionCount === 1 ? "" : "s"}${matches ? " · matches counter" : ""}`}
          />
        </td>
        <td className="w-0 text-right">
          <div className="flex justify-end">{action}</div>
        </td>
      </tr>
      {rejections.length > 0 && (
        <tr>
          <td colSpan={6} className="border-b border-[var(--rule)] bg-[#f5efec] px-4 py-2 text-[12.5px]">
            {rejections.map((r) => (
              <p key={r.signature}>
                <span className="font-medium text-[var(--brick)]">Refused:</span> {r.actor ? partyName(s, r.actor) : "Someone"} tried to approve. {explain(r.error)}{" "}
                <TxLink sig={r.signature} className="text-[var(--brick)]">
                  Tx
                </TxLink>
              </p>
            ))}
          </td>
        </tr>
      )}
    </Fragment>
  );
}
