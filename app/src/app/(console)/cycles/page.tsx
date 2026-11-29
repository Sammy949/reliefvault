"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { WithProgramme } from "@/components/console/shell";
import { SignedAction } from "@/components/console/signed-action";
import { Amount, Predict, Status, TxLink, type StatusWord } from "@/components/rv/primitives";
import { CycleGlyph, StampGlyph, StubGlyph, VaultGlyph } from "@/components/rv/glyphs";
import { PageTop, Stat, StatStrip } from "@/components/rv/patterns";
import { formatAmount } from "@/lib/config";
import { dateTime } from "@/components/rv/stub";
import { useChain } from "@/lib/client/chain";
import { phase, windowText, type Phase } from "@/lib/cycles";
import { explain, partyName, predict } from "@/lib/explain";
import { PARTY_INFO } from "@/lib/parties";
import type { AppState, CycleState, LedgerEntry, ProgramState } from "@/lib/server/state";

type S = AppState & { program: ProgramState };

export default function CyclesPage() {
  return <WithProgramme>{(s) => <Board s={s} />}</WithProgramme>;
}

const COLUMNS: { status: CycleState["status"]; title: string; note: string }[] = [
  { status: "Planned", title: "Planned", note: "Waiting for a second person in Finance" },
  { status: "Approved", title: "Approved", note: "Recipients can claim inside the window" },
  { status: "Closed", title: "Closed", note: "Unspent vouchers lapsed back to the vault" },
];

