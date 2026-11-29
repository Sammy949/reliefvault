"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { WithProgramme } from "@/components/console/shell";
import { SignedAction } from "@/components/console/signed-action";
import { AddressLink, Empty, PageHeader, Section, Status, TxLink } from "@/components/rv/primitives";
import { dateTime } from "@/components/rv/stub";
import { useChain } from "@/lib/client/chain";
import { explain, INSTRUCTION_LABEL, partyKey, partyName } from "@/lib/explain";
import { formatAmount } from "@/lib/config";
import { PARTY_INFO, STAFF, STAFF_ROLE, type Staff } from "@/lib/parties";
import type { AppState, LedgerEntry, ProgramState } from "@/lib/server/state";

type S = AppState & { program: ProgramState };

export default function AuditPage() {
  return <WithProgramme>{(s) => <Audit s={s} />}</WithProgramme>;
}

type Row = { key: string; time: number | null; actor: string | null; action: string; detail: string; ok: boolean; sig: string };

function rowFor(s: S, e: LedgerEntry): Row | null {
  const key = `${e.signature}-${e.kind}`;
  const base = { key, time: e.time, sig: e.signature, ok: true };
  const n = (a: string) => partyName(s, a);
  switch (e.kind) {
    case "programCreated":
      return { ...base, actor: e.actor, action: "Created programme", detail: `Refunds locked to ${n(e.refundTo)}` };
    case "cyclePlanned":
      return { ...base, actor: e.actor, action: `Planned cycle ${e.cycle}`, detail: `${formatAmount(e.entitlement)} dUSDC each` };
    case "cycleApproved":
      return { ...base, actor: e.actor, action: `Approved cycle ${e.cycle}`, detail: "" };
    case "cycleClosed":
      return { ...base, actor: null, action: `Closed cycle ${e.cycle}`, detail: `${formatAmount(e.lapsed)} dUSDC lapsed to the vault` };
    case "vendorProposed":
      return { ...base, actor: e.actor, action: "Proposed vendor", detail: n(e.vendor) };
    case "vendorApproved":
      return { ...base, actor: e.actor, action: "Approved vendor", detail: n(e.vendor) };
    case "vendorRevoked":
      return { ...base, actor: e.actor, action: "Revoked vendor", detail: n(e.vendor) };
    case "enrolled":
      return { ...base, actor: e.actor, action: "Enrolled recipient", detail: n(e.recipient) };
    case "roleSet":
      return { ...base, actor: s.parties.admin.address, action: "Granted role", detail: `${e.role} to ${n(e.key)}` };
    case "roleRevoked":
      return { ...base, actor: s.parties.admin.address, action: "Revoked role", detail: `${e.role} from ${n(e.key)}` };
    case "rejected": {
      // Only staff actions belong in the audit log; recipient and vendor attempts live in the ledger.
      const who = partyKey(s, e.actor);
      if (!who || !(STAFF as readonly string[]).includes(who)) return null;
      return { ...base, ok: false, actor: e.actor, action: INSTRUCTION_LABEL[e.instruction] ?? e.instruction, detail: `${e.error}: ${explain(e.error)}` };
    }
    default:
      return null;
  }
}

