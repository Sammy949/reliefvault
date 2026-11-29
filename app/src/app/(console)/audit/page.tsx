"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { WithProgramme } from "@/components/console/shell";
import { SignedAction } from "@/components/console/signed-action";
import { AddressLink, Empty, Status, TxLink } from "@/components/rv/primitives";
import { CycleGlyph, PassGlyph, StampGlyph, StubGlyph } from "@/components/rv/glyphs";
import { Cell2, FilterRow, FilterTabs, PageTop, Stat, StatStrip, tbodyRow, theadRow } from "@/components/rv/patterns";
import { cn } from "@/lib/utils";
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

type ResultFilter = "all" | "ok" | "rejected";

function Audit({ s }: { s: S }) {
  const [who, setWho] = useState<string>("all");
  const [result, setResult] = useState<ResultFilter>("all");
  const rows = useMemo(() => s.ledger.map((e) => rowFor(s, e)).filter((r): r is Row => r !== null), [s]);
  const byWho = rows.filter((r) => who === "all" || partyKey(s, r.actor) === who);
  const shown = byWho.filter((r) => result === "all" || (result === "ok") === r.ok);
  const refused = rows.filter((r) => !r.ok).length;
  const approvals = rows.filter((r) => /^Approved/.test(r.action)).length;

  return (
    <div>
      <PageTop title="Audit log" sub="Every administrative action, read from program events and failed transactions. Nothing here is typed by hand." />

      <StatStrip>
        <Stat icon={StampGlyph} label="Actions on record" value={rows.length} hint="from events and failed transactions" />
        <Stat icon={CycleGlyph} label="Approvals" value={approvals} hint="each by a second person" live={approvals > 0} />
        <Stat icon={StubGlyph} label="Refused by the program" value={refused} hint="wrong role or same person" onClick={refused ? () => setResult("rejected") : undefined} />
        <Stat icon={PassGlyph} label="People with keys" value={s.staff.filter((m) => m.party === "admin" || m.active).length} hint="admin plus active roles" />
      </StatStrip>

      <Team s={s} />

      <section className="mt-12">
        <FilterRow>
          <FilterTabs
            label="Filter by result"
            value={result}
            onChange={setResult}
            items={[
              { value: "all", label: "All", count: byWho.length },
              { value: "ok", label: "Accepted", count: byWho.filter((r) => r.ok).length },
              { value: "rejected", label: "Refused", count: byWho.filter((r) => !r.ok).length },
            ]}
          />
          <Select value={who} onValueChange={setWho}>
            <SelectTrigger className="h-9 w-full rounded-full border-0 bg-[var(--sheet)] sm:w-64" aria-label="Filter by person">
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
        </FilterRow>

        {shown.length === 0 ? (
          <div className="mt-6">
            <Empty title="No matching actions">Try another person or result.</Empty>
          </div>
        ) : (
          <table className="mt-6 w-full border-separate border-spacing-0 text-left text-[13px]">
            <thead className="hidden md:table-header-group">
              <tr className={theadRow}>
                <th scope="col">Action</th>
                <th scope="col">Who</th>
                <th scope="col">When</th>
                <th scope="col">Result</th>
                <th scope="col" className="!text-right">Record</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const k = partyKey(s, r.actor);
                return (
                  <tr key={r.key} className={cn(tbodyRow, !r.ok && "[&>td]:bg-[#f5efec]")}>
                    <td className="max-w-[420px]">
                      <Cell2 top={<span className="font-medium">{r.action}</span>} sub={r.detail || undefined} className="[&>div:last-child]:whitespace-normal" />
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-[var(--ink-soft)] md:hidden">
                        <Status word={r.ok ? "Accepted" : "Rejected"} />
                        {r.actor ? partyName(s, r.actor) : "Anyone"} · {dateTime(r.time)}
                      </div>
                    </td>
                    <td className="hidden md:table-cell">{r.actor ? <Cell2 top={partyName(s, r.actor)} sub={k ? PARTY_INFO[k].title : undefined} /> : <span className="text-[var(--ink-soft)]">Anyone</span>}</td>
                    <td className="hidden tabular-nums text-[var(--ink-soft)] md:table-cell">{dateTime(r.time)}</td>
                    <td className="hidden md:table-cell">
                      <Status word={r.ok ? "Accepted" : "Rejected"} />
                    </td>
                    <td className="w-0 text-right">
                      <TxLink sig={r.sig} className={r.ok ? "" : "text-[var(--brick)]"}>
                        Tx
                      </TxLink>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function Team({ s }: { s: S }) {
  const { act, actor, pending } = useChain();
  const signingAsAdmin = actor === "admin";
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold">Who holds which key</h2>
        <p className="text-[12.5px] text-[var(--ink-soft)]">{signingAsAdmin ? "Signing as the admin: you can grant and revoke roles." : "Only the org admin can grant or revoke roles."}</p>
      </div>
      <table className="w-full border-separate border-spacing-0 text-left text-[13px]">
        <thead className="hidden md:table-header-group">
          <tr className={theadRow}>
            <th scope="col">Person</th>
            <th scope="col">Role on-chain</th>
            <th scope="col">Status</th>
            <th scope="col" className="!text-right">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {s.staff.map((m) => (
            <tr key={m.party} className={tbodyRow}>
              <td>
                <div className="flex items-center gap-3">
                  <span className="grid size-9 flex-none place-items-center rounded-full bg-[var(--sheet)] text-[12px] font-semibold">
                    {PARTY_INFO[m.party].name
                      .split(" ")
                      .map((w) => w[0])
                      .join("")}
                  </span>
                  <div className="min-w-0">
                    <Cell2 top={<span className="font-medium">{PARTY_INFO[m.party].name}</span>} sub={<AddressLink address={m.address} />} />
                    <p className="mt-1 text-[12px] text-[var(--ink-soft)] md:hidden">
                      {m.party === "admin" ? "Org admin" : m.role ? `${m.role}${m.active ? "" : ", revoked"}` : "No role"}
                    </p>
                  </div>
                </div>
              </td>
              <td className="hidden md:table-cell">{m.party === "admin" ? "Org admin · assigns roles, holds none" : (m.role ?? "None")}</td>
              <td className="hidden md:table-cell">{m.party === "admin" ? <Status word="Active" /> : m.role ? <Status word={m.active ? "Active" : "Revoked"} /> : "–"}</td>
              <td className="w-0 text-right">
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
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[12.5px] text-[var(--ink-soft)]">The program enforces distinct keys, not distinct people.</p>
    </section>
  );
}
