"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useChain } from "@/lib/client/chain";
import { predict } from "@/lib/explain";
import { PARTY_INFO } from "@/lib/parties";
import { PageHeader, Predict } from "@/components/rv/primitives";
import type { ActionBody } from "@/app/api/action/route";

/**
 * Signs as each role in turn so a fresh programme has something to look at.
 * Every step is a real devnet transaction by the right key.
 */
export const DEMO_SEED: { label: string; body: ActionBody }[] = [
  { label: "Kemi creates the programme; the donor deposits 2,000", body: { action: "create", actor: "manager", days: 30, graceMinutes: 10, voucherMode: true, fund: 2000 } },
  { label: "Musa enrols Amina", body: { action: "enrol", actor: "officer", recipient: "amina" } },
  { label: "Musa enrols Joseph", body: { action: "enrol", actor: "officer", recipient: "joseph" } },
  { label: "Musa enrols Grace", body: { action: "enrol", actor: "officer", recipient: "grace" } },
  { label: "Kemi proposes Lifeline Pharmacy", body: { action: "proposeVendor", actor: "manager", vendor: "pharmacy" } },
  { label: "Kemi proposes Market Grocer", body: { action: "proposeVendor", actor: "manager", vendor: "grocer" } },
  { label: "Daniel approves Lifeline Pharmacy", body: { action: "approveVendor", actor: "finance", vendor: "pharmacy" } },
  { label: "Kemi plans cycle 0 (50 each, open 1 day)", body: { action: "planCycle", actor: "manager", entitlement: 50, opensInMinutes: 0, lengthMinutes: 1440 } },
  { label: "Daniel approves cycle 0", body: { action: "approveCycle", actor: "finance", index: 0 } },
];

export function DemoSeeder({ onDone }: { onDone?: () => void }) {
  const { act } = useChain();
  const [step, setStep] = useState(-1);
  const [failed, setFailed] = useState<string | null>(null);
  const running = step >= 0 && step < DEMO_SEED.length;

  async function run() {
    setFailed(null);
    // The page swaps to the overview once the programme exists, so progress
    // lives in a persistent toast as well as this list.
    const id = toast.loading("Seeding the demo…", { duration: Infinity });
    for (let i = 0; i < DEMO_SEED.length; i++) {
      setStep(i);
      toast.loading(`Seeding ${i + 1} of ${DEMO_SEED.length}`, { id, description: DEMO_SEED[i].label, duration: Infinity });
      const r = await act(DEMO_SEED[i].body, { quiet: true });
      if (!r.ok) {
        setFailed(`${DEMO_SEED[i].label}: ${r.reason}`);
        toast.error("Seeding stopped", { id, description: `${DEMO_SEED[i].label}: ${r.reason}`, duration: 10000 });
        setStep(-1);
        return;
      }
    }
    setStep(DEMO_SEED.length);
    toast.success("Demo programme ready", { id, description: "Nine transactions, each signed by the right person.", duration: 6000 });
    onDone?.();
  }

  return (
    <div>
      <Button size="lg" variant="outline" onClick={run} disabled={running}>
        {running ? `Step ${step + 1} of ${DEMO_SEED.length}…` : "Seed a demo programme"}
      </Button>
      <ol className="mt-4 grid gap-1 text-[13px]">
        {DEMO_SEED.map((s, i) => (
          <li key={s.label} className={i < step || step === DEMO_SEED.length ? "text-[var(--forest)]" : i === step ? "font-medium text-[var(--ink)]" : "text-[var(--ink-soft)]"}>
            <span className="inline-block w-5 tabular-nums">{i + 1}.</span>
            {s.label}
          </li>
        ))}
      </ol>
      {failed && <p className="mt-3 text-[13px] text-[var(--brick)]">Stopped at {failed}</p>}
    </div>
  );
}

export function CreateProgramme() {
  const { state, act, actor, pending } = useChain();
  const [days, setDays] = useState("30");
  const [grace, setGrace] = useState("10");
  const [fund, setFund] = useState("2000");
  const [voucher, setVoucher] = useState(true);
  if (!state) return null;
  const body: ActionBody = { action: "create", actor, days: Number(days), graceMinutes: Number(grace), voucherMode: voucher, fund: Number(fund) };
  const warn = predict(state, actor, body);

  return (
    <div>
      <PageHeader
        title="No programme yet"
        lede="A programme manager creates a programme. The donor's refund address is fixed at creation and can never change: leftover money can only go back to them."
      />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <form
          className="rounded-md bg-[var(--sheet)] p-6"
          onSubmit={(e) => {
            e.preventDefault();
            act(body);
          }}
        >
          <h2 className="mb-4 text-[15px] font-semibold">Create a programme</h2>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="days">Length (days)</Label>
              <Input id="days" name="days" autoComplete="off" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="grace">Grace after each cycle (min)</Label>
              <Input id="grace" name="grace" autoComplete="off" inputMode="numeric" value={grace} onChange={(e) => setGrace(e.target.value)} />
            </div>
            <div className="col-span-2 grid gap-1.5">
              <Label htmlFor="fund">Donor&apos;s opening deposit (dUSDC)</Label>
              <Input id="fund" name="opening-deposit" autoComplete="off" inputMode="decimal" value={fund} onChange={(e) => setFund(e.target.value)} />
            </div>
          </div>
          <label className="mt-4 flex items-center gap-2 text-[14px]">
            <input type="checkbox" checked={voucher} onChange={(e) => setVoucher(e.target.checked)} className="size-4 accent-[var(--forest)]" />
            Voucher mode: money stays in the vault until a vendor is paid
          </label>
          <Button type="submit" className="mt-5 h-10 w-full" disabled={pending !== null}>
            Create as {PARTY_INFO[actor].name.split(" ")[0]}
          </Button>
          <Predict text={warn} />
        </form>
        <div>
          <h2 className="mb-1 text-[15px] font-semibold">Or seed the demo</h2>
          <p className="mb-4 max-w-[56ch] text-[14px] text-[var(--ink-soft)]">
            Runs nine real devnet transactions, each signed by the right person, so you can see the controls with data in them.
          </p>
          <DemoSeeder />
        </div>
      </div>
    </div>
  );
}
