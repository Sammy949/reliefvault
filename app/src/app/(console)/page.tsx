"use client";

import Link from "next/link";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { WithProgramme } from "@/components/console/shell";
import { SignedAction } from "@/components/console/signed-action";
import { Amount, Empty, Figure, PageHeader, Section, Status } from "@/components/rv/primitives";
import { Stub, dateTime } from "@/components/rv/stub";
import { useChain } from "@/lib/client/chain";
import { duration, liveCycle, phase, windowText } from "@/lib/cycles";
import { partyName } from "@/lib/explain";
import { PARTY_INFO } from "@/lib/parties";
import { TOKEN_DECIMALS } from "@/lib/config";
import type { AppState, ProgramState } from "@/lib/server/state";

type S = AppState & { program: ProgramState };

const chartConfig = {
  issued: { label: "Issued", color: "var(--chart-2)" },
  redeemed: { label: "Paid to vendors", color: "var(--chart-1)" },
} satisfies ChartConfig;

const toNum = (raw: string) => Number(BigInt(raw)) / 10 ** TOKEN_DECIMALS;

export default function OverviewPage() {
  return <WithProgramme>{(s) => <Overview s={s} />}</WithProgramme>;
}

function Overview({ s }: { s: S }) {
  const p = s.program;
  const free = BigInt(p.vaultBalance) - BigInt(p.totals.outstandingVouchers);
  const live = liveCycle(s.cycles, p, s.now);
  const recent = s.ledger.filter((e) => e.kind === "redeemed" || e.kind === "rejected").slice(0, 4);
  const approvedVendors = s.vendors.filter((v) => v.status === "Approved").length;

  return (
    <div>
      <PageHeader
        title="Overview"
        lede={
          <>
            {p.voucherMode ? "Voucher" : "Cash"} programme created {dateTime(p.createdTs)} by {partyName(s, p.createdBy)}. Runs until {dateTime(p.endTs)}. Leftover money can only return to{" "}
            {partyName(s, p.refundTo)}.
          </>
        }
      />

      <div className="grid gap-x-16 gap-y-10 border-b border-[var(--rule)] pb-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div>
          <p className="text-[14px] text-[var(--ink-soft)]">In the vault</p>
          <p className="mt-1 font-display text-[52px] leading-none text-[var(--ink)] tabular-nums sm:text-[64px]">
            <Amount raw={p.vaultBalance} unitClassName="ml-2 font-sans text-[17px] tracking-normal" />
          </p>
          <p className="mt-3 max-w-[48ch] text-[14px] text-[var(--ink-soft)]">
            <Amount raw={p.totals.outstandingVouchers} className="font-medium text-[var(--ink)]" /> is reserved for vouchers already issued.{" "}
            <Amount raw={free > 0n ? free : 0n} className="font-medium text-[var(--ink)]" /> is free for the next cycle.
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-10 gap-y-7 self-end sm:grid-cols-3">
          <Figure label="Funded by donors">
            <Amount raw={p.totals.funded} />
          </Figure>
          <Figure label="Issued to recipients">
            <Amount raw={p.totals.claimed} />
          </Figure>
          <Figure label="Paid to vendors">
            <Amount raw={p.totals.redeemed} />
          </Figure>
          <Figure label="Refunded">
            <Amount raw={p.totals.refunded} />
          </Figure>
          <Figure label="Active recipients">
            <span className="tabular-nums">{p.activeRecipients}</span>
          </Figure>
          <Figure label="Approved vendors">
            <span className="tabular-nums">{approvedVendors}</span>
          </Figure>
        </dl>
      </div>

      <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="grid gap-12">
          <WaitingOnYou s={s} />
          <Section title="Issued and paid, by cycle" aside={<Link href="/cycles" className="hover:text-[var(--ink)]">All cycles</Link>}>
            {s.cycles.length === 0 ? (
              <Empty title="No cycles yet">A programme manager plans a cycle; Finance approves it before anyone can claim.</Empty>
            ) : s.cycles.every((c) => c.totalIssued === "0") ? (
              <Empty title="Nothing issued yet">The chart fills in as recipients claim and spend. Cycle {s.cycles[s.cycles.length - 1].index} is {s.cycles[s.cycles.length - 1].status.toLowerCase()}.</Empty>
            ) : (
              <ChartContainer config={chartConfig} className="aspect-auto h-56 w-full">
                <BarChart
                  data={s.cycles.map((c) => ({ cycle: `Cycle ${c.index}`, issued: toNum(c.totalIssued), redeemed: toNum(c.totalRedeemed) }))}
                  margin={{ left: 0, right: 8, top: 8 }}
                  barGap={3}
                >
                  <CartesianGrid vertical={false} stroke="var(--rule)" />
                  <XAxis dataKey="cycle" tickLine={false} axisLine={false} tickMargin={8} />
                  <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={(v: number) => v.toLocaleString()} />
                  <ChartTooltip cursor={{ fill: "var(--paper-deep)" }} content={<ChartTooltipContent />} />
                  <Bar isAnimationActive={false} dataKey="issued" fill="var(--color-issued)" radius={[3, 3, 0, 0]} maxBarSize={36} />
                  <Bar isAnimationActive={false} dataKey="redeemed" fill="var(--color-redeemed)" radius={[3, 3, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ChartContainer>
            )}
          </Section>
        </div>

        <div className="grid content-start gap-12">
          <Section title="Current cycle">
            {live ? (
              <div className="rounded-md bg-[var(--sheet)] p-5">
                <div className="flex items-baseline justify-between gap-4">
                  <p className="font-display text-[26px] leading-none">Cycle {live.index}</p>
                  <Status word={phase(live, p, s.now) === "In grace" ? "In grace" : "Open"} />
                </div>
                <p className="mt-2 text-[13px] text-[var(--ink-soft)]">{windowText(live, p)}</p>
                <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3">
                  <Figure label="Each">
                    <Amount raw={live.entitlement} />
                  </Figure>
                  <Figure label="Claimed">
                    <span className="tabular-nums">
                      {live.claimCount}
                      <span className="text-[0.7em] text-[var(--ink-soft)]"> / {p.activeRecipients}</span>
                    </span>
                  </Figure>
                  <Figure label={phase(live, p, s.now) === "In grace" ? "Grace ends in" : "Closes in"}>
                    {duration((phase(live, p, s.now) === "In grace" ? live.closesTs + p.grace : live.closesTs) - s.now)}
                  </Figure>
                </dl>
              </div>
            ) : (
              <Empty title="No cycle is open">
                {s.cycles.some((c) => c.status === "Planned") ? "A planned cycle is waiting for Finance approval." : "Plan the next cycle from the Cycles page."}
              </Empty>
            )}
          </Section>

          <Section title="Latest at the counter" aside={<Link href="/ledger" className="hover:text-[var(--ink)]">Full ledger</Link>}>
            {recent.length === 0 ? (
              BigInt(p.totals.redeemed) > 0n ? (
                <Empty title="Older than this page reads">
                  Vendors have been paid <Amount raw={p.totals.redeemed} /> in total, but those payments are older than the recent history this page loads.
                </Empty>
              ) : (
                <Empty title="No redemptions yet">When a recipient pays an approved vendor, the voucher and its payment appear here as one stub.</Empty>
              )
            ) : (
              <div className="ledger">
                {recent.map((e) => (
                  <Stub key={`${e.signature}-${e.kind}`} e={e} s={s} />
                ))}
              </div>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}

function WaitingOnYou({ s }: { s: S }) {
  const { actor } = useChain();
  const me = s.parties[actor].address;
  const first = PARTY_INFO[actor].name.split(" ")[0];
  const myRole = s.staff.find((x) => x.party === actor);
  const plannedCycles = s.cycles.filter((c) => c.status === "Planned");
  const proposedVendors = s.vendors.filter((v) => v.status === "Proposed");

  type Item = { key: string; title: string; who: string; action: React.ReactNode };
  const items: Item[] = [];
  if (myRole?.role === "Finance") {
    for (const c of plannedCycles)
      items.push({
        key: `c${c.index}`,
        title: `Approve cycle ${c.index}: ${(Number(BigInt(c.entitlement)) / 1e6).toLocaleString()} dUSDC each`,
        who: `Planned by ${partyName(s, c.plannedBy)}`,
        action: <SignedAction body={{ action: "approveCycle", actor, index: c.index }} label="Approve" size="sm" />,
      });
    for (const v of proposedVendors)
      items.push({
        key: `v${v.party}`,
        title: `Approve vendor ${PARTY_INFO[v.party].name}`,
        who: `Proposed by ${partyName(s, v.proposedBy)}`,
        action: <SignedAction body={{ action: "approveVendor", actor, vendor: v.party }} label="Approve" size="sm" />,
      });
  }

  const mineAwaiting =
    myRole?.role === "Programme manager"
      ? [...plannedCycles.filter((c) => c.plannedBy === me).map((c) => `Cycle ${c.index}`), ...proposedVendors.filter((v) => v.proposedBy === me).map((v) => PARTY_INFO[v.party].name)]
      : [];

  return (
    <Section title={`Waiting on ${first}`}>
      {items.length > 0 ? (
        <ul className="divide-y divide-[var(--rule)] rounded-md bg-[var(--sheet)]">
          {items.map((i) => (
            <li key={i.key} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 px-5 py-4">
              <div className="min-w-0">
                <p className="font-medium">{i.title}</p>
                <p className="text-[13px] text-[var(--ink-soft)]">{i.who}</p>
              </div>
              {i.action}
            </li>
          ))}
        </ul>
      ) : mineAwaiting.length > 0 ? (
        <Empty title="Nothing for you to approve">
          You proposed {mineAwaiting.join(", ")}. A second person in Finance has to approve; the program will not accept your own key.
        </Empty>
      ) : (
        <Empty title="Nothing waiting">
          {myRole?.role === "Finance"
            ? "No cycles or vendors are awaiting approval."
            : actor === "admin"
              ? "The admin assigns roles and can hold none. Switch to a staff member to act."
              : "Approvals go to Finance. Switch who you are acting as from the sidebar."}
        </Empty>
      )}
    </Section>
  );
}
