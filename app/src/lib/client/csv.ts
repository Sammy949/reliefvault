import type { AppState, LedgerEntry } from "@/lib/server/state";
import { explorerTx, formatAmount } from "@/lib/config";
import { partyName } from "@/lib/explain";
import { PARTY_INFO } from "@/lib/parties";

function cell(v: string | number) {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(header: string[], rows: (string | number)[][]) {
  return [header, ...rows].map((r) => r.map(cell).join(",")).join("\n") + "\n";
}

/** Pseudonymous recipient reference: SHA-256(org salt + wallet), first 16 hex chars. */
async function ref(org: string, wallet: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${org}:${wallet}`)));
  return Array.from(bytes.slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
}

const plainAmount = (raw: string) => formatAmount(raw).replace(/,/g, "");

export async function reconciliationCsv(s: AppState, cycle: number | "all") {
  const rows = s.ledger.filter(
    (e): e is Extract<LedgerEntry, { kind: "redeemed" }> => e.kind === "redeemed" && (cycle === "all" || e.cycle === cycle),
  );
  const out = await Promise.all(
    [...rows].reverse().map(async (e) => [
      e.cycle,
      e.time ? new Date(e.time * 1000).toISOString() : "",
      partyName(s, e.vendor),
      e.vendor,
      await ref(s.org, e.recipient),
      plainAmount(e.amount),
      e.signature,
      explorerTx(e.signature),
    ]),
  );
  return toCsv(["cycle", "redeemed_at_utc", "vendor_name", "vendor_wallet", "recipient_ref", "amount", "tx_signature", "explorer_url"], out);
}

export function vendorSummary(s: AppState) {
  return s.vendors.map((v) => {
    const rows = s.ledger.filter((e): e is Extract<LedgerEntry, { kind: "redeemed" }> => e.kind === "redeemed" && e.vendor === v.wallet);
    const total = rows.reduce((a, e) => a + BigInt(e.amount), 0n);
    return {
      vendor: PARTY_INFO[v.party].name,
      wallet: v.wallet,
      count: rows.length,
      total,
      counter: BigInt(v.totalRedeemed),
      counterCount: v.redemptionCount,
      match: total === BigInt(v.totalRedeemed) && rows.length === v.redemptionCount,
    };
  });
}

export function vendorSummaryCsv(s: AppState) {
  return toCsv(
    ["vendor", "vendor_wallet", "redemption_count", "total_redeemed", "on_chain_counter", "match"],
    vendorSummary(s).map((v) => [v.vendor, v.wallet, v.count, plainAmount(v.total.toString()), plainAmount(v.counter.toString()), v.match ? "yes" : "no"]),
  );
}

export function download(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
