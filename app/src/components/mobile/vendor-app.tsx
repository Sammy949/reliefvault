"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Backspace, CaretLeft, CaretUpDown, Check, HandCoins, QrCode, Receipt, Scan as ScanIcon, X } from "@phosphor-icons/react";
import { useChain, type ActResult } from "@/lib/client/chain";
import { partyName } from "@/lib/explain";
import { explorerTx, formatAmount, toRaw, TOKEN_SYMBOL } from "@/lib/config";
import { PARTY_INFO, RECIPIENTS, VENDORS, type RecipientParty, type VendorParty } from "@/lib/parties";
import { Amount, Empty, Mocked, TxLink } from "@/components/rv/primitives";
import { clock, dateTime } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PhoneStage } from "./phone-frame";
import { Gate, fmtDate, recipientView, walletOf, type Live } from "./shared";

type Tab = "redeem" | "payouts" | "cash";
type Step = "scan" | "recipient" | "amount" | "confirm" | "receipt";
type Tone = "ok" | "neutral" | "bad" | "done";

const BIG = "h-14 w-full rounded-xl text-[16px] font-medium";
const DOT: Record<Tone, string> = {
  ok: "bg-[var(--forest)]",
  neutral: "bg-[var(--ink-soft)]/55",
  bad: "bg-[var(--brick)]",
  done: "bg-[var(--ink-faint)]/45",
};

/* ---------- stage: the desktop caption and the phone share one counter ---------- */

export function VendorDemo() {
  const [vendor, setVendor] = useState<VendorParty>("pharmacy");
  return (
    <PhoneStage
      title="Vendor app"
      lede="What a pharmacy sees at the counter. Scan or pick a recipient's pass, enter the amount, and the vault pays the vendor in one transaction."
      tips={["Demo only: the recipient's key is held by this server and signs when you confirm.", "Cash out is mocked. Real value to a pharmacy depends on a local off-ramp."]}
      extra={<CaptionSwitch vendor={vendor} onVendor={setVendor} />}
      label="Vendor app, running live"
    >
      <VendorApp vendor={vendor} onVendor={setVendor} />
    </PhoneStage>
  );
}

function vendorStatus(s: Pick<Live, "vendors"> | null, v: VendorParty): { word: string; tone: Tone; short: string } {
  const rec = s?.vendors.find((x) => x.party === v);
  if (!rec) return { word: "Not approved", tone: "bad", short: "Not approved" };
  if (rec.status === "Approved") return { word: "Approved vendor", tone: "ok", short: "Approved" };
  if (rec.status === "Proposed") return { word: "Awaiting approval", tone: "neutral", short: "Awaiting" };
  return { word: "Revoked", tone: "bad", short: "Revoked" };
}

function Dot({ tone, className }: { tone: Tone; className?: string }) {
  return <span aria-hidden="true" className={cn("size-1.5 flex-none rounded-full", DOT[tone], className)} />;
}

