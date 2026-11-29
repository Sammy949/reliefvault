"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { WithProgramme } from "@/components/console/shell";
import { AnimatedAmount } from "@/components/rv/animated-amount";
import { CounterGlyph, PassGlyph, StubGlyph, VaultGlyph, StampGlyph } from "@/components/rv/glyphs";
import { PageTop, Stat, StatStrip } from "@/components/rv/patterns";
import { Amount, Arrow, Empty, Section, Status } from "@/components/rv/primitives";
import { ActivityTable, toActivity, type Activity } from "@/components/rv/activity";
import { dateTime } from "@/lib/time";
import { vendorSummary } from "@/lib/client/csv";
import { useChain } from "@/lib/client/chain";
import { duration, liveCycle, phase } from "@/lib/cycles";
import { partyName } from "@/lib/explain";
import { PARTY_INFO } from "@/lib/parties";
import { TOKEN_DECIMALS, formatAmount } from "@/lib/config";
import type { AppState, LedgerEntry, ProgramState } from "@/lib/server/state";

type S = AppState & { program: ProgramState };

const chartConfig = {
  issued: { label: "Issued", color: "var(--chart-2)" },
  redeemed: { label: "Paid to vendors", color: "var(--chart-1)" },
} satisfies ChartConfig;

const toNum = (raw: string) => Number(BigInt(raw)) / 10 ** TOKEN_DECIMALS;

export default function OverviewPage() {
  return <WithProgramme>{(s) => <Overview s={s} />}</WithProgramme>;
}

