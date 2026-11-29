"use client";

import { Suspense, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageSkeleton, WithProgramme } from "@/components/console/shell";
import { useQueryParam } from "@/lib/client/use-query-param";
import { AddressLink, Amount, Empty, Section } from "@/components/rv/primitives";
import { CounterGlyph, DownloadGlyph, StampGlyph, StubGlyph, VaultGlyph } from "@/components/rv/glyphs";
import { FilterTabs, PageTop, Stat, StatStrip } from "@/components/rv/patterns";
import { formatAmount } from "@/lib/config";
import { Stub, isMoneyEntry } from "@/components/rv/stub";
import { download, reconciliationCsv, vendorSummary, vendorSummaryCsv } from "@/lib/client/csv";
import { partyName } from "@/lib/explain";
import type { AppState, ProgramState } from "@/lib/server/state";

type S = AppState & { program: ProgramState };
type Filter = "all" | "redeemed" | "rejected";

export default function LedgerPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <WithProgramme>{(s) => <Ledger s={s} />}</WithProgramme>
    </Suspense>
  );
}

function Ledger({ s }: { s: S }) {
  const [filterParam, setFilter] = useQueryParam<Filter>("show", ["all", "redeemed", "rejected"], "all");
  const filter = filterParam ?? "all";
  const [cycle, setCycle] = useState<string>("all");
  const money = s.ledger.filter(isMoneyEntry);
  const entries = money.filter((e) => (filter === "all" ? true : e.kind === filter));
  const summary = vendorSummary(s);
  const allMatch = summary.length > 0 && summary.every((v) => v.match || v.counterCount === 0);
  const counts = { all: money.length, redeemed: money.filter((e) => e.kind === "redeemed").length, rejected: money.filter((e) => e.kind === "rejected").length };

  return (
    <div>
      <PageTop title="Ledger" sub="Every redemption is a voucher stub joined to the payment it triggered. Rejections stay on the record." />

      <StatStrip>
        <Stat icon={VaultGlyph} label="Paid to vendors" value={formatAmount(s.program.totals.redeemed)} hint="dUSDC, vault to vendor in one step" live={counts.redeemed > 0} />
        <Stat icon={StubGlyph} label="Redemptions" value={counts.redeemed} hint="each joined to its payment" onClick={counts.redeemed ? () => setFilter("redeemed") : undefined} />
        <Stat icon={StampGlyph} label="Refused on-chain" value={counts.rejected} hint="kept on the record, never hidden" onClick={counts.rejected ? () => setFilter("rejected") : undefined} />
        <Stat icon={CounterGlyph} label="Vendors reconciled" value={`${summary.filter((v) => v.match || v.counterCount === 0).length} / ${summary.length}`} hint="events vs on-chain counters" />
      </StatStrip>

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <FilterTabs
            label="Show"
            value={filter}
            onChange={setFilter}
            className="mb-5"
            items={[
              { value: "all", label: "Everything", count: counts.all },
              { value: "redeemed", label: "Redemptions", count: counts.redeemed },
              { value: "rejected", label: "Refused", count: counts.rejected },
            ]}
          />
          {entries.length === 0 ? (
            <Empty title={filter === "rejected" ? "No rejected attempts yet" : "Nothing on the record yet"}>
              {filter === "rejected" ? "Try paying the Corner Shop from the vendor app, or claiming twice." : "Claims, payments and funding will appear here."}
            </Empty>
          ) : (
            <div className="ledger">
              {entries.map((e) => (
                <Stub key={`${e.signature}-${e.kind}`} e={e} s={s} />
              ))}
            </div>
          )}
        </div>

        <aside className="grid content-start gap-10">
          <Section title="Reconciliation">
            {summary.length === 0 ? (
              <p className="text-[14px] text-[var(--ink-soft)]">No vendors yet.</p>
            ) : (
              <>
                <ul className="divide-y divide-[var(--rule)] rounded-md bg-[var(--sheet)]">
                  {summary.map((v) => (
                    <li key={v.wallet} className="px-4 py-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="font-medium">{v.vendor}</span>
                        <Amount raw={v.counter} className="text-[14px]" />
                      </div>
                      <p className={`mt-0.5 text-[12.5px] ${v.match ? "text-[var(--forest)]" : "text-[var(--ink-soft)]"}`}>
                        {v.counterCount} redemption{v.counterCount === 1 ? "" : "s"} ·{" "}
                        {v.counterCount === 0 ? "nothing to reconcile" : v.match ? "events match the on-chain counter" : "older events beyond this page"}
                      </p>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[12.5px] text-[var(--ink-soft)]">
                  {allMatch ? "Every vendor's payments sum to the counter the program keeps." : "Counters are kept by the program on each vendor account."}
                </p>
              </>
            )}
          </Section>

          <Section title="Export">
            <div className="grid gap-3">
              <Select value={cycle} onValueChange={setCycle}>
                <SelectTrigger className="w-full bg-[var(--sheet)]" aria-label="Cycle to export">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All cycles</SelectItem>
                  {s.cycles.map((c) => (
                    <SelectItem key={c.index} value={String(c.index)}>
                      Cycle {c.index}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <ul className="divide-y divide-[var(--rule)] overflow-hidden rounded-md bg-[var(--sheet)]">
                {[
                  {
                    name: "Redemptions",
                    detail: "One row per payment, with its transaction",
                    run: async () => {
                      const c = cycle === "all" ? "all" : Number(cycle);
                      download(`reliefvault-redemptions-${cycle === "all" ? "all" : `cycle-${cycle}`}.csv`, await reconciliationCsv(s, c));
                    },
                  },
                  {
                    name: "Vendor summary",
                    detail: "Totals per vendor against the on-chain counter",
                    run: async () => download("reliefvault-vendor-summary.csv", vendorSummaryCsv(s)),
                  },
                ].map((f) => (
                  <li key={f.name}>
                    <button
                      onClick={f.run}
                      className="group flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-150 hover:bg-[var(--paper)]/60"
                    >
                      <span className="min-w-0">
                        <span className="block font-medium">{f.name} <span className="font-normal text-[var(--ink-soft)]">· CSV</span></span>
                        <span className="block text-[12.5px] text-[var(--ink-soft)]">{f.detail}</span>
                      </span>
                      <DownloadGlyph className="size-4 flex-none text-[var(--ink-soft)] transition-colors group-hover:text-[var(--forest)]" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
              <p className="text-[12.5px] text-[var(--ink-soft)]">
                Recipients appear as a salted hash, never a name.
              </p>
            </div>
          </Section>

          <Section title="Accounts">
            <dl className="grid gap-2 text-[13px]">
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--ink-soft)]">Programme</dt>
                <dd><AddressLink address={s.program.address} /></dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--ink-soft)]">Vault</dt>
                <dd><AddressLink address={s.program.vault} /></dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--ink-soft)]">Refunds locked to</dt>
                <dd className="text-right">
                  {partyName(s, s.program.refundTo)} <AddressLink address={s.program.refundTo} />
                </dd>
              </div>
            </dl>
          </Section>
        </aside>
      </div>
    </div>
  );
}