function CaptionSwitch({ vendor, onVendor }: { vendor: VendorParty; onVendor: (v: VendorParty) => void }) {
  const { state } = useChain();
  return (
    <div className="mt-8">
      <p id="act-as" className="mb-2 text-[13px] font-medium">
        Act as counter
      </p>
      <div role="radiogroup" aria-labelledby="act-as" className="space-y-1.5">
        {VENDORS.map((v) => {
          const on = v === vendor;
          const st = vendorStatus(state, v);
          return (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onVendor(v)}
              className={cn(
                "flex h-10 w-full items-center justify-between rounded-xl px-3 text-[13px] font-medium transition-colors",
                on ? "bg-[var(--ink)] text-[var(--sheet)]" : "bg-[var(--sheet)] text-[var(--ink)] hover:bg-white",
              )}
            >
              <span>{PARTY_INFO[v].name}</span>
              <span className={cn("flex items-center gap-1.5 text-[12px]", on ? "text-[var(--sheet)]/80" : "text-[var(--ink-soft)]")}>
                <Dot tone={st.tone} />
                {state ? st.short : "…"}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-[13px] leading-relaxed text-[var(--ink-soft)]">Corner Shop isn&apos;t an approved vendor, so its payments are rejected on-chain.</p>
    </div>
  );
}

/* ---------- the app ---------- */

export function VendorApp({ vendor, onVendor }: { vendor: VendorParty; onVendor: (v: VendorParty) => void }) {
  const [tab, setTab] = useState<Tab>("redeem");
  const [inner, setInner] = useState(false);
  const compact = tab === "redeem" && inner;
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col md:[.phone-screen_&]:min-h-full">
      <Gate>
        {(s) => (
          <>
            <Header s={s} vendor={vendor} onVendor={onVendor} compact={compact} />
            <main className="flex flex-1 flex-col px-4 pt-3 pb-4">
              {/* key resets the redeem flow when the counter changes */}
              {tab === "redeem" && <Redeem key={vendor} s={s} vendor={vendor} onInner={setInner} />}
              {tab === "payouts" && <Payouts s={s} vendor={vendor} />}
              {tab === "cash" && <CashOut s={s} vendor={vendor} />}
            </main>
          </>
        )}
      </Gate>
      <nav
        aria-label="Vendor sections"
        className="sticky bottom-0 mt-auto grid grid-cols-3 border-t border-[var(--rule)] bg-[var(--sheet)] pb-[env(safe-area-inset-bottom)] md:[.phone-screen_&]:pb-[22px]"
      >
        {(
          [
            ["redeem", "Redeem", QrCode],
            ["payouts", "Payouts", Receipt],
            ["cash", "Cash out", HandCoins],
          ] as const
        ).map(([k, label, Icon]) => {
          const on = tab === k;
          return (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              aria-current={on ? "page" : undefined}
              className={cn("flex h-[58px] flex-col items-center justify-center gap-1 text-[12px] font-medium", on ? "text-[var(--ink)]" : "text-[var(--ink-soft)]")}
            >
              <Icon className={cn("size-6", on && "text-[var(--forest)]")} weight={on ? "fill" : "regular"} aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

function Header({ s, vendor, onVendor, compact }: { s: Live; vendor: VendorParty; onVendor: (v: VendorParty) => void; compact: boolean }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const st = vendorStatus(s, vendor);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <header className={cn("flex items-center justify-between gap-3 px-4", compact ? "pt-2 pb-1" : "pt-4 pb-1")}>
      <div className="min-w-0">
        <h1 className={cn("truncate font-semibold tracking-[-0.015em]", compact ? "text-[15px]" : "text-[20px] leading-tight")}>{PARTY_INFO[vendor].name}</h1>
        {!compact && (
          <p className="mt-1 flex items-center gap-1.5 text-[13px] text-[var(--ink-soft)]">
            <Dot tone={st.tone} />
            {st.word}
          </p>
        )}
      </div>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="inline-flex h-10 flex-none items-center gap-1.5 rounded-full bg-[var(--sheet)] pr-3 pl-3.5 text-[13px] font-medium transition-colors hover:bg-white"
      >
        Switch
        <CaretUpDown className="size-4 text-[var(--ink-soft)]" aria-hidden="true" />
      </button>
      {open && <SwitchSheet s={s} vendor={vendor} onPick={(v) => {
            onVendor(v);
            close();
          }} onClose={close} />}
    </header>
  );
}

/**
 * Bottom sheet. `fixed` lands on the viewport on phones; on desktop the phone
 * frame's transform makes the device its containing block, so the inset and
 * radius below fit it to the screen inside the bezel.
 */
function SwitchSheet({ s, vendor, onPick, onClose }: { s: Live; vendor: VendorParty; onPick: (v: VendorParty) => void; onClose: () => void }) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-end overflow-hidden overscroll-contain md:[.phone-screen_&]:inset-[15px] md:[.phone-screen_&]:rounded-[55px]">
      <button type="button" tabIndex={-1} aria-label="Close" className="absolute inset-0 bg-[var(--ink)]/30" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="switch-title" className="relative rounded-t-[28px] bg-[var(--sheet)] px-5 pt-3 pb-[max(48px,env(safe-area-inset-bottom))] md:[.phone-screen_&]:pb-[60px]">
        <span aria-hidden="true" className="mx-auto mb-5 block h-1 w-9 rounded-full bg-[var(--ink)]/20" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="switch-title" className="text-[18px] leading-tight font-semibold tracking-[-0.01em]">
              Switch counter
            </h2>
            <p className="mt-1.5 text-[13px] text-[var(--ink-soft)]">Demo control. A real counter is one shop.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex size-10 items-center justify-center rounded-full text-[var(--ink-soft)] hover:bg-[var(--paper)]">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div role="radiogroup" aria-label="Counter" className="mt-6 space-y-3">
          {VENDORS.map((v) => {
            const on = v === vendor;
            const st = vendorStatus(s, v);
            return (
              <button
                key={v}
                ref={on ? first : undefined}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onPick(v)}
                className={cn("flex min-h-[72px] w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left", on ? "bg-[var(--paper-deep)]" : "bg-[var(--paper)] hover:bg-[var(--paper-deep)]")}
              >
                <span className="min-w-0">
                  <span className="block font-medium">{PARTY_INFO[v].name}</span>
                  <span className="mt-1 flex items-center gap-1.5 text-[13px] text-[var(--ink-soft)]">
                    <Dot tone={st.tone} />
                    {st.word}
                    {st.tone === "bad" && " · payments are rejected on-chain"}
                  </span>
                </span>
                {on && <Check className="size-5 flex-none text-[var(--forest)]" weight="bold" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** What the counter needs to know about a pass before tapping in. */
function passStatus(s: Live, who: RecipientParty): { word: string; tone: Tone; line: string } {
  const v = recipientView(s, who);
  if (!v.rec) return { word: "Not enrolled", tone: "done", line: "Not in this programme" };
  if (!v.rec.active) return { word: "Deactivated", tone: "bad", line: "The program will reject payment" };
  if (v.balance === 0n) return { word: "No voucher", tone: "neutral", line: "Claim a cycle on the pass first" };
  if (v.lapsed) return { word: "Expired", tone: "bad", line: `Cycle ${v.cycle?.index ?? ""} voucher lapsed ${fmtDate(v.expiry)}` };
  return { word: "Ready", tone: "ok", line: `${formatAmount(v.balance)} ${TOKEN_SYMBOL} on the voucher` };
}

function Pill({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span className="inline-flex h-6 flex-none items-center gap-1.5 rounded-full bg-[var(--paper)] pr-2.5 pl-2 text-[12px] font-medium whitespace-nowrap">
      <Dot tone={tone} />
      {children}
    </span>
  );
}

/* ---------- redeem flow ---------- */

type Paid = { r: ActResult; amount: number; cycle: number; left: bigint; at: number };

function Redeem({ s, vendor, onInner }: { s: Live; vendor: VendorParty; onInner: (inner: boolean) => void }) {
  const { act, pending } = useChain();
  const [step, setStep] = useState<Step>("scan");
  const [who, setWho] = useState<RecipientParty | null>(null);
  const [amount, setAmount] = useState("");
  const [result, setResult] = useState<Paid | null>(null);

  useEffect(() => {
    onInner(step !== "scan");
  }, [step, onInner]);
  useEffect(() => () => onInner(false), [onInner]);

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
  const name = PARTY_INFO[who].name;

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
        <div className="rounded-xl bg-[var(--sheet)] px-4 py-4">
          <p className="text-[13px] text-[var(--ink-soft)]">Voucher balance</p>
          <p className="mt-1 text-[40px] leading-none font-semibold tracking-[-0.03em] tabular-nums">
            {formatAmount(v.balance)} <span className="text-[16px] font-normal tracking-normal text-[var(--ink-soft)]">{TOKEN_SYMBOL}</span>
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

  if (step === "amount") {
    const quick = ["5", "10", "20"];
    const all = v.balance > 0n ? formatAmount(v.balance).replace(/,/g, "") : null;
    return (
      <Screen
        title={`Amount for ${name}`}
        back={() => setStep("recipient")}
        footer={
          <Button className={BIG} disabled={!valid || over} onClick={() => setStep("confirm")}>
            {valid ? `Continue · ${amount} ${TOKEN_SYMBOL}` : "Continue"}
          </Button>
        }
      >
        <div className="mt-2 text-center" aria-live="polite">
          <p className="text-[52px] leading-none font-semibold tracking-[-0.03em] tabular-nums">
            {amount || "0"} <span className="text-[16px] font-normal tracking-normal text-[var(--ink-soft)]">{TOKEN_SYMBOL}</span>
          </p>
          <p className={cn("mt-2 min-h-5 text-[14px]", over || (v.balance === 0n && valid) ? "text-[var(--brick)]" : "text-[var(--ink-soft)]")}>
            {over
              ? `More than the voucher holds (${formatAmount(v.balance)}).`
              : v.balance === 0n && valid
                ? "No voucher: the chain will reject this."
                : `${formatAmount(v.balance)} ${TOKEN_SYMBOL} on the voucher`}
          </p>
        </div>
        <div className="mt-5 flex flex-wrap justify-center gap-2" role="group" aria-label="Quick amounts">
          {[...quick, ...(all && !quick.includes(all) ? [all] : [])].map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setAmount(q)}
              aria-pressed={amount === q}
              className={cn(
                "h-10 rounded-full border px-4 text-[14px] font-medium tabular-nums transition-colors",
                amount === q ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--sheet)]" : "border-[var(--border)] text-[var(--ink)] hover:bg-[var(--sheet)]",
              )}
            >
              {q === all ? `All ${q}` : q}
            </button>
          ))}
        </div>
        <Keypad value={amount} onChange={setAmount} />
      </Screen>
    );
  }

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
              const left = v.balance > toRaw(num) ? v.balance - toRaw(num) : 0n;
              setResult({ r, amount: num, cycle: v.rec?.voucherCycle ?? -1, left, at: Math.floor(Date.now() / 1000) });
              setStep("receipt");
            }}
          >
            {pending === "redeem" ? "Sending to devnet…" : `Recipient approves · Pay ${amount} ${TOKEN_SYMBOL}`}
          </Button>
        }
      >
        <div className="rounded-xl bg-[var(--sheet)] px-4 py-4">
          <p className="text-[40px] leading-none font-semibold tracking-[-0.03em] tabular-nums">
            {amount} <span className="text-[16px] font-normal tracking-normal text-[var(--ink-soft)]">{TOKEN_SYMBOL}</span>
          </p>
          <Rows rows={[["From", name], ["To", PARTY_INFO[vendor].name]]} />
        </div>
        <p className="mt-3 text-[13px] leading-snug text-[var(--ink-soft)]">
          Demo: the recipient&apos;s key is held by this server and signs here. In a real deployment the recipient approves on their own phone or card.
        </p>
      </Screen>
    );

  // receipt
  if (!result) return null;
  const { r } = result;
  return (
    <Screen
      footer={
        <Button className={BIG} variant={r.ok ? "default" : "outline"} onClick={r.ok ? reset : () => setStep("amount")}>
          {r.ok ? "Next customer" : "Back to amount"}
        </Button>
      }
    >
      <div role="status" className={cn("relative rounded-xl p-5", r.ok ? "bg-[var(--sheet)]" : "bg-[var(--brick-tint)]/60")}>
        {r.ok && (
          <span
            aria-hidden="true"
            className="status-stamp absolute top-5 right-5 inline-flex -rotate-[8deg] items-center gap-1.5 rounded-lg border-2 border-[var(--forest)] px-2.5 py-1 text-[15px] font-semibold text-[var(--forest)]"
          >
            <Check className="size-4" weight="bold" aria-hidden="true" />
            Paid
          </span>
        )}
        <h2 className={cn("text-[14px] font-medium", r.ok ? "text-[var(--forest)]" : "text-[var(--brick)]")}>{r.ok ? "Payment settled" : "Not paid"}</h2>
        <p className="mt-2 text-[44px] leading-none font-semibold tracking-[-0.03em] tabular-nums">
          {result.amount} <span className="text-[15px] font-normal tracking-normal text-[var(--ink-soft)]">{TOKEN_SYMBOL}</span>
        </p>
        {!r.ok && <p className="mt-4 text-[15px] leading-snug font-medium text-[var(--brick)]">{r.reason}</p>}
        <Rows
          rows={[
            ["From", name],
            ["To", PARTY_INFO[vendor].name],
            ...(r.ok ? ([["Voucher", `Cycle ${result.cycle} · ${formatAmount(result.left)} left`]] as [string, string][]) : []),
            ["Time", dateTime(result.at)],
          ]}
          className="mt-5"
        />
        <div className="mt-5 border-t border-[var(--rule)] pt-3 text-[13px]">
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
    </Screen>
  );
}

function Rows({ rows, className }: { rows: [string, string][]; className?: string }) {
  return (
    <dl className={cn("mt-4 space-y-2 text-[14px]", className)}>
      {rows.map(([k, val]) => (
        <div key={k} className="flex justify-between gap-4">
          <dt className="text-[var(--ink-soft)]">{k}</dt>
          <dd className="text-right font-medium tabular-nums">{val}</dd>
        </div>
      ))}
    </dl>
  );
}

function Problem({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-2 text-[var(--brick)]">
      <X className="mt-[3px] size-4 flex-none" weight="bold" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function Screen({ title, back, footer, children }: { title?: string; back?: () => void; footer?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-1 flex-col">
      {title && (
        <div className="mb-3 flex items-center gap-1">
          {back && (
            <button type="button" onClick={back} aria-label="Back" className="-ml-2 flex size-11 items-center justify-center rounded-xl text-[var(--ink-soft)] hover:bg-[var(--sheet)]">
              <CaretLeft className="size-5" aria-hidden="true" />
            </button>
          )}
          <h2 className="text-[20px] leading-tight font-semibold tracking-[-0.015em]">{title}</h2>
        </div>
      )}
      <div className="flex flex-1 flex-col">{children}</div>
      {footer && <div className="mt-4">{footer}</div>}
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
    <div className="mt-auto grid grid-cols-3 gap-2 pt-5" role="group" aria-label="Keypad">
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => press(k)}
          aria-label={k === "back" ? "Delete last digit" : k === "." ? "Decimal point" : k}
          className="flex h-[58px] items-center justify-center rounded-xl bg-[var(--sheet)] text-[24px] font-medium tabular-nums active:bg-[var(--paper-deep)]"
        >
          {k === "back" ? <Backspace className="size-6" aria-hidden="true" /> : k}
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
      {scanning ? (
        <>
          <div className="overflow-hidden rounded-xl bg-[var(--ink)]">
            <video ref={video} muted playsInline aria-label="Camera view" className="aspect-square w-full object-cover" />
          </div>
          <Button variant="outline" className="mt-3 h-12 w-full rounded-xl" onClick={stop}>
            Stop camera
          </Button>
        </>
      ) : (
        <>
          <Button className={cn(BIG, "h-16 gap-3")} onClick={start}>
            <ScanIcon className="size-6" aria-hidden="true" />
            Scan a pass
          </Button>
          <p className="mt-2 text-center text-[12px] text-[var(--ink-soft)]">Uses this phone&apos;s camera</p>
        </>
      )}
      {note && (
        <p role="status" className="mt-3 text-[14px] text-[var(--ink-soft)]">
          {note}
        </p>
      )}

      <h2 className="mt-6 mb-2 text-[14px] font-semibold">Or pick a pass</h2>
      <ul className="divide-y divide-[var(--rule)] overflow-hidden rounded-xl bg-[var(--sheet)]">
        {RECIPIENTS.map((r) => {
          const p = passStatus(s, r);
          return (
            <li key={r}>
              <button type="button" onClick={() => onPick(r)} className="flex min-h-16 w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-white/60">
                <span className="min-w-0">
                  <span className="block font-medium">{PARTY_INFO[r].name}</span>
                  <span className="block truncate text-[13px] text-[var(--ink-soft)] tabular-nums">{p.line}</span>
                </span>
                <Pill tone={p.tone}>{p.word}</Pill>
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
            name="passcode"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setCodeErr(null);
            }}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            translate="no"
            placeholder="Name, address or link…"
            className="h-12 min-w-0 flex-1 rounded-xl bg-[var(--sheet)] px-3 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]"
          />
          <Button type="submit" variant="outline" className="h-12 rounded-xl px-5" disabled={!code.trim()}>
            Find
          </Button>
        </div>
        {codeErr && <p className="mt-1 text-[13px] text-[var(--brick)]">{codeErr}</p>}
      </form>
    </section>
  );
}

/* ---------- payouts ---------- */

function dayKey(t: number) {
  const d = new Date(t * 1000);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function Payouts({ s, vendor }: { s: Live; vendor: VendorParty }) {
  const rec = s.vendors.find((v) => v.party === vendor);
  const wallet = s.parties[vendor].address;
  const rows = s.ledger.flatMap((e) => (e.kind === "redeemed" && e.vendor === wallet ? [e] : []));
  const today = dayKey(s.now);
  const todays = rows.filter((e) => e.time !== null && dayKey(e.time) === today);
  const todayTotal = todays.reduce((n, e) => n + BigInt(e.amount), 0n);

  const groups: { label: string; items: typeof rows }[] = [];
  for (const e of rows) {
    const label = e.time === null ? "Undated" : dayKey(e.time) === today ? "Today" : new Date(e.time * 1000).toLocaleDateString([], { month: "short", day: "numeric" });
    const g = groups.at(-1);
    if (g && g.label === label) g.items.push(e);
    else groups.push({ label, items: [e] });
  }

  return (
    <section>
      <h2 className="sr-only">Payouts</h2>
      <div className="rounded-xl bg-[var(--sheet)] px-4 py-4">
        <p className="text-[13px] text-[var(--ink-soft)]">Paid today</p>
        <p className="mt-1 text-[40px] leading-none font-semibold tracking-[-0.03em]">
          <Amount raw={todayTotal} className="font-semibold" unit={false} />
          <span className="ml-1.5 text-[16px] font-normal tracking-normal text-[var(--ink-soft)]">{TOKEN_SYMBOL}</span>
        </p>
        <p className="mt-2 text-[14px] text-[var(--ink-soft)] tabular-nums">
          {rec
            ? `${todays.length} payment${todays.length === 1 ? "" : "s"} today · ${formatAmount(rec.totalRedeemed)} ${TOKEN_SYMBOL} from ${rec.redemptionCount} all time`
            : "No vendor record on this programme"}
        </p>
      </div>
      {rows.length === 0 ? (
        <div className="mt-5">
          <Empty title="Nothing paid yet">{rec ? "Payments appear here the moment a recipient approves." : "This shop isn't a vendor, so it can't be paid."}</Empty>
        </div>
      ) : (
        groups.map((g) => (
          <div key={g.label}>
            <h3 className="mt-5 mb-2 text-[13px] font-semibold text-[var(--ink-soft)]">{g.label}</h3>
            <ul className="divide-y divide-[var(--rule)] overflow-hidden rounded-xl bg-[var(--sheet)]">
              {g.items.map((e) => (
                <li key={e.signature}>
                  <a href={explorerTx(e.signature)} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-3 px-4 py-3 text-[14px] hover:bg-white/60">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{partyName(s, e.recipient)}</span>
                      <span className="block text-[12px] text-[var(--ink-soft)] tabular-nums">{clock(e.time)}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <Amount raw={e.amount} className="font-medium" />
                      <ArrowUpRight className="size-4 text-[var(--forest)]" aria-hidden="true" />
                      <span className="sr-only">(opens explorer)</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))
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
      <h2 className="sr-only">Cash out</h2>
      <div className="rounded-xl bg-[var(--sheet)] px-4 py-4">
        <p className="text-[13px] text-[var(--ink-soft)]">Balance</p>
        <p className="mt-1 text-[40px] leading-none font-semibold tracking-[-0.03em]">
          <Amount raw={bal} className="font-semibold" unit={false} />
          <span className="ml-1.5 text-[16px] font-normal tracking-normal text-[var(--ink-soft)]">{TOKEN_SYMBOL}</span>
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
            name="cashout-amount"
            inputMode="decimal"
            autoComplete="off"
            value={amt}
            onChange={(e) => {
              setAmt(e.target.value.replace(/[^0-9.]/g, ""));
              setDone(false);
            }}
            placeholder={formatAmount(bal)}
            className="h-12 w-full rounded-xl bg-[var(--sheet)] px-3 text-[16px] tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]"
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
            className="h-12 w-full rounded-xl bg-[var(--sheet)] px-3 text-[16px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]"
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
            <p className="font-medium">
              Cash out of {amt || formatAmount(bal)} {TOKEN_SYMBOL} to {method} was not made.
            </p>
            <p className="mt-1">No transaction, no payout. This screen only shows where an off-ramp would sit.</p>
          </Mocked>
        </div>
      )}
    </section>
  );
}
