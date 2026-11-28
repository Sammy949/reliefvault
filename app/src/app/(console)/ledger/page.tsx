"use client";

import { useState } from "react";
import { DownloadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { WithProgramme } from "@/components/console/shell";
import { AddressLink, Amount, Empty, PageHeader, Section } from "@/components/rv/primitives";
import { Stub, isMoneyEntry } from "@/components/rv/stub";
import { download, reconciliationCsv, vendorSummary, vendorSummaryCsv } from "@/lib/client/csv";
import { partyName } from "@/lib/explain";
import type { AppState, ProgramState } from "@/lib/server/state";

type S = AppState & { program: ProgramState };
type Filter = "all" | "redeemed" | "rejected";

export default function LedgerPage() {
  return <WithProgramme>{(s) => <Ledger s={s} />}</WithProgramme>;
}

function Ledger({ s }: { s: S }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [cycle, setCycle] = useState<string>("all");
  const money = s.ledger.filter(isMoneyEntry);
  const entries = money.filter((e) => (filter === "all" ? true : e.kind === filter));
  const summary = vendorSummary(s);
  const allMatch = summary.length > 0 && summary.every((v) => v.match || v.counterCount === 0);
  const counts = { all: money.length, redeemed: money.filter((e) => e.kind === "redeemed").length, rejected: money.filter((e) => e.kind === "rejected").length };

  return (
    <div>
      <PageHeader
        title="Ledger"
        lede="Every redemption is a voucher stub joined to the payment it triggered. The donor, the NGO and the vendor read the same record. Rejected attempts stay on it."
      />

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <div role="group" aria-label="Show" className="mb-4 flex gap-5 border-b border-[var(--rule)] text-[14px]">
            {(["all", "redeemed", "rejected"] as const).map((f) => (
              <button
                key={f}
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className="-mb-px border-b-2 border-transparent pb-2 text-[var(--ink-soft)] hover:text-[var(--ink)] aria-pressed:border-[var(--ink)] aria-pressed:font-semibold aria-pressed:text-[var(--ink)]"
              >
                {f === "all" ? "Everything" : f === "redeemed" ? "Redemptions" : "Rejected"}{" "}
                <span className="tabular-nums text-[12px] font-normal text-[var(--ink-faint)]">{counts[f]}</span>
              </button>
            ))}
          </div>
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
              <Button
                onClick={async () => {
                  const c = cycle === "all" ? "all" : Number(cycle);
                  download(`reliefvault-redemptions-${cycle === "all" ? "all" : `cycle-${cycle}`}.csv`, await reconciliationCsv(s, c));
                }}
              >
                <DownloadIcon /> Redemptions CSV
              </Button>
              <Button variant="outline" onClick={() => download("reliefvault-vendor-summary.csv", vendorSummaryCsv(s))}>
                <DownloadIcon /> Vendor summary CSV
              </Button>
              <p className="text-[12.5px] text-[var(--ink-soft)]">
                One row per payment with its transaction signature. Recipients appear as a salted hash, never a name.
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