function Audit({ s }: { s: S }) {
  const [who, setWho] = useState<string>("all");
  const [result, setResult] = useState<string>("all");
  const rows = useMemo(() => s.ledger.map((e) => rowFor(s, e)).filter((r): r is Row => r !== null), [s]);
  const shown = rows.filter((r) => (who === "all" || partyKey(s, r.actor) === who) && (result === "all" || (result === "ok") === r.ok));

  return (
    <div>
      <PageHeader title="Audit log" lede="Every administrative action, read from program events and failed transactions. Nothing here is typed in by hand." />

      <Team s={s} />

      <Section
        title="Actions"
        className="mt-12"
        aside={
          <div className="flex flex-wrap gap-2">
            <Select value={who} onValueChange={setWho}>
              <SelectTrigger className="h-9 w-48 bg-[var(--sheet)]" aria-label="Filter by person">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Everyone</SelectItem>
                {STAFF.map((p) => (
                  <SelectItem key={p} value={p}>
                    {PARTY_INFO[p].name} · {PARTY_INFO[p].title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={result} onValueChange={setResult}>
              <SelectTrigger className="h-9 w-36 bg-[var(--sheet)]" aria-label="Filter by result">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All results</SelectItem>
                <SelectItem value="ok">Accepted</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
              </SelectContent>
            </Select>
          </div>
        }
      >
        {shown.length === 0 ? (
          <Empty title="No matching actions" />
        ) : (
          <div className="overflow-x-auto rounded-md bg-[var(--sheet)]">
            <Table className="min-w-[820px]">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-5">When</TableHead>
                  <TableHead>Who</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Detail</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead className="pr-5 text-right">Record</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((r) => {
                  const k = partyKey(s, r.actor);
                  return (
                    <TableRow key={r.key} className={r.ok ? "transition-colors duration-100 hover:bg-[var(--paper)]/45" : "bg-[#f5efec] hover:bg-[#f1e8e4]"}>
                      <TableCell className="py-3 pl-5 text-[13px] tabular-nums text-[var(--ink-soft)]">{dateTime(r.time)}</TableCell>
                      <TableCell className="py-3">
                        {r.actor ? (
                          <>
                            <p className="font-medium">{partyName(s, r.actor)}</p>
                            {k && <p className="text-[12px] text-[var(--ink-soft)]">{PARTY_INFO[k].title}</p>}
                          </>
                        ) : (
                          <span className="text-[var(--ink-soft)]">Anyone</span>
                        )}
                      </TableCell>
                      <TableCell className="py-3">{r.action}</TableCell>
                      <TableCell className="max-w-[360px] py-3 text-[13px] whitespace-normal text-[var(--ink-soft)]">{r.detail}</TableCell>
                      <TableCell className="py-3">
                        <Status word={r.ok ? "Accepted" : "Rejected"} />
                      </TableCell>
                      <TableCell className="py-3 pr-5 text-right">
                        <TxLink sig={r.sig} className={r.ok ? "" : "text-[var(--brick)]"}>Tx</TxLink>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Section>
    </div>
  );
}

function Team({ s }: { s: S }) {
  const { act, actor, pending } = useChain();
  const signingAsAdmin = actor === "admin";
  return (
    <Section title="Who holds which key">
      <div className="overflow-x-auto rounded-md bg-[var(--sheet)]">
        <Table className="min-w-[720px]">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-5">Person</TableHead>
              <TableHead>Key</TableHead>
              <TableHead>Role on-chain</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="pr-5 text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {s.staff.map((m) => (
              <TableRow key={m.party} className="transition-colors duration-100 hover:bg-[var(--paper)]/45">
                <TableCell className="py-3 pl-5 font-medium">{PARTY_INFO[m.party].name}</TableCell>
                <TableCell className="py-3">
                  <AddressLink address={m.address} />
                </TableCell>
                <TableCell className="py-3">{m.party === "admin" ? "Org admin (assigns roles, holds none)" : (m.role ?? "None")}</TableCell>
                <TableCell className="py-3">{m.party === "admin" ? <Status word="Active" /> : m.role ? <Status word={m.active ? "Active" : "Revoked"} /> : "–"}</TableCell>
                <TableCell className="py-3 pr-5 text-right">
                  {m.party !== "admin" && signingAsAdmin && m.active && (
                    <SignedAction
                      body={{ action: "revokeRole", key: m.party }}
                      label="Revoke"
                      variant="ghost"
                      size="sm"
                      compact
                      className="flex justify-end"
                      confirm={{
                        title: `Revoke ${PARTY_INFO[m.party].name}'s role?`,
                        body: `${PARTY_INFO[m.party].name} loses the ${m.role?.toLowerCase()} role on the next transaction. Anything they already planned or approved stays on the record. You can grant the role again later.`,
                        action: "Revoke role",
                      }}
                    />
                  )}
                  {m.party !== "admin" && signingAsAdmin && !m.active && (
                    <Button variant="ghost" size="sm" disabled={pending !== null} onClick={() => act({ action: "setRole", key: m.party, role: m.party as Exclude<Staff, "admin"> })}>
                      Grant {STAFF_ROLE[m.party as Exclude<Staff, "admin">]}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="mt-2 text-[12.5px] text-[var(--ink-soft)]">
        {signingAsAdmin
          ? "You are signing as the admin: you can grant and revoke roles. A revoked key loses its permissions on the next transaction."
          : "Only the org admin can grant or revoke roles. Switch to Ruth in the sidebar to try it."}{" "}
        The program enforces distinct keys, not distinct people.
      </p>
    </Section>
  );
}