function greeting(now: number) {
  const h = new Date(now * 1000).getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function Overview({ s }: { s: S }) {
  const { actor } = useChain();
  const p = s.program;
  const live = liveCycle(s.cycles, p, s.now);
  const recent = s.ledger
    .filter((e) => e.kind === "redeemed" || e.kind === "rejected" || e.kind === "claimed")
    .slice(0, 5)
    .map((e) => toActivity(s, e))
    .filter((a): a is Activity => a !== null);
  const approvedVendors = s.vendors.filter((v) => v.status === "Approved").length;
  const first = PARTY_INFO[actor].name.split(" ")[0];
  const ph = live ? phase(live, p, s.now) : null;

  return (
    <div>
      <PageTop
        title={`${greeting(s.now)}, ${first}`}
        sub={
          live
            ? `Cycle ${live.index} ${ph === "In grace" ? "is in grace" : "is open"} · ${duration((ph === "In grace" ? live.closesTs + p.grace : live.closesTs) - s.now)} left`
            : `No cycle open · programme runs to ${dateTime(p.endTs)}`
        }
      />

      <StatStrip>
        <Stat icon={VaultGlyph} label="In the vault" value={<AnimatedAmount raw={p.vaultBalance} />} hint={`of ${formatAmount(p.totals.funded)} dUSDC funded`} live />
        <Stat icon={CounterGlyph} label="Paid to vendors" value={formatAmount(p.totals.redeemed)} hint={`${approvedVendors} approved vendor${approvedVendors === 1 ? "" : "s"}`} />
        <Stat icon={StubGlyph} label="Reserved in vouchers" value={formatAmount(p.totals.outstandingVouchers)} hint="issued, not yet spent" />
        <Stat
          icon={PassGlyph}
          label={live ? `Claimed cycle ${live.index}` : "Recipients"}
          value={live ? `${live.claimCount} / ${p.activeRecipients}` : p.activeRecipients}
          hint={live ? undefined : "active"}
        />
        <Stat icon={StampGlyph} label="Rejected" value={s.ledger.filter((e) => e.kind === "rejected").length} />
      </StatStrip>

      <div className="grid gap-5 md:grid-cols-3">
        <ApprovalCard s={s} />
        <CounterCard s={s} />
        <ReconcileCard s={s} />
      </div>

      <div className="mt-12 grid items-start gap-12 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Section title="Latest activity" aside={<Link href="/ledger" className="hover:text-[var(--ink)]">Full ledger</Link>}>
          {recent.length === 0 ? (
            BigInt(p.totals.redeemed) > 0n ? (
              <Empty title="Older payments">
                <Amount raw={p.totals.redeemed} /> paid so far; those payments are older than this page loads.
              </Empty>
            ) : (
              <Empty title="No redemptions yet">Claims and payments show here.</Empty>
            )
          ) : (
            <div className="rounded-xl bg-[var(--sheet)]/60 px-1 py-1">
              <ActivityTable rows={recent} compact />
            </div>
          )}
        </Section>
        <Section title="Issued and paid, by cycle" aside={<Link href="/cycles" className="hover:text-[var(--ink)]">All cycles</Link>}>
          {s.cycles.length === 0 || s.cycles.every((c) => c.totalIssued === "0") ? (
            <Empty title="Nothing issued yet">Fills in as recipients claim and spend.</Empty>
          ) : (
            <div className="rounded-xl bg-[var(--sheet)] p-4">
              <ChartContainer config={chartConfig} className="aspect-auto h-60 w-full">
                <BarChart data={s.cycles.map((c) => ({ cycle: `Cycle ${c.index}`, issued: toNum(c.totalIssued), redeemed: toNum(c.totalRedeemed) }))} margin={{ left: 0, right: 8, top: 8 }} barGap={3}>
                  <CartesianGrid vertical={false} stroke="var(--rule)" />
                  <XAxis dataKey="cycle" tickLine={false} axisLine={false} tickMargin={8} />
                  <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={(v: number) => v.toLocaleString()} />
                  <ChartTooltip cursor={{ fill: "var(--paper)" }} content={<ChartTooltipContent />} />
                  <Bar isAnimationActive={false} dataKey="issued" fill="var(--color-issued)" radius={[4, 4, 0, 0]} maxBarSize={36} />
                  <Bar isAnimationActive={false} dataKey="redeemed" fill="var(--color-redeemed)" radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ChartContainer>
            </div>
          )}
        </Section>
      </div>
    </div>
  );
}

/** An action card: a tinted tile holding a small live piece of the real UI, then a title, a line and a link. */
function ActionCard({ tile, preview, title, body, href, cta }: { tile: string; preview: ReactNode; title: string; body: string; href: string; cta: string }) {
  return (
    <article className="flex flex-col rounded-2xl bg-[var(--sheet)] p-2">
      <div className={`relative grid h-56 place-items-center overflow-hidden rounded-xl px-6 ${tile}`}>{preview}</div>
      <div className="flex flex-1 flex-col px-3 pt-4 pb-3">
        <h2 className="text-[16px] font-semibold">{title}</h2>
        <p className="mt-1 flex-1 text-[13px] leading-relaxed text-[var(--ink-soft)]">{body}</p>
        <Link href={href} className="mt-4 inline-flex items-center gap-1.5 self-start text-[13px] font-medium text-[var(--ink)] hover:text-[var(--forest)]">
          {cta} <Arrow />
        </Link>
      </div>
    </article>
  );
}

/** A small white sheet inside a tile, lifted with one tight, low shadow. */
function Mini({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={`w-full max-w-[260px] rounded-xl bg-white/95 p-3.5 text-[12px] shadow-[0_1px_2px_rgba(21,32,26,0.08),0_6px_16px_-8px_rgba(21,32,26,0.18)] ${className ?? ""}`}>{children}</div>;
}

function ApprovalCard({ s }: { s: S }) {
  const { actor } = useChain();
  const planned = s.cycles.find((c) => c.status === "Planned");
  const c = planned ?? s.cycles[s.cycles.length - 1];
  const me = s.staff.find((x) => x.party === actor);
  const isFinance = me?.role === "Finance" && me.active;
  return (
    <ActionCard
      tile="bg-[linear-gradient(150deg,#cfe0c8,#eef3ea_70%)]"
      preview={
        c ? (
          <Mini>
            <div className="flex items-center justify-between">
              <span className="text-[15px] font-semibold tracking-[-0.01em] leading-none">Cycle {c.index}</span>
              <Status word={c.status} />
            </div>
            <p className="mt-1.5 text-[var(--ink-soft)]">
              <Amount raw={c.entitlement} /> per recipient
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-[var(--sheet)] p-2">
              <div>
                <p className="text-[11px] text-[var(--ink-soft)]">Planned by</p>
                <p className="truncate font-medium">{partyName(s, c.plannedBy)}</p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--ink-soft)]">Approved by</p>
                <p className="truncate font-medium">{c.approvedBy ? partyName(s, c.approvedBy) : "Awaiting"}</p>
              </div>
            </div>
          </Mini>
        ) : (
          <Mini>No cycle planned yet.</Mini>
        )
      }
      title={planned ? (isFinance ? `Approve cycle ${planned.index}` : `Cycle ${planned.index} needs Finance`) : "Plan the next cycle"}
      body={
        planned
          ? isFinance
            ? `${partyName(s, planned.plannedBy)} planned it, so you can approve.`
            : `${partyName(s, planned.plannedBy)} planned it, so someone in Finance must approve.`
          : "Set the amount and window; Finance approves."
      }
      href="/cycles"
      cta={planned ? "Open cycle" : "Plan a cycle"}
    />
  );
}

