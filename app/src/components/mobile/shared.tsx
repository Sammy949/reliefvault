"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { encode } from "uqr";
import { useChain } from "@/lib/client/chain";
import type { AppState, ProgramState } from "@/lib/server/state";
import type { RecipientParty } from "@/lib/parties";
import { Skeleton } from "@/components/ui/skeleton";

export type Live = AppState & { program: ProgramState };

/** Renders children only once a programme has been read; otherwise a calm, honest state. */
export function Gate({ children }: { children: (s: Live) => ReactNode }) {
  const { state, error, loading } = useChain();
  if (loading) {
    return (
      // Shaped like the screen that's coming: title, a big card, two rows.
      <div role="status" aria-busy="true" aria-label="Loading" className="space-y-3 px-4 py-6">
        <Skeleton className="h-3 w-28 rounded-full bg-[var(--paper-deep)]" />
        <Skeleton className="h-6 w-44 rounded-full bg-[var(--paper-deep)]" />
        <Skeleton className="mt-5 h-40 w-full rounded-xl bg-[var(--sheet)]" />
        <Skeleton className="h-14 w-full rounded-xl bg-[var(--sheet)]" />
        <Skeleton className="h-14 w-full rounded-xl bg-[var(--sheet)]" />
        <span className="sr-only">Loading the programme…</span>
      </div>
    );
  }
  if (!state) {
    return (
      <div role="alert" className="m-4 rounded-xl bg-[var(--brick-tint)] px-4 py-4 text-[14px]">
        <p className="font-medium text-[var(--brick)]">Couldn&apos;t read the programme.</p>
        <p className="mt-1 text-[var(--ink-soft)]">{error}</p>
        <p className="mt-1 text-[var(--ink-soft)]">It will keep retrying every few seconds.</p>
      </div>
    );
  }
  if (!state.program) {
    return (
      <div className="rounded-md bg-[var(--sheet)] px-4 py-6">
        <p className="font-medium">No programme yet.</p>
        <p className="mt-1 text-[14px] text-[var(--ink-soft)]">
          A programme manager must create one in the console first.{" "}
          <Link href="/" className="font-medium text-[var(--forest)] underline underline-offset-2">
            Open the console
          </Link>
        </p>
      </div>
    );
  }
  return <>{children(state as Live)}</>;
}

export function fmtDate(t: number | null) {
  if (!t) return "";
  return new Date(t * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function walletOf(s: AppState, party: string): string | null {
  const r = s.recipients.find((x) => x.party === party);
  if (r) return r.wallet;
  const p = (s.parties as Record<string, { address: string }>)[party];
  return p?.address ?? null;
}

/** Everything a counter or a pass needs to say about one recipient's voucher. */
export function recipientView(s: Live, who: RecipientParty) {
  const rec = s.recipients.find((r) => r.party === who) ?? null;
  const { grace } = s.program;
  const balance = rec ? BigInt(rec.voucherBalance) : 0n;
  const cycle = rec && rec.voucherCycle >= 0 ? (s.cycles.find((c) => c.index === rec.voucherCycle) ?? null) : null;
  const expiry = cycle ? cycle.closesTs + grace : null;
  const lapsed = expiry !== null && s.now >= expiry;
  const roundsLeft = rec
    ? s.cycles.filter((c) => c.index > rec.voucherCycle && (c.status === "Approved" || c.status === "Planned")).length
    : 0;
  const isOpen = (c: Live["cycles"][number]) => c.status === "Approved" && s.now >= c.opensTs && s.now < c.closesTs + grace;
  const openCycles = s.cycles.filter(isOpen);
  const claimable = rec && rec.active ? (openCycles.find((c) => c.index > rec.lastClaimedCycle) ?? null) : null;
  // The latest open cycle already claimed: what a second claim would target.
  const retryCycle = rec && !claimable ? (openCycles.filter((c) => c.index <= rec.lastClaimedCycle).sort((x, y) => y.index - x.index)[0] ?? null) : null;
  return { rec, balance, cycle, expiry, lapsed, roundsLeft, claimable, retryCycle, wallet: walletOf(s, who) };
}

/** QR as SVG: row runs merged into single rects, quiet zone of 2 modules. */
export function Qr({ value, label, className }: { value: string; label: string; className?: string }) {
  const { data, size } = encode(value, { ecc: "M", border: 2 });
  const rects: string[] = [];
  for (let y = 0; y < size; y++) {
    let x = 0;
    while (x < size) {
      if (!data[y][x]) {
        x++;
        continue;
      }
      let run = 1;
      while (x + run < size && data[y][x + run]) run++;
      rects.push(`M${x} ${y}h${run}v1h${-run}z`);
      x += run;
    }
  }
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className={className} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={rects.join("")} fill="#0f1d18" />
    </svg>
  );
}
