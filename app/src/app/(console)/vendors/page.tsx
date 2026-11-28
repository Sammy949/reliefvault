"use client";

import { Fragment } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { WithProgramme } from "@/components/console/shell";
import { ActingNote, SignedAction } from "@/components/console/signed-action";
import { AddressLink, Amount, Empty, PageHeader, Status, TxLink } from "@/components/rv/primitives";
import { useChain } from "@/lib/client/chain";
import { explain, partyName } from "@/lib/explain";
import { PARTY_INFO, VENDORS } from "@/lib/parties";
import type { AppState, LedgerEntry, ProgramState, VendorState } from "@/lib/server/state";

type S = AppState & { program: ProgramState };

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
  const unlisted = VENDORS.filter((v) => !s.vendors.some((x) => x.party === v));

  return (
    <div>
      <PageHeader
        title="Vendors"
        lede="A programme manager proposes a vendor; a second person in Finance approves it. Only approved vendors can be paid. Revoking is immediate and final."
      />

      {s.vendors.length === 0 ? (
        <Empty title="No vendors yet">A programme manager proposes the first vendor below.</Empty>
      ) : (
        <>
        <ActingNote need="Finance" verb="approve vendors" />
        <div className="overflow-x-auto rounded-md bg-[var(--sheet)]">
          <Table className="min-w-[880px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-5">Vendor</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Proposed by</TableHead>
                <TableHead>Approved by</TableHead>
                <TableHead className="text-right">Redemptions</TableHead>
                <TableHead className="text-right">Paid</TableHead>
                <TableHead>Record check</TableHead>
                <TableHead className="pr-5 text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {s.vendors.map((v) => (
                <VendorRow key={v.party} v={v} s={s} actor={actor} />
              ))}
            </TableBody>
          </Table>
        </div>
        </>
      )}

      <section className="mt-12 max-w-[640px]">
        <h2 className="text-[15px] font-semibold">Propose a vendor</h2>
        <p className="mt-1 mb-4 text-[14px] text-[var(--ink-soft)]">
          Demo vendors not yet on this programme. The Corner Shop is kept off the list on purpose so you can watch a payment to it get rejected.
        </p>
        {unlisted.length === 0 ? (
          <p className="text-[14px] text-[var(--ink-faint)]">Every demo vendor has been proposed.</p>
        ) : (
          <ul className="divide-y divide-[var(--rule)] rounded-md bg-[var(--sheet)]">
            {unlisted.map((v) => (
              <li key={v} className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
                <div>
                  <p className="font-medium">{PARTY_INFO[v].name}</p>
                  <AddressLink address={s.parties[v].address} />
                </div>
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

  return (
    <Fragment>
      <TableRow className="align-top hover:bg-transparent">
        <TableCell className="py-4 pl-5">
          <p className="font-medium">{PARTY_INFO[v.party].name}</p>
          <AddressLink address={v.wallet} />
        </TableCell>
        <TableCell className="py-4">
          <Status word={v.status} />
        </TableCell>
        <TableCell className="py-4">
          <p>{partyName(s, v.proposedBy)}</p>
          {proposedTx && <TxLink sig={proposedTx.signature} className="text-[12px]">Tx</TxLink>}
        </TableCell>
        <TableCell className="py-4">
          {v.approvedBy ? (
            <>
              <p>{partyName(s, v.approvedBy)}</p>
              {approvedTx && <TxLink sig={approvedTx.signature} className="text-[12px]">Tx</TxLink>}
            </>
          ) : (
            <span className="text-[var(--ink-faint)]">Awaiting Finance</span>
          )}
        </TableCell>
        <TableCell className="py-4 text-right tabular-nums">{v.redemptionCount}</TableCell>
        <TableCell className="py-4 text-right">
          <Amount raw={v.totalRedeemed} />
        </TableCell>
        <TableCell className="py-4 text-[13px]">
          {v.redemptionCount === 0 ? (
            <span className="text-[var(--ink-faint)]">Nothing to check</span>
          ) : matches ? (
            <span className="text-[var(--forest)]">Events match counter</span>
          ) : (
            <span className="text-[var(--ink-soft)]">Older events beyond this page</span>
          )}
        </TableCell>
        <TableCell className="py-4 pr-5 text-right">
          <div className="flex justify-end">
            {v.status === "Proposed" && <SignedAction body={{ action: "approveVendor", actor, vendor: v.party }} label="Approve" size="sm" compact />}
            {v.status === "Approved" && (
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
            )}
          </div>
        </TableCell>
      </TableRow>
      {rejections.length > 0 && (
        <TableRow className="hover:bg-transparent">
          <TableCell colSpan={8} className="bg-[#f5efec] px-5 py-2 text-[12.5px] whitespace-normal">
            {rejections.map((r) => (
              <p key={r.signature}>
                <span className="font-medium text-[var(--brick)]">Rejected:</span> {r.actor ? partyName(s, r.actor) : "Someone"} tried to approve. {explain(r.error)}{" "}
                <TxLink sig={r.signature} className="text-[var(--brick)]">Tx</TxLink>
              </p>
            ))}
          </TableCell>
        </TableRow>
      )}
    </Fragment>
  );
}
