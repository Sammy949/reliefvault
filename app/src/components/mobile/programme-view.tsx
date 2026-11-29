"use client";

import Link from "next/link";
import { Logo } from "@/components/rv/logo";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { formatAmount, TOKEN_DECIMALS, TOKEN_SYMBOL } from "@/lib/config";
import { AddressLink, Status } from "@/components/rv/primitives";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Gate, type Live } from "./shared";

const chartConfig = {
  issued: { label: "Issued", color: "#6ee7b7" },
  redeemed: { label: "Redeemed", color: "var(--forest)" },
} satisfies ChartConfig;

const units = (raw: string) => Number(BigInt(raw)) / 10 ** TOKEN_DECIMALS;

export function ProgrammeView() {
  return (
    <div className="mx-auto w-full max-w-[960px] px-4 py-6 md:px-8 md:py-10">
      <header className="mb-8">
        <Link href="/" aria-label="ReliefVault console" className="inline-block rounded-lg">
          <Logo />
        </Link>
        <h1 className="mt-6 text-[22px] leading-tight font-semibold tracking-[-0.01em]">Public programme record</h1>
        <p className="mt-1 max-w-[62ch] text-[14px] text-[var(--ink-soft)]">Funded, issued and paid, cycle by cycle. Every figure is read from the chain.</p>
        <p className="mt-1 max-w-[62ch] text-[13px] text-[var(--ink-soft)]">Totals only. Pseudonymous but linkable; no personal data is on-chain.</p>
      </header>
      <Gate>{(s) => <Body s={s} />}</Gate>
    </div>
  );
}

function Body({ s }: { s: Live }) {
  const p = s.program;
  const approvedVendors = s.vendors.filter((v) => v.status === "Approved").length;
  const money: [string, string, string?][] = [
    ["Funded", p.totals.funded],
    ["Issued to recipients", p.totals.claimed, "Claimed as vouchers"],
    ["Redeemed at vendors", p.totals.redeemed],
    ["Refunded", p.totals.refunded],
    ["Vault balance", p.vaultBalance],
    ["Vouchers reserved", p.totals.outstandingVouchers, "Issued, not yet spent"],
  ];
  const data = s.cycles.map((c) => ({ cycle: `Cycle ${c.index}`, issued: units(c.totalIssued), redeemed: units(c.totalRedeemed) }));
  return (
    <div className="space-y-10">
      <section aria-labelledby="totals">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h1 id="totals" className="text-[15px] font-semibold">
            Programme totals
          </h1>
          <p className="text-[13px] text-[var(--ink-soft)]">
            Programme account <AddressLink address={p.address} /> · devnet
          </p>
        </div>
        <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-md bg-[var(--rule)] min-[480px]:grid-cols-2 md:grid-cols-4">
          {money.map(([label, raw, note]) => (
            <div key={label} className="bg-[var(--sheet)] px-4 py-4">
              <dt className="text-[13px] text-[var(--ink-soft)]">{label}</dt>
              <dd className="mt-1 text-[20px] font-semibold tracking-[-0.015em] leading-tight tabular-nums">
                {formatAmount(raw)} <span className="font-sans text-[13px] text-[var(--ink-soft)]">{TOKEN_SYMBOL}</span>
              </dd>
              {note && <dd className="text-[12px] text-[var(--ink-faint)]">{note}</dd>}
            </div>
          ))}
          <div className="bg-[var(--sheet)] px-4 py-4">
            <dt className="text-[13px] text-[var(--ink-soft)]">Approved vendors</dt>
            <dd className="mt-1 text-[20px] font-semibold tracking-[-0.015em] leading-tight tabular-nums">{approvedVendors}</dd>
          </div>
          <div className="bg-[var(--sheet)] px-4 py-4">
            <dt className="text-[13px] text-[var(--ink-soft)]">Active recipients</dt>
            <dd className="mt-1 text-[20px] font-semibold tracking-[-0.015em] leading-tight tabular-nums">{p.activeRecipients}</dd>
            <dd className="text-[12px] text-[var(--ink-faint)]">Count only</dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="cycles">
        <h2 id="cycles" className="mb-1 text-[15px] font-semibold">
          Cycles
        </h2>
        <p className="mb-3 text-[13px] text-[var(--ink-soft)]">Amounts in {TOKEN_SYMBOL}. Lapsed is value from unspent vouchers released back to the vault.</p>
        {s.cycles.length === 0 ? (
          <p className="rounded-md bg-[var(--sheet)] px-4 py-6 text-[14px] text-[var(--ink-soft)]">No cycles planned yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-md bg-[var(--sheet)]">
            <table className="w-full text-[13px] tabular-nums">
              <thead>
                <tr className="text-left text-[var(--ink-soft)]">
                  <th scope="col" className="px-3 py-2.5 font-medium">Cycle</th>
                  <th scope="col" className="px-2 py-2.5 font-medium">Status</th>
                  <th scope="col" className="px-2 py-2.5 text-right font-medium">Entitlement</th>
                  <th scope="col" className="px-2 py-2.5 text-right font-medium">Claims</th>
                  <th scope="col" className="px-2 py-2.5 text-right font-medium">Issued</th>
                  <th scope="col" className="px-2 py-2.5 text-right font-medium">Redeemed</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">Lapsed</th>
                </tr>
              </thead>
              <tbody>
                {s.cycles.map((c) => (
                  <tr key={c.index} className="border-t border-[var(--rule)]">
                    <th scope="row" className="px-3 py-2.5 text-left font-medium">{c.index}</th>
                    <td className="px-2 py-2.5"><Status word={c.status} /></td>
                    <td className="px-2 py-2.5 text-right">{formatAmount(c.entitlement)}</td>
                    <td className="px-2 py-2.5 text-right">{c.claimCount}</td>
                    <td className="px-2 py-2.5 text-right">{formatAmount(c.totalIssued)}</td>
                    <td className="px-2 py-2.5 text-right">{formatAmount(c.totalRedeemed)}</td>
                    <td className="px-3 py-2.5 text-right">{formatAmount(c.released)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {data.some((d) => d.issued > 0 || d.redeemed > 0) && (
        <section aria-labelledby="chart">
          <h2 id="chart" className="mb-3 text-[15px] font-semibold">
            Issued and redeemed per cycle
          </h2>
          <div className="rounded-md bg-[var(--sheet)] px-2 py-4">
            <ChartContainer config={chartConfig} className="h-[220px] w-full" aria-label="Bar chart of issued and redeemed amounts per cycle. The table above has the same figures.">
              <BarChart data={data} margin={{ left: 0, right: 8 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="cycle" tickLine={false} axisLine={false} />
                <YAxis tickLine={false} axisLine={false} width={40} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <ChartLegend content={<ChartLegendContent />} />
                <Bar isAnimationActive={false} dataKey="issued" fill="var(--color-issued)" radius={2} maxBarSize={44} />
                <Bar isAnimationActive={false} dataKey="redeemed" fill="var(--color-redeemed)" radius={2} maxBarSize={44} />
              </BarChart>
            </ChartContainer>
          </div>
        </section>
      )}
    </div>
  );
}
