"use client";

import { useEffect, useRef, useState } from "react";
import { useChain, type ActResult } from "@/lib/client/chain";
import { partyName } from "@/lib/explain";
import { formatAmount, toRaw, TOKEN_SYMBOL } from "@/lib/config";
import { PARTY_INFO, RECIPIENTS, VENDORS, type RecipientParty, type VendorParty } from "@/lib/parties";
import { Amount, Empty, Mocked, TxLink } from "@/components/rv/primitives";
import { dateTime } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Gate, fmtDate, recipientView, walletOf, type Live } from "./shared";

type Tab = "redeem" | "payouts" | "cash";
type Step = "scan" | "recipient" | "amount" | "confirm" | "receipt";

const SHORT: Record<VendorParty, string> = { pharmacy: "Pharmacy", grocer: "Grocer", cornershop: "Corner shop" };
const BIG = "h-14 w-full text-[16px] font-medium";

export function VendorApp() {
  const [vendor, setVendor] = useState<VendorParty>("pharmacy");
  const [tab, setTab] = useState<Tab>("redeem");
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col md:border-x md:border-[var(--rule)]">
      <Gate>
        {(s) => (
          <>
            <Header s={s} vendor={vendor} onVendor={setVendor} />
            <main className="flex flex-1 flex-col px-4 pt-4 pb-4">
              {/* key resets the redeem flow when the counter changes */}
              {tab === "redeem" && <Redeem key={vendor} s={s} vendor={vendor} />}
              {tab === "payouts" && <Payouts s={s} vendor={vendor} />}
              {tab === "cash" && <CashOut s={s} vendor={vendor} />}
            </main>
          </>
        )}
      </Gate>
      <nav aria-label="Vendor sections" className="sticky bottom-0 mt-auto grid grid-cols-3 bg-[var(--sheet)] pb-[env(safe-area-inset-bottom)]">
        {(
          [
            ["redeem", "Redeem"],
            ["payouts", "Payouts"],
            ["cash", "Cash out"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            aria-current={tab === k ? "page" : undefined}
            className={cn(
              "h-14 text-[14px] font-medium",
              tab === k ? "text-[var(--ink)] shadow-[inset_0_2px_0_var(--forest)]" : "text-[var(--ink-soft)]",
            )}
          >
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

function vendorLabel(s: Live, v: VendorParty) {
  const rec = s.vendors.find((x) => x.party === v);
  if (!rec) return "not approved";
  if (rec.status === "Approved") return "approved";
  if (rec.status === "Proposed") return "awaiting approval";
  return "revoked";
}

function Header({ s, vendor, onVendor }: { s: Live; vendor: VendorParty; onVendor: (v: VendorParty) => void }) {
  return (
    <header className="px-4 pt-5">
      <p className="text-[13px] text-[var(--ink-soft)]">ReliefVault · counter</p>
      <h1 className="text-[20px] font-semibold tracking-[-0.015em] leading-tight">{PARTY_INFO[vendor].name}</h1>
      <div role="radiogroup" aria-label="Switch counter" className="mt-3 grid grid-cols-3 gap-2">
        {VENDORS.map((v) => {
          const on = v === vendor;
          return (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onVendor(v)}
              className={cn(
                "flex min-h-12 min-w-0 flex-col items-start justify-center rounded-md px-2.5 py-1.5 text-left",
                on ? "bg-[var(--ink)] text-[var(--sheet)]" : "bg-[var(--sheet)] text-[var(--ink)]",
              )}
            >
              <span className="w-full truncate text-[13px] font-medium">{SHORT[v]}</span>
              <span className={cn("w-full truncate text-[12px]", on ? "text-[var(--sheet)]/80" : "text-[var(--ink-soft)]")}>{vendorLabel(s, v)}</span>
            </button>
          );
        })}
      </div>
    </header>
  );
}

/* ---------- redeem flow ---------- */

function Redeem({ s, vendor }: { s: Live; vendor: VendorParty }) {
  const { act, pending } = useChain();
  const [step, setStep] = useState<Step>("scan");
  const [who, setWho] = useState<RecipientParty | null>(null);
  const [amount, setAmount] = useState("");
  const [result, setResult] = useState<{ r: ActResult; amount: number; cycle: number } | null>(null);

  const reset = () => {
    setStep("scan");
    setWho(null);
    setAmount("");
    setResult(null);
  };

  if (step === "scan")
    return (
      <Scan
        s={s}
        onPick={(w) => {
          setWho(w);
          setStep("recipient");
        }}
      />
    );
  if (!who) return null;
  const v = recipientView(s, who);

  if (step === "recipient")
    return (
      <Screen
        title={partyName(s, v.wallet)}
        back={() => setStep("scan")}
        footer={
          <Button className={BIG} onClick={() => setStep("amount")}>
            Enter amount
          </Button>
        }
      >
        <div className="rounded-md bg-[var(--sheet)] px-4 py-4">
          <p className="text-[13px] text-[var(--ink-soft)]">Voucher balance</p>
          <p className="text-[40px] font-semibold tracking-[-0.03em] leading-none tabular-nums">
            {formatAmount(v.balance)} <span className="font-sans text-[16px] text-[var(--ink-soft)]">{TOKEN_SYMBOL}</span>
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[14px]">
            <div>
              <dt className="text-[var(--ink-soft)]">Voucher cycle</dt>
              <dd className="font-medium">{v.cycle ? `Cycle ${v.cycle.index}` : "None"}</dd>
            </div>
            <div>
              <dt className="text-[var(--ink-soft)]">Rounds left</dt>
              <dd className="font-medium">{v.roundsLeft}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-[var(--ink-soft)]">Voucher expires</dt>
              <dd className="font-medium tabular-nums">{v.expiry ? fmtDate(v.expiry) : "No voucher"}</dd>
            </div>
          </dl>
        </div>
        <div className="mt-3 space-y-1.5 text-[14px]">
          {!v.rec && <Problem>Not enrolled in this programme.</Problem>}
          {v.rec && !v.rec.active && <Problem>Deactivated. The program will reject payment.</Problem>}
          {v.rec && v.balance === 0n && <Problem>No voucher to spend. Claim a cycle on the pass first.</Problem>}
          {v.lapsed && v.balance > 0n && <Problem>This voucher expired. The program will reject payment.</Problem>}
          {(!v.rec || v.balance === 0n || v.lapsed) && <p className="text-[var(--ink-soft)]">You can still try. The chain decides.</p>}
        </div>
      </Screen>
    );

  const num = Number(amount);
  const valid = amount !== "" && Number.isFinite(num) && num > 0;
  const over = valid && v.balance > 0n && toRaw(num) > v.balance;

  if (step === "amount")
    return (
      <Screen
        title="Amount"
        back={() => setStep("recipient")}
        footer={
          <Button className={BIG} disabled={!valid || over} onClick={() => setStep("confirm")}>
            {valid ? `Continue · ${amount} ${TOKEN_SYMBOL}` : "Continue"}
          </Button>
        }
      >
        <div className="text-center" aria-live="polite">
          <p className="text-[48px] font-semibold tracking-[-0.03em] leading-none tabular-nums">{amount || "0"}</p>
          <p className="mt-1 text-[14px] text-[var(--ink-soft)]">
            of {formatAmount(v.balance)} {TOKEN_SYMBOL} on the voucher
          </p>
          <p className="mt-2 min-h-5 text-[14px] text-[var(--brick)]">
            {over ? `More than the voucher holds (${formatAmount(v.balance)}).` : v.balance === 0n && valid ? "No voucher: the chain will reject this." : ""}
          </p>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-label="Quick amounts">
          {[5, 10, 20].map((q) => (
            <button key={q} type="button" onClick={() => setAmount(String(q))} className="h-12 rounded-md bg-[var(--sheet)] text-[15px] font-medium tabular-nums">
              {q}
            </button>
          ))}
        </div>
        <Keypad value={amount} onChange={setAmount} />
      </Screen>
    );

  if (step === "confirm")
    return (
      <Screen
        title="Recipient confirms"
        back={() => setStep("amount")}
        footer={
          <Button
            className={BIG}
            disabled={pending !== null}
            onClick={async () => {
              const r = await act({ action: "redeem", recipient: who, vendor, amount: num }, { quiet: true });
              setResult({ r, amount: num, cycle: v.rec?.voucherCycle ?? -1 });
              setStep("receipt");
            }}
          >
            {pending === "redeem" ? "Sending to devnet…" : `Recipient approves · Pay ${amount} ${TOKEN_SYMBOL}`}
          </Button>
        }
      >
        <div className="rounded-md bg-[var(--sheet)] px-4 py-4">
          <p className="text-[40px] font-semibold tracking-[-0.03em] leading-none tabular-nums">
            {amount} <span className="font-sans text-[16px] text-[var(--ink-soft)]">{TOKEN_SYMBOL}</span>
          </p>
          <dl className="mt-4 space-y-2 text-[14px]">
            <div className="flex justify-between gap-4">
              <dt className="text-[var(--ink-soft)]">From</dt>
              <dd className="font-medium">{PARTY_INFO[who].name}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[var(--ink-soft)]">To</dt>
              <dd className="font-medium">{PARTY_INFO[vendor].name}</dd>
            </div>
          </dl>
        </div>
        <p className="mt-3 text-[13px] leading-snug text-[var(--ink-soft)]">
          Demo: the recipient&apos;s key is held by this server and signs here. In a real deployment the recipient approves on their own phone or card.
        </p>
      </Screen>
    );

  // receipt
  const r = result?.r;
  if (!r) return null;
  return (
    <Screen
      title={r.ok ? "Paid" : "Not paid"}
      titleTone={r.ok ? "ok" : "bad"}
      footer={
        <Button className={BIG} variant={r.ok ? "default" : "outline"} onClick={r.ok ? reset : () => setStep("amount")}>
          {r.ok ? "Next customer" : "Back"}
        </Button>
      }
    >
      <div className={cn("rounded-xl p-4", r.ok ? "bg-[var(--sheet)]" : "bg-[var(--brick-tint)]/60")}>
        <p className="text-[40px] leading-none font-semibold tracking-[-0.03em] tabular-nums">
          {result.amount} <span className="text-[15px] font-normal text-[var(--ink-soft)]">{TOKEN_SYMBOL}</span>
        </p>
        <dl className="mt-4 space-y-2 text-[14px]">
          <div className="flex justify-between gap-4">
            <dt className="text-[var(--ink-soft)]">From</dt>
            <dd className="font-medium">{PARTY_INFO[who].name}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-[var(--ink-soft)]">To</dt>
            <dd className="font-medium">{PARTY_INFO[vendor].name}</dd>
          </div>
          {r.ok && (
            <div className="flex justify-between gap-4">
              <dt className="text-[var(--ink-soft)]">Voucher</dt>
              <dd className="font-medium">Cycle {result.cycle}</dd>
            </div>
          )}
        </dl>
        {!r.ok && <p className="mt-4 text-[14px] text-[var(--brick)]">{r.reason}</p>}
        <div className="mt-4 border-t border-[var(--rule)] pt-3 text-[13px]">
          {r.signature ? (
            <TxLink sig={r.signature} className={r.ok ? "" : "text-[var(--brick)]"}>
              {r.ok ? "View payment" : "View failed transaction"}
            </TxLink>
          ) : r.explorer ? (
            <a href={r.explorer} target="_blank" rel="noreferrer" className="font-medium text-[var(--brick)] underline">
              View failed transaction
            </a>
          ) : (
            <span className="text-[var(--ink-soft)]">Not sent.</span>
          )}
        </div>
      </div>
      {r.ok && (
        <p className="mt-3 text-[14px] text-[var(--ink-soft)]">
          {formatAmount(toRaw(result.amount))} {TOKEN_SYMBOL} moved from the vault to {PARTY_INFO[vendor].name}. <TxLink sig={r.signature}>View transaction</TxLink>
        </p>
      )}
    </Screen>
  );
}

function Problem({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-2 text-[var(--brick)]">
      <svg viewBox="0 0 10 10" className="mt-[7px] size-2.5 flex-none" aria-hidden="true">
        <path d="M2.4 2.4 7.6 7.6M7.6 2.4 2.4 7.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      <span>{children}</span>
    </p>
  );
}

function Screen({
  title,
  titleTone,
  back,
  footer,
  children,
}: {
  title: string;
  titleTone?: "ok" | "bad";
  back?: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-1 flex-col">
      <div className="mb-3 flex items-center gap-2">
        {back && (
          <button type="button" onClick={back} aria-label="Back" className="-ml-2 flex size-12 items-center justify-center rounded-md text-[var(--ink-soft)] hover:bg-[var(--sheet)]">
            <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
              <path d="M12 4 6 10l6 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
        <h2 className={cn("text-[20px] font-semibold tracking-[-0.015em] leading-tight", titleTone === "ok" && "text-[var(--forest)]", titleTone === "bad" && "text-[var(--brick)]")}>{title}</h2>
      </div>
      <div className="flex-1">{children}</div>
      {footer && <div className="mt-6">{footer}</div>}
    </section>
  );
}

function Keypad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const press = (k: string) => {
    if (k === "back") return onChange(value.slice(0, -1));
    if (k === ".") {
      if (value.includes(".")) return;
      return onChange(value === "" ? "0." : value + ".");
    }
    const [, dec] = value.split(".");
    if (dec !== undefined && dec.length >= 2) return;
    if (value === "0") return onChange(k);
    if (value.replace(".", "").length >= 7) return;
    onChange(value + k);
  };
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"];
  return (
    <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-label="Keypad">
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => press(k)}
          aria-label={k === "back" ? "Delete last digit" : k === "." ? "Decimal point" : k}
          className="h-16 rounded-md bg-[var(--sheet)] text-[24px] font-medium tabular-nums active:bg-[var(--paper-deep)]"
        >
          {k === "back" ? (
            <svg viewBox="0 0 24 24" className="mx-auto size-6" aria-hidden="true">
              <path d="M9 6h11v12H9l-5-6 5-6ZM12.5 9.5l5 5m0-5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : (
            k
          )}
        </button>
      ))}
    </div>
  );
}

/* ---------- scan ---------- */

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (opts: { formats: string[] }) => Detector;

function Scan({ s, onPick }: { s: Live; onPick: (w: RecipientParty) => void }) {
  const [scanning, setScanning] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeErr, setCodeErr] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);

  const resolve = (raw: string): RecipientParty | null => {
    const t = raw.trim();
    const m = t.match(/\/pass\/([a-z]+)\/?(?:[?#].*)?$/i);
    const key = (m ? m[1] : t).toLowerCase();
    const byName = RECIPIENTS.find((r) => r === key);
    if (byName) return byName;
    return RECIPIENTS.find((r) => walletOf(s, r) === t) ?? null;
  };
  const resolveRef = useRef(resolve);
  useEffect(() => {
    resolveRef.current = resolve;
  });

  const stop = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setScanning(false);
  };
  useEffect(() => () => stream.current?.getTracks().forEach((t) => t.stop()), []);

  const start = async () => {
    setNote(null);
    const Ctor = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
    if (!Ctor) return setNote("This browser can't read QR codes from the camera. Pick the pass below or enter its code.");
    if (!navigator.mediaDevices?.getUserMedia) return setNote("The camera isn't available here (it needs a secure page). Pick the pass below or enter its code.");
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      stream.current = media;
      setScanning(true);
      const det = new Ctor({ formats: ["qr_code"] });
      // Wait a tick for the <video> to mount.
      await new Promise((r) => setTimeout(r, 0));
      const el = video.current;
      if (!el) return;
      el.srcObject = media;
      await el.play();
      const loop = async () => {
        if (!stream.current) return;
        try {
          const found = await det.detect(el);
          for (const f of found) {
            const who = resolveRef.current(f.rawValue);
            if (who) {
              stop();
              return onPick(who);
            }
          }
        } catch {
          // A failed frame is fine; try the next one.
        }
        setTimeout(loop, 250);
      };
      loop();
    } catch (e) {
      stop();
      const name = (e as Error).name;
      setNote(
        name === "NotAllowedError"
          ? "Camera permission was denied. Pick the pass below or enter its code."
          : name === "NotFoundError"
            ? "No camera found on this device. Pick the pass below or enter its code."
            : `The camera couldn't start (${(e as Error).message}). Pick the pass below or enter its code.`,
      );
    }
  };

  return (
    <section className="flex flex-1 flex-col">
      <h2 className="text-[20px] font-semibold tracking-[-0.015em] leading-tight">Scan recipient&apos;s pass</h2>
      {scanning ? (
        <div className="mt-4 overflow-hidden rounded-md bg-[var(--ink)]">
          <video ref={video} muted playsInline aria-label="Camera view" className="aspect-square w-full object-cover" />
        </div>
      ) : (
        <button
          type="button"
          onClick={start}
          className="mt-4 flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-md bg-[var(--sheet)] text-[var(--ink)]"
        >
          <svg viewBox="0 0 48 48" className="size-14 text-[var(--ink-soft)]" aria-hidden="true">
            <path d="M6 16V8a2 2 0 0 1 2-2h8M32 6h8a2 2 0 0 1 2 2v8M42 32v8a2 2 0 0 1-2 2h-8M16 42H8a2 2 0 0 1-2-2v-8M14 24h20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
          <span className="text-[16px] font-medium">Tap to scan</span>
          <span className="text-[13px] text-[var(--ink-soft)]">Uses the camera on this phone</span>
        </button>
      )}
      {scanning && (
        <Button variant="outline" className="mt-3 h-12 w-full" onClick={stop}>
          Stop camera
        </Button>
      )}
      {note && (
        <p role="status" className="mt-3 text-[14px] text-[var(--ink-soft)]">
          {note}
        </p>
      )}

      <h3 className="mt-6 mb-2 text-[14px] font-semibold">Or pick a pass</h3>
      <ul className="space-y-2">
        {RECIPIENTS.map((r) => {
          const v = recipientView(s, r);
          return (
            <li key={r}>
              <button type="button" onClick={() => onPick(r)} className="flex min-h-16 w-full items-center justify-between gap-3 rounded-md bg-[var(--sheet)] px-4 text-left">
                <span className="font-medium">{PARTY_INFO[r].name}</span>
                <span className="text-[14px] text-[var(--ink-soft)] tabular-nums">{v.rec ? `${formatAmount(v.balance)} ${TOKEN_SYMBOL}` : "not enrolled"}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <form
        className="mt-5"
        onSubmit={(e) => {
          e.preventDefault();
          const w = resolve(code);
          if (w) onPick(w);
          else setCodeErr("No pass matches that code. Use a name, wallet address or pass link.");
        }}
      >
        <label htmlFor="passcode" className="mb-1 block text-[14px] font-semibold">
          Enter pass code
        </label>
        <div className="flex gap-2">
          <input
            id="passcode"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setCodeErr(null);
            }}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Name, address or link"
            className="h-12 min-w-0 flex-1 rounded-md bg-[var(--sheet)] px-3 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]"
          />
          <Button type="submit" variant="outline" className="h-12 px-5" disabled={!code.trim()}>
            Find
          </Button>
        </div>
        {codeErr && <p className="mt-1 text-[13px] text-[var(--brick)]">{codeErr}</p>}
      </form>
    </section>
  );
}

/* ---------- payouts ---------- */

function Payouts({ s, vendor }: { s: Live; vendor: VendorParty }) {
  const rec = s.vendors.find((v) => v.party === vendor);
  const wallet = s.parties[vendor].address;
  const rows = s.ledger.filter((e) => e.kind === "redeemed" && e.vendor === wallet);
  return (
    <section>
      <h2 className="text-[20px] font-semibold tracking-[-0.015em] leading-tight">Payouts</h2>
      <div className="mt-3 rounded-md bg-[var(--sheet)] px-4 py-4">
        <p className="text-[13px] text-[var(--ink-soft)]">Paid to {PARTY_INFO[vendor].name}</p>
        <p className="text-[40px] font-semibold tracking-[-0.03em] leading-none">
          <Amount raw={rec?.totalRedeemed ?? "0"} className="font-semibold" unit={false} />
          <span className="ml-1.5 font-sans text-[16px] text-[var(--ink-soft)]">{TOKEN_SYMBOL}</span>
        </p>
        <p className="mt-2 text-[14px] text-[var(--ink-soft)]">
          {rec ? `${rec.redemptionCount} redemption${rec.redemptionCount === 1 ? "" : "s"}` : "No vendor record on this programme"}
        </p>
      </div>
      <h3 className="mt-6 mb-2 text-[14px] font-semibold">Redemptions</h3>
      {rows.length === 0 ? (
        <Empty title="Nothing paid yet">{rec ? "Payments appear here the moment a recipient approves." : "This shop isn't a vendor, so it can't be paid."}</Empty>
      ) : (
        <ul className="divide-y divide-[var(--rule)] rounded-md bg-[var(--sheet)]">
          {rows.map(
            (e) =>
              e.kind === "redeemed" && (
                <li key={e.signature} className="flex items-center justify-between gap-3 px-4 py-3 text-[14px]">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{partyName(s, e.recipient)}</p>
                    <p className="text-[12px] text-[var(--ink-soft)] tabular-nums">{dateTime(e.time)}</p>
                  </div>
                  <div className="text-right">
                    <Amount raw={e.amount} className="font-medium" />
                    <p className="text-[12px]">
                      <TxLink sig={e.signature} />
                    </p>
                  </div>
                </li>
              ),
          )}
        </ul>
      )}
    </section>
  );
}

/* ---------- cash out (mocked) ---------- */

function CashOut({ s, vendor }: { s: Live; vendor: VendorParty }) {
  const bal = s.balances[vendor] ?? "0";
  const [amt, setAmt] = useState("");
  const [method, setMethod] = useState("Mobile money");
  const [done, setDone] = useState(false);
  return (
    <section>
      <h2 className="text-[20px] font-semibold tracking-[-0.015em] leading-tight">Cash out</h2>
      <div className="mt-3 rounded-md bg-[var(--sheet)] px-4 py-4">
        <p className="text-[13px] text-[var(--ink-soft)]">Balance</p>
        <p className="text-[40px] font-semibold tracking-[-0.03em] leading-none">
          <Amount raw={bal} className="font-semibold" unit={false} />
          <span className="ml-1.5 font-sans text-[16px] text-[var(--ink-soft)]">{TOKEN_SYMBOL}</span>
        </p>
      </div>
      <div className="mt-4">
        <Mocked>
          <p>
            Converting {TOKEN_SYMBOL} to local currency would go through a licensed off-ramp (a Solana off-ramp partner such as a mobile-money or bank payout provider). Nothing is sent here. Real value to a pharmacy
            depends on this step.
          </p>
        </Mocked>
      </div>
      <form
        className="mt-4 space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setDone(true);
        }}
      >
        <div>
          <label htmlFor="co-amt" className="mb-1 block text-[14px] font-semibold">
            Amount ({TOKEN_SYMBOL})
          </label>
          <input
            id="co-amt"
            inputMode="decimal"
            value={amt}
            onChange={(e) => {
              setAmt(e.target.value.replace(/[^0-9.]/g, ""));
              setDone(false);
            }}
            placeholder={formatAmount(bal)}
            className="h-12 w-full rounded-md bg-[var(--sheet)] px-3 text-[16px] tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]"
          />
        </div>
        <div>
          <label htmlFor="co-method" className="mb-1 block text-[14px] font-semibold">
            Payout method
          </label>
          <select
            id="co-method"
            value={method}
            onChange={(e) => {
              setMethod(e.target.value);
              setDone(false);
            }}
            className="h-12 w-full rounded-md bg-[var(--sheet)] px-3 text-[16px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]"
          >
            <option>Mobile money</option>
            <option>Bank</option>
          </select>
        </div>
        <Button type="submit" variant="outline" className={BIG}>
          Cash out (mocked)
        </Button>
      </form>
      {done && (
        <div className="mt-4" role="status">
          <Mocked>
            <p className="font-medium">Cash out of {amt || formatAmount(bal)} {TOKEN_SYMBOL} to {method} was not made.</p>
            <p className="mt-1">No transaction, no payout. This screen only shows where an off-ramp would sit.</p>
          </Mocked>
        </div>
      )}
    </section>
  );
}