function Board({ s }: { s: S }) {
  return (
    <div>
      <PageTop title="Cycles" sub="Planned by a programme manager, approved by Finance. The planner can never approve.">
        <PlanCycleSheet s={s} />
      </PageTop>

      <StatStrip>
        <Stat icon={StampGlyph} label="Waiting for Finance" value={s.cycles.filter((c) => c.status === "Planned").length} hint="planned, not yet approved" live={s.cycles.some((c) => c.status === "Planned")} />
        <Stat icon={CycleGlyph} label="Open now" value={s.cycles.filter((c) => ["Open", "In grace"].includes(phase(c, s.program, s.now))).length} hint="recipients can claim" />
        <Stat icon={VaultGlyph} label="Issued" value={formatAmount(s.cycles.reduce((a, c) => a + BigInt(c.totalIssued), 0n))} hint="dUSDC across all cycles" />
        <Stat icon={StubGlyph} label="Lapsed to the vault" value={formatAmount(s.cycles.reduce((a, c) => a + BigInt(c.released), 0n))} hint="unspent vouchers released" />
      </StatStrip>

      <div className="grid gap-6 lg:grid-cols-3">
        {COLUMNS.map((col) => {
          const cycles = s.cycles.filter((c) => c.status === col.status).sort((a, b) => b.index - a.index);
          return (
            <section key={col.status} aria-labelledby={`col-${col.status}`} className="min-w-0">
              <div className="mb-3 flex items-baseline justify-between border-b border-[var(--rule)] pb-2">
                <h2 id={`col-${col.status}`} className="flex items-center gap-2 text-[15px] font-semibold">
                  <Status word={col.status} className="text-[15px] font-semibold" />
                </h2>
                <span className="text-[13px] tabular-nums text-[var(--ink-soft)]">{cycles.length}</span>
              </div>
              <p className="mb-4 text-[12.5px] text-[var(--ink-soft)]">{col.note}</p>
              <div className="grid gap-4">
                {cycles.length === 0 ? (
                  <p className="rounded-md border border-dashed border-[var(--rule)] px-4 py-6 text-center text-[13px] text-[var(--ink-faint)]">None</p>
                ) : (
                  cycles.map((c) => <CycleCard key={c.index} c={c} s={s} />)
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function phaseWord(ph: Phase): StatusWord | null {
  if (ph === "Open") return "Open";
  if (ph === "In grace") return "In grace";
  return null;
}

function CycleCard({ c, s }: { c: CycleState; s: S }) {
  const { actor } = useChain();
  const p = s.program;
  const ph = phase(c, p, s.now);
  const planned = s.ledger.find((e): e is Extract<LedgerEntry, { kind: "cyclePlanned" }> => e.kind === "cyclePlanned" && e.cycle === c.index);
  const approved = s.ledger.find((e): e is Extract<LedgerEntry, { kind: "cycleApproved" }> => e.kind === "cycleApproved" && e.cycle === c.index);
  const closed = s.ledger.find((e): e is Extract<LedgerEntry, { kind: "cycleClosed" }> => e.kind === "cycleClosed" && e.cycle === c.index);
  const rejections = s.ledger.filter(
    (e): e is Extract<LedgerEntry, { kind: "rejected" }> => e.kind === "rejected" && e.instruction === "ApproveCycle" && e.cycle === c.index,
  );
  const issued = BigInt(c.totalIssued);
  const redeemed = BigInt(c.totalRedeemed);
  const pct = issued > 0n ? Number((redeemed * 1000n) / issued) / 10 : 0;
  const live = phaseWord(ph);

  return (
    <article className="overflow-hidden rounded-xl bg-[var(--sheet)]">
      <div className="px-5 pt-4 pb-4">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="font-display text-[24px] leading-none">Cycle {c.index}</h3>
          {live ? <Status word={live} /> : ph === "Scheduled" ? <span className="text-[13px] text-[var(--ink-soft)]">Opens {dateTime(c.opensTs)}</span> : ph === "Ended" ? <span className="text-[13px] text-[var(--ink-soft)]">Window ended</span> : null}
        </div>
        <p className="mt-2 text-[14px]">
          <Amount raw={c.entitlement} className="font-medium" /> <span className="text-[var(--ink-soft)]">per recipient</span>
        </p>
        <p className="mt-0.5 text-[12.5px] text-[var(--ink-soft)]">{windowText(c, p)}</p>

        {c.status !== "Planned" && (
          <div className="mt-4">
            <div className="flex justify-between text-[12.5px] text-[var(--ink-soft)]">
              <span>
                <span className="tabular-nums">{c.claimCount}</span> claimed · <span className="tabular-nums">{c.redemptionCount}</span> redemptions
              </span>
              <span className="tabular-nums">{pct.toFixed(0)}% spent</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--paper-deep)]" role="img" aria-label={`${pct.toFixed(0)} percent of issued vouchers spent`}>
              <div className="h-full rounded-full bg-[var(--forest)]" style={{ width: `${Math.min(100, pct)}%` }} />
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-[13px]">
              <div>
                <dt className="text-[var(--ink-soft)]">Issued</dt>
                <dd><Amount raw={c.totalIssued} /></dd>
              </div>
              <div>
                <dt className="text-[var(--ink-soft)]">Paid to vendors</dt>
                <dd><Amount raw={c.totalRedeemed} /></dd>
              </div>
              {c.status === "Closed" && (
                <div className="col-span-2">
                  <dt className="text-[var(--ink-soft)]">Lapsed back to the vault</dt>
                  <dd><Amount raw={c.released} /></dd>
                </div>
              )}
            </dl>
          </div>
        )}
      </div>

      {/* Two people, side by side. */}
      <div className="grid grid-cols-2 border-t border-[var(--rule)] text-[13px]">
        <div className="px-5 py-3">
          <p className="text-[12px] text-[var(--ink-soft)]">Planned by</p>
          <p className="font-medium">{partyName(s, c.plannedBy)}</p>
          {planned && <TxLink sig={planned.signature} className="text-[12px]">Plan tx</TxLink>}
        </div>
        <div className="border-l border-[var(--rule)] px-5 py-3">
          <p className="text-[12px] text-[var(--ink-soft)]">Approved by</p>
          {c.approvedBy ? (
            <>
              <p className="font-medium">{partyName(s, c.approvedBy)}</p>
              {approved && <TxLink sig={approved.signature} className="text-[12px]">Approval tx</TxLink>}
            </>
          ) : (
            <p className="text-[var(--ink-faint)]">Awaiting Finance</p>
          )}
        </div>
      </div>

      {rejections.length > 0 && (
        <ul className="border-t border-[var(--rule)] bg-[#f5efec] px-5 py-3 text-[12.5px]">
          {rejections.map((r) => (
            <li key={r.signature} className="py-0.5">
              <span className="font-medium text-[var(--brick)]">Rejected:</span> {r.actor ? partyName(s, r.actor) : "Someone"} tried to approve. {explain(r.error)}{" "}
              <TxLink sig={r.signature} className="text-[var(--brick)]">Tx</TxLink>
            </li>
          ))}
        </ul>
      )}

      {c.status === "Planned" && (
        <div className="border-t border-[var(--rule)] px-5 py-4">
          <SignedAction body={{ action: "approveCycle", actor, index: c.index }} label={`Approve cycle ${c.index}`} />
        </div>
      )}
      {c.status === "Approved" && ph === "Ended" && (
        <div className="border-t border-[var(--rule)] px-5 py-4">
          <SignedAction body={{ action: "closeCycle", index: c.index }} label="Close cycle" variant="outline" showSigner={false} />
          <p className="mt-2 text-[12.5px] text-[var(--ink-soft)]">Anyone can close a cycle after its grace ends. Unspent vouchers lapse and stop being reserved.</p>
        </div>
      )}
      {closed && (
        <div className="border-t border-[var(--rule)] px-5 py-3 text-[12.5px] text-[var(--ink-soft)]">
          Closed {dateTime(closed.time)} · <TxLink sig={closed.signature}>Close tx</TxLink>
        </div>
      )}
    </article>
  );
}

function PlanCycleSheet({ s }: { s: S }) {
  const { act, actor, pending } = useChain();
  const [open, setOpen] = useState(false);
  const [entitlement, setEntitlement] = useState("50");
  const [opensIn, setOpensIn] = useState("0");
  const [length, setLength] = useState("1440");
  const next = s.program.cycleCount;
  const body = { action: "planCycle", actor, entitlement: Number(entitlement), opensInMinutes: Number(opensIn), lengthMinutes: Number(length) } as const;
  const total = Number(entitlement) * s.program.activeRecipients;
  const free = (Number(BigInt(s.program.vaultBalance) - BigInt(s.program.totals.outstandingVouchers)) / 1e6);
  const errors = {
    entitlement: !(Number(entitlement) > 0 && Number(entitlement) <= 100_000) ? "Enter an amount above 0." : null,
    opens: !(Number.isInteger(Number(opensIn)) && Number(opensIn) >= 0) ? "Whole minutes, 0 or more." : null,
    length: !(Number.isInteger(Number(length)) && Number(length) >= 1) ? "At least 1 minute." : null,
  };
  const invalid = Object.values(errors).some(Boolean);
  const short = !errors.entitlement && total > free;
  const warn = predict(s, actor, body) ?? (short ? `The vault has ${free.toLocaleString()} dUSDC free; this cycle needs ${total.toLocaleString()}. The program will reject it until the donor tops up.` : null);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button size="lg">Plan cycle {next}</Button>
      </SheetTrigger>
      <SheetContent className="w-full bg-[var(--sheet)] sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="font-display text-[26px] font-normal">Plan cycle {next}</SheetTitle>
          <SheetDescription>
            Signed by {PARTY_INFO[actor].name}. The vault must already hold enough free money to pay every active recipient. Finance approves it next.
          </SheetDescription>
        </SheetHeader>
        <form
          id="plan"
          className="grid gap-4 px-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (invalid) {
              const first = errors.entitlement ? "ent" : errors.opens ? "opens" : "len";
              document.getElementById(first)?.focus();
              return;
            }
            const r = await act(body);
            if (r.ok) setOpen(false);
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="ent">Entitlement per recipient (dUSDC)</Label>
            <Input id="ent" name="entitlement" autoComplete="off" inputMode="decimal" autoFocus value={entitlement} onChange={(e) => setEntitlement(e.target.value)} aria-invalid={!!errors.entitlement} aria-describedby={errors.entitlement ? "ent-err" : undefined} />
            {errors.entitlement && <p id="ent-err" className="text-[12.5px] text-[var(--brick)]">{errors.entitlement}</p>}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="opens">Opens in (minutes)</Label>
              <Input id="opens" name="opens-in" autoComplete="off" inputMode="numeric" value={opensIn} onChange={(e) => setOpensIn(e.target.value)} aria-invalid={!!errors.opens} aria-describedby={errors.opens ? "opens-err" : undefined} />
              {errors.opens && <p id="opens-err" className="text-[12.5px] text-[var(--brick)]">{errors.opens}</p>}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="len">Length (minutes)</Label>
              <Input id="len" name="length" autoComplete="off" inputMode="numeric" value={length} onChange={(e) => setLength(e.target.value)} aria-invalid={!!errors.length} aria-describedby={errors.length ? "len-err" : undefined} />
              {errors.length && <p id="len-err" className="text-[12.5px] text-[var(--brick)]">{errors.length}</p>}
            </div>
          </div>
          <p className="rounded-md bg-[var(--paper)] px-3 py-2.5 text-[13px] text-[var(--ink-soft)]">
            {s.program.activeRecipients} active recipients × {Number(entitlement) || 0} ={" "}
            <span className="font-medium tabular-nums text-[var(--ink)]">{Number.isFinite(total) ? total.toLocaleString() : "–"} dUSDC</span> must be free in the vault.
          </p>
        </form>
        <SheetFooter>
          <Button type="submit" form="plan" size="lg" disabled={pending !== null}>
            {pending === "planCycle" ? "Sending…" : `Plan as ${PARTY_INFO[actor].name.split(" ")[0]}`}
          </Button>
          <Predict text={warn} />
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
