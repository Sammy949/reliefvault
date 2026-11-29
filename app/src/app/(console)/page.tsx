"use client";

import Link from "next/link";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { WithProgramme } from "@/components/console/shell";
import { VaultSlip } from "@/components/console/vault-slip";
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

      <VaultSlip p={p} />
      <p className="mt-4 text-[13.5px] text-[var(--ink-soft)]">
        <span className="tabular-nums font-medium text-[var(--ink)]">{p.activeRecipients}</span> active recipients ·{" "}
        <span className="tabular-nums font-medium text-[var(--ink)]">{approvedVendors}</span> approved vendor{approvedVendors === 1 ? "" : "s"} ·{" "}
        <Amount raw={p.totals.claimed} className="font-medium text-[var(--ink)]" /> issued to recipients so far
      </p>

      <div className="mt-12 grid items-start gap-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <WaitingOnYou s={s} />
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
      </div>

      <div className="mt-12 grid items-start gap-12 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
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
