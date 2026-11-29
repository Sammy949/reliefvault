"use client";

import { AnimatedAmount } from "@/components/rv/animated-amount";
import { Amount } from "@/components/rv/primitives";
import { TOKEN_SYMBOL, formatAmount } from "@/lib/config";
import type { ProgramState } from "@/lib/server/state";

type Part = { key: string; label: string; raw: bigint; swatch: string; note: string };

/**
 * The Overview's signature: the vault drawn as a voucher stub. The stub half
 * holds what is in the vault now; the counterfoil shows where every funded
 * dUSDC is, and checks that the parts add back up to the vault the program holds.
 */
export function VaultSlip({ p }: { p: ProgramState }) {
  const funded = BigInt(p.totals.funded);
  const vault = BigInt(p.vaultBalance);
  const reserved = BigInt(p.totals.outstandingVouchers);
  const refunded = BigInt(p.totals.refunded);
  // Money that left the vault to people: vendor payments, plus cash claims in cash mode.
  const paid = BigInt(p.totals.redeemed) + (p.voucherMode ? 0n : BigInt(p.totals.claimed));
  const free = vault > reserved ? vault - reserved : 0n;
  const balances = funded - paid - refunded === vault;

  const parts: Part[] = [
    { key: "paid", label: p.voucherMode ? "Paid to vendors" : "Paid out", raw: paid, swatch: "bg-[var(--forest)]", note: "left the vault" },
    { key: "reserved", label: "Reserved in vouchers", raw: reserved, swatch: "bg-[repeating-linear-gradient(135deg,var(--forest)_0_2px,#a9c2ae_2px_5px)]", note: "issued, not yet spent" },
    { key: "free", label: "Free for the next cycle", raw: free, swatch: "bg-[#c2d1bd]", note: "in the vault" },
    { key: "refunded", label: "Refunded to donor", raw: refunded, swatch: "bg-[#e6ebe3] shadow-[inset_0_0_0_1.5px_var(--ink-soft)]", note: "left the vault" },
  ];
  const total = funded > 0n ? funded : 1n;
  const pct = (v: bigint) => Number((v * 10000n) / total) / 100;

  return (
    <article className="stub vault-slip" aria-label="Where the programme's money is">
      <div className="stub-half flex flex-col justify-between gap-6 !py-6 !pl-6 sm:!pl-7">
        <div>
          <p className="text-[13px] text-[var(--ink-soft)]">In the vault</p>
          <p className="mt-2 font-display text-[54px] leading-[0.95] tabular-nums text-[var(--ink)] sm:text-[64px]">
            <AnimatedAmount raw={p.vaultBalance} />
          </p>
          <p className="mt-1.5 text-[14px] text-[var(--ink-soft)]">{TOKEN_SYMBOL}, held by the program, not by the NGO</p>
        </div>
        <p className="text-[13px] text-[var(--ink-soft)]">
          Funded by donors <Amount raw={funded} className="font-medium text-[var(--ink)]" />
        </p>
      </div>

      <div className="stub-half !py-6 !pr-6 sm:!pr-7">
        <p className="stub-kind">Where every {TOKEN_SYMBOL} is</p>
        {/* The track: one bar, four parts, widths in proportion to what was funded. */}
        <div className="mt-3 flex h-3 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={parts.map((x) => `${x.label} ${formatAmount(x.raw)}`).join(", ")}>
          {parts.map((x) =>
            x.raw > 0n ? <span key={x.key} className={`${x.swatch} h-full`} style={{ width: `max(3px, ${pct(x.raw)}%)` }} /> : null,
          )}
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4">
          {parts.map((x) => (
            <div key={x.key} className="min-w-0">
              <dt className="flex items-center gap-2 text-[13px] text-[var(--ink-soft)]">
                <span className={`${x.swatch} inline-block size-2.5 flex-none rounded-[3px]`} aria-hidden="true" />
                {x.label}
              </dt>
              <dd className="mt-1 pl-[18px] text-[18px] font-medium leading-tight">
                <Amount raw={x.raw} />
              </dd>
            </div>
          ))}
        </dl>
        <p className={`mt-5 text-[12.5px] ${balances ? "text-[var(--forest)]" : "text-[var(--ink-soft)]"}`}>
          {balances
            ? `Funded ${formatAmount(funded)} − paid ${formatAmount(paid)} − refunded ${formatAmount(refunded)} = the ${formatAmount(vault)} the vault holds.`
            : "Someone sent tokens straight to the vault account, so it holds more than was funded through the program."}
        </p>
      </div>
    </article>
  );
}