function CounterCard({ s }: { s: S }) {
  const last = s.ledger.find((e): e is Extract<LedgerEntry, { kind: "redeemed" }> => e.kind === "redeemed");
  return (
    <ActionCard
      tile="bg-[linear-gradient(150deg,#ead9c9,#f5eee6_70%)]"
      preview={
        last ? (
          <Mini>
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[var(--ink-soft)]">Payment · cycle {last.cycle}</span>
              <Status word="Redeemed" />
            </div>
            <p className="mt-2 text-[24px] leading-none font-semibold tracking-[-0.02em] tabular-nums">
              {formatAmount(last.amount)} <span className="text-[12px] font-normal text-[var(--ink-soft)]">dUSDC</span>
            </p>
            <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-[var(--sheet)] px-2.5 py-2">
              <span className="truncate font-medium">{partyName(s, last.recipient)}</span>
              <svg viewBox="0 0 16 16" className="size-3.5 flex-none text-[var(--ink-soft)]" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 8h10M9.5 4.5 13 8l-3.5 3.5" />
              </svg>
              <span className="truncate font-medium">{partyName(s, last.vendor)}</span>
            </div>
          </Mini>
        ) : (
          <Mini>No payments yet.</Mini>
        )
      }
      title="Pay a vendor"
      body="Scan a pass, confirm, and the vault pays the vendor in one transaction."
      href="/vendor"
      cta="Open vendor app"
    />
  );
}

function ReconcileCard({ s }: { s: S }) {
  const summary = vendorSummary(s).filter((v) => v.counterCount > 0 || v.count > 0);
  return (
    <ActionCard
      tile="bg-[linear-gradient(150deg,#d3dde2,#eef2f1_70%)]"
      preview={
        <Mini>
          <p className="text-[11px] text-[var(--ink-soft)]">Reconciliation</p>
          {summary.length === 0 ? (
            <p className="mt-1.5">Nothing yet.</p>
          ) : (
            <ul className="mt-1.5 divide-y divide-[var(--rule)]">
              {summary.slice(0, 3).map((v) => (
                <li key={v.wallet} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="truncate font-medium">{v.vendor}</span>
                  <span className="flex items-center gap-1.5 tabular-nums">
                    {formatAmount(v.counter.toString())}
                    <span className={v.match ? "text-[var(--forest)]" : "text-[var(--ink-soft)]"} aria-label={v.match ? "matches" : "older events"}>
                      {v.match ? "✓" : "…"}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Mini>
      }
      title="Reconcile and export"
      body="Payments match the program's own counters. Export as CSV."
      href="/ledger"
      cta="Open ledger"
    />
  );
}
