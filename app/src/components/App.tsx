"use client";

import { useCallback, useEffect, useState } from "react";
import type { AppState, LedgerEntry } from "@/lib/server/state";
import { explorerAddress, explorerTx, formatAmount, short, TOKEN_SYMBOL } from "@/lib/config";

type Program = NonNullable<AppState["program"]>;
type Loaded = AppState & { program: Program | null };
type Outcome = { ok: boolean; title: string; detail: string; explorer?: string | null };
type View = "ledger" | "recipient" | "ngo" | "donor";

const VIEWS: { id: View; label: string }[] = [
  { id: "ledger", label: "Ledger" },
  { id: "recipient", label: "Recipient" },
  { id: "ngo", label: "NGO" },
  { id: "donor", label: "Donor" },
];

const ERRORS: Record<string, string> = {
  AlreadyClaimedThisCycle: "Already claimed for this cycle.",
  CycleNotClaimable: "That cycle can't be claimed now: it hasn't started, or its grace window has closed.",
  VendorNotApproved: "This vendor's approval was revoked.",
  InsufficientVoucher: "The amount is more than the voucher has left.",
  VoucherExpired: "The voucher lapsed when its cycle and grace window ended. The money stays in the vault.",
  ProgramClosed: "The programme is closed.",
  ProgramStillActive: "Leftover funds can only be returned after the programme ends (end date plus grace) or is closed.",
  VaultInsufficient: "The vault can't back another voucher. Every issued voucher is reserved in full.",
  NotEnrolled: "This person isn't enrolled, or was deactivated.",
  Unauthorized: "Only the programme's NGO can do that.",
  NotVoucherMode: "This programme pays cash, not vouchers.",
};

function explain(error: string, action: string) {
  if (error === "AccountNotInitialized") {
    if (action === "redeem") return "This shop isn't an approved vendor for this programme, so it has no vendor record to pay.";
    if (action === "claim") return "This person isn't enrolled in the programme.";
  }
  return ERRORS[error] ?? error;
}

function Arrow() {
  // Up-right: the money leaves for a public record.
  return (
    <svg className="arrow" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M2.5 7.5 7.5 2.5M3.6 2.5h3.9v3.9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function TxLink({ sig, label = "On-chain record" }: { sig: string; label?: string }) {
  return (
    <a className="tx-link" href={explorerTx(sig)} target="_blank" rel="noreferrer">
      {label} <Arrow />
    </a>
  );
}

function amt(raw: string | bigint) {
  return `${formatAmount(raw)} ${TOKEN_SYMBOL}`;
}

function time(t: number | null) {
  if (!t) return "";
  return new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function cycleInfo(p: Program, now: number) {
  const elapsed = now - p.startTs;
  const current = Math.max(0, Math.floor(elapsed / p.cycleLength));
  const cycleEnd = p.startTs + (current + 1) * p.cycleLength;
  const lastCycle = Math.ceil((p.endTs - p.startTs) / p.cycleLength) - 1;
  const prevGraceOpen = current > 0 && now < p.startTs + current * p.cycleLength + p.grace;
  const ended = now >= p.endTs;
  return { current: Math.min(current, lastCycle), cycleEnd, lastCycle, prevGraceOpen, ended, secondsLeft: Math.max(0, cycleEnd - now) };
}

function mmss(s: number) {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

export default function App() {
  const [state, setState] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<View>("ledger");
  const [busy, setBusy] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // Starts at 0 and is set after mount: reading the clock during render blocks prerendering.
  const [clock, setClock] = useState(0);
  const [skew, setSkew] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not read the chain");
      setState(data);
      const local = Math.floor(Date.now() / 1000);
      setClock(local);
      setSkew(data.now - local);
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    // Initial load plus polling; setState happens in the async callback.
    const first = setTimeout(refresh, 0);
    const poll = setInterval(refresh, 6000);
    const tick = setInterval(() => setClock(Math.floor(Date.now() / 1000)), 1000);
    return () => { clearTimeout(first); clearInterval(poll); clearInterval(tick); };
  }, [refresh]);

  const act = useCallback(
    async (key: string, body: Record<string, unknown>, success: string) => {
      setBusy(key);
      setOutcome(null);
      try {
        const res = await fetch("/api/action", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        const r = await res.json();
        if (r.ok) setOutcome({ ok: true, title: success, detail: "Confirmed on devnet.", explorer: r.explorer });
        else if (r.rejected) setOutcome({ ok: false, title: "Rejected on-chain", detail: explain(r.error, String(body.action)), explorer: r.explorer });
        else setOutcome({ ok: false, title: "Not sent", detail: r.error ?? "Something went wrong." });
      } catch (e) {
        setOutcome({ ok: false, title: "Not sent", detail: (e as Error).message });
      } finally {
        setBusy(null);
        refresh();
      }
    },
    [refresh],
  );

  const now = clock + skew;
  const p = state?.program ?? null;
  const idx = VIEWS.findIndex((v) => v.id === view);

  return (
    <div className="frame">
      <header className="masthead">
        <div>
          <h1 className="wordmark display">ReliefVault</h1>
          <p className="tagline">Voucher aid that settles on Solana. Vendors are paid the moment a voucher is redeemed, against one record the donor, NGO and vendor all see.</p>
        </div>
        <div className="cluster-note">
          <strong>Devnet demo.</strong> Test stablecoin ({TOKEN_SYMBOL}), not real USDC.
          <br />Demo keys are held by this server; the NGO pays every fee.
        </div>
      </header>

      <nav className="roles" role="tablist" aria-label="View as">
        <span className="roles-indicator" style={{ transform: `translateX(${idx * 100}%)` }} aria-hidden="true" />
        {VIEWS.map((v) => (
          <button key={v.id} role="tab" aria-selected={view === v.id} onClick={() => setView(v.id)}>
            {v.label}
          </button>
        ))}
      </nav>

      {loadError && <div className="notice" role="alert">Couldn&apos;t read the chain: {loadError}. Retrying.</div>}

      {!state && !loadError && <div className="empty">Reading the programme from devnet…</div>}

      {state && p && <Strip p={p} now={now} />}

      {state && view === "ledger" && <LedgerView s={state} />}
      {state && view === "recipient" && <RecipientView s={state} now={now} busy={busy} act={act} />}
      {state && view === "ngo" && <NgoView s={state} now={now} busy={busy} act={act} />}
      {state && view === "donor" && <DonorView s={state} now={now} busy={busy} act={act} />}

      <footer className="footer-note">
        <p>What the program enforces: one claim per recipient per cycle (with a grace window for a missed cycle), payment only to approved vendors, vouchers capped and reserved against the vault, and leftover funds returned only to the donor.</p>
        <p>What it doesn&apos;t fix: ghost enrolment, vendor collusion, or coercion at the point of payment. Wallets are pseudonymous but linkable; no personal data is stored on-chain.</p>
        {state && (
          <p>
            Program <a className="mono" href={explorerAddress(state.programId)} target="_blank" rel="noreferrer">{state.programId}</a>
          </p>
        )}
      </footer>

      {outcome && (
        <div className={`outcome ${outcome.ok ? "good" : "bad"}`} role="status" aria-live="polite">
          <button className="outcome-close" onClick={() => setOutcome(null)} aria-label="Dismiss">×</button>
          <p className="outcome-title">{outcome.title}</p>
          <p className="small" style={{ margin: "0 0 6px" }}>{outcome.detail}</p>
          {outcome.explorer && (
            <a className="tx-link small" href={outcome.explorer} target="_blank" rel="noreferrer">
              View transaction <Arrow />
            </a>
          )}
        </div>
      )}
    </div>
  );
}

function Strip({ p, now }: { p: Program; now: number }) {
  const c = cycleInfo(p, now);
  const status = p.closed ? "Closed" : c.ended ? "Ended" : `Cycle ${c.current}`;
  return (
    <dl className="strip">
      <div>
        <dt>Programme</dt>
        <dd className="display">{status}</dd>
      </div>
      <div>
        <dt>{p.closed || c.ended ? "Grace" : "Next cycle in"}</dt>
        <dd><span className="mono">{p.closed || c.ended ? `${p.grace / 60} min` : mmss(c.secondsLeft)}</span></dd>
      </div>
      <div>
        <dt>In the vault</dt>
        <dd><span className="mono">{amt(p.vaultBalance)}</span></dd>
      </div>
      <div>
        <dt>Paid to vendors</dt>
        <dd><span className="mono">{amt(p.totals.redeemed)}</span></dd>
      </div>
      <div>
        <dt>{p.voucherMode ? "Vouchers reserved" : "Claimed as cash"}</dt>
        <dd><span className="mono">{amt(p.voucherMode ? p.totals.outstandingVouchers : p.totals.claimed)}</span></dd>
      </div>
    </dl>
  );
}

/* ---------------- Ledger ---------------- */

function LedgerView({ s }: { s: Loaded }) {
  const [filter, setFilter] = useState<"all" | "redeemed" | "rejected">("all");
  const [cashout, setCashout] = useState<string | null>(null);
  const p = s.program;
  if (!p) {
    return <div className="empty">No programme yet. Start one from the Donor view.</div>;
  }
  const entries = s.ledger.filter((e) => (filter === "all" ? true : e.kind === filter));

  return (
    <div className="cols">
      <aside>
        <div className="panel">
          <h3>Vendor reconciliation</h3>
          {s.vendors.length === 0 && <p className="small muted" style={{ margin: 0 }}>No vendors approved yet.</p>}
          {s.vendors.map((v) => {
            const fromEvents = s.ledger
              .filter((e): e is Extract<LedgerEntry, { kind: "redeemed" }> => e.kind === "redeemed" && e.vendor === v.label)
              .reduce((acc, e) => acc + BigInt(e.amount), 0n);
            const count = s.ledger.filter((e) => e.kind === "redeemed" && e.vendor === v.label).length;
            const matches = fromEvents === BigInt(v.totalRedeemed) && count === v.redemptionCount;
            return (
              <div className="recon-row" key={v.address}>
                <span className="recon-name">{v.label}{!v.approved && <span className="state-no small"> · revoked</span>}</span>
                <span className="recon-sum">{amt(v.totalRedeemed)}</span>
                <span className={`recon-check ${matches ? "" : "off"}`}>
                  {v.redemptionCount} redemption{v.redemptionCount === 1 ? "" : "s"} ·{" "}
                  {matches ? "matches the vendor's on-chain counter" : "older records beyond this page"}
                </span>
                <span className="small" style={{ gridColumn: "1 / -1" }}>
                  <button className="act quiet" onClick={() => setCashout(v.label)} style={{ marginTop: 6 }}>
                    Cash out to local currency
                  </button>
                </span>
              </div>
            );
          })}
        </div>
        {cashout && (
          <div className="panel">
            <h3><span className="mock-tag">MOCKED</span> · off-ramp</h3>
            <p className="small" style={{ marginTop: 0 }}>
              In production, {cashout} would convert {TOKEN_SYMBOL} to local currency through a licensed off-ramp partner and receive it by bank or mobile money. Nothing is sent here.
            </p>
            <p className="small muted" style={{ marginBottom: 8 }}>
              The real value to a pharmacy depends on this step. It needs a licensed partner and isn&apos;t built.
            </p>
            <button className="act quiet" onClick={() => setCashout(null)}>Close</button>
          </div>
        )}
        <div className="panel">
          <h3>Programme accounts</h3>
          <p className="small" style={{ margin: "0 0 4px" }}>
            Vault <a className="mono" href={explorerAddress(p.vault)} target="_blank" rel="noreferrer">{short(p.vault)}</a>
          </p>
          <p className="small" style={{ margin: "0 0 4px" }}>
            Refunds locked to <strong>{p.refundToLabel}</strong> <span className="mono">{short(p.refundTo)}</span>
          </p>
          <p className="small" style={{ margin: 0 }}>
            Programme <a className="mono" href={explorerAddress(p.address)} target="_blank" rel="noreferrer">{short(p.address)}</a>
          </p>
        </div>
      </aside>

      <section>
        <h2 className="section-title display">Every redemption, matched to its payment</h2>
        <p className="section-lede">Each voucher stub is joined to the payment it triggered. Rejected attempts stay on the record too.</p>
        <div className="filter" role="group" aria-label="Show">
          {(["all", "redeemed", "rejected"] as const).map((f) => (
            <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f === "all" ? "Everything" : f === "redeemed" ? "Redemptions" : "Rejected"}
            </button>
          ))}
        </div>
        {entries.length === 0 ? (
          <div className="empty">{filter === "rejected" ? "No rejected attempts yet." : "Nothing on the record yet."}</div>
        ) : (
          <div className="ledger">
            {entries.map((e) => <Stub key={`${e.signature}-${e.kind}`} e={e} />)}
          </div>
        )}
      </section>
    </div>
  );
}

function Stub({ e }: { e: LedgerEntry }) {
  if (e.kind === "redeemed") {
    return (
      <article className="stub paid">
        <div className="stub-half">
          <p className="stub-kind">Voucher · cycle {e.cycle}</p>
          <div className="stub-main"><span className="stub-who">{e.recipient}</span><span className="stub-amt">{formatAmount(e.amount)}</span></div>
          <div className="stub-meta"><span className="mono">{time(e.time)}</span></div>
        </div>
        <div className="stub-half">
          <p className="stub-kind counter">Paid</p>
          <div className="stub-main"><span className="stub-who">{e.vendor}</span><span className="stub-amt">{amt(e.amount)}</span></div>
          <div className="stub-meta"><TxLink sig={e.signature} label="Payment" /></div>
        </div>
      </article>
    );
  }
  if (e.kind === "rejected") {
    const action = e.instruction === "Redeem" ? "redeem" : e.instruction === "Claim" ? "claim" : e.instruction.toLowerCase();
    return (
      <article className="stub void">
        <div className="stub-half">
          <p className="stub-kind">{e.instruction} attempt</p>
          <div className="stub-main"><span className="stub-who">{e.signer ?? "Unknown"}</span></div>
          <div className="stub-meta"><span className="mono">{time(e.time)}</span></div>
        </div>
        <div className="stub-half">
          <p className="stub-kind counter">Rejected · <span className="mono">{e.error}</span></p>
          <div className="stub-meta" style={{ marginTop: 0 }}>{explain(e.error, action)}</div>
          <div className="stub-meta"><TxLink sig={e.signature} label="Failed transaction" /></div>
        </div>
      </article>
    );
  }
  const text =
    e.kind === "claimed"
      ? `${e.recipient} ${e.voucher ? "received a voucher" : "claimed cash"} for cycle ${e.cycle}`
      : e.kind === "funded"
        ? `${e.funder} funded the vault`
        : `Leftover returned to ${e.refundTo}`;
  return (
    <article className="stub plain">
      <div className="stub-half">
        <p className="stub-kind">{e.kind === "claimed" ? "Claim" : e.kind === "funded" ? "Funding" : "Refund"} · <span className="mono">{time(e.time)}</span></p>
        <div className="stub-main"><span className="stub-who">{text}</span><span className="stub-amt">{amt(e.amount)}</span></div>
        <div className="stub-meta"><TxLink sig={e.signature} /></div>
      </div>
    </article>
  );
}

/* ---------------- Recipient ---------------- */

type ActProps = { s: Loaded; now: number; busy: string | null; act: (key: string, body: Record<string, unknown>, success: string) => void };

function RecipientView({ s, now, busy, act }: ActProps) {
  const [who, setWho] = useState<string>(s.recipientRoles[0]);
  const [vendor, setVendor] = useState<string>(s.vendorRoles[0]);
  const [amount, setAmount] = useState("20");
  const p = s.program;
  if (!p) return <div className="empty">No programme yet. Start one from the Donor view.</div>;
  const c = cycleInfo(p, now);
  const rec = s.recipients.find((r) => r.role === who);
  const label = s.roles[who as keyof typeof s.roles].label;
  const voucherLive = rec && rec.voucherCycle >= 0 && now < p.startTs + (rec.voucherCycle + 1) * p.cycleLength + p.grace;
  const prev = c.current - 1;

  return (
    <div className="cols">
      <aside>
        <div className="who-tabs" role="group" aria-label="Recipient">
          {s.recipientRoles.map((r) => (
            <button key={r} aria-pressed={who === r} onClick={() => setWho(r)}>{s.roles[r].label}</button>
          ))}
        </div>
        <div className="panel">
          <h3>{label}</h3>
          {!rec && <p className="small state-no" style={{ margin: 0 }}>Not enrolled. The NGO enrols recipients.</p>}
          {rec && (
            <>
              <p className="small muted" style={{ margin: 0 }}>{p.voucherMode ? "Voucher left" : "Claimed so far"}</p>
              <p className="big-figure display">{formatAmount(p.voucherMode ? (voucherLive ? rec.voucherBalance : "0") : rec.totalClaimed)}<span className="small mono"> {TOKEN_SYMBOL}</span></p>
              <p className="small muted" style={{ margin: 0 }}>
                {rec.lastClaimedCycle < 0 ? "Hasn't claimed yet." : `Last claimed cycle ${rec.lastClaimedCycle}.`}
                {p.voucherMode && voucherLive && ` Voucher for cycle ${rec.voucherCycle} lapses at the end of its grace window.`}
              </p>
              <p className="small muted" style={{ margin: "8px 0 0" }}>
                Wallet <span className="mono">{short(rec.wallet)}</span>. Holds no SOL: the NGO pays fees, {label} only signs.
              </p>
            </>
          )}
        </div>
      </aside>
      <section>
        <h2 className="section-title display">Claim, then spend at a vendor</h2>
        <p className="section-lede">One claim per cycle. A missed cycle can still be claimed during its {p.grace / 60}-minute grace window.</p>
        <div className="panel">
          <h3>Claim</h3>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button className="act" disabled={busy !== null} onClick={() => act(`claim-${who}`, { action: "claim", program: p.address, role: who, cycle: c.current }, `${label} claimed cycle ${c.current}`)}>
              {busy === `claim-${who}` ? "Claiming…" : `Claim cycle ${c.current}`}
            </button>
          </div>
          {c.prevGraceOpen && (
            <p className="small" style={{ margin: "12px 0 0" }}>
              Missed cycle {prev}? It can still be claimed while its grace window is open.{" "}
              <button className="text-act" disabled={busy !== null} onClick={() => act(`claimprev-${who}`, { action: "claim", program: p.address, role: who, cycle: prev }, `${label} caught up on cycle ${prev}`)}>
                {busy === `claimprev-${who}` ? "Claiming…" : `Claim cycle ${prev}`}
              </button>
            </p>
          )}
          <p className="small muted" style={{ margin: "10px 0 0" }}>
            {p.voucherMode ? `Issues a ${formatAmount(p.entitlement)} ${TOKEN_SYMBOL} voucher. The money stays in the vault until a vendor is paid.` : `Pays ${formatAmount(p.entitlement)} ${TOKEN_SYMBOL} to ${label}'s wallet.`}
          </p>
        </div>
        {p.voucherMode && (
          <div className="panel">
            <h3>Pay a vendor</h3>
            <div className="field-row">
              <div className="field">
                <label htmlFor="vendor">Vendor</label>
                <select id="vendor" value={vendor} onChange={(e) => setVendor(e.target.value)}>
                  {s.vendorRoles.map((v) => {
                    const approved = s.vendors.find((x) => x.role === v)?.approved;
                    return <option key={v} value={v}>{s.roles[v].label}{approved ? " (approved)" : " (not approved)"}</option>;
                  })}
                </select>
              </div>
              <div className="field">
                <label htmlFor="amount">Amount ({TOKEN_SYMBOL})</label>
                <input id="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </div>
            </div>
            <button
              className="act"
              disabled={busy !== null || !(Number(amount) > 0)}
              onClick={() => act(`redeem-${who}`, { action: "redeem", program: p.address, role: who, vendor, amount: Number(amount) }, `${s.roles[vendor as keyof typeof s.roles].label} paid ${amount} ${TOKEN_SYMBOL}`)}
            >
              {busy === `redeem-${who}` ? "Paying…" : `Pay ${s.roles[vendor as keyof typeof s.roles].label}`}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

/* ---------------- NGO ---------------- */

function NgoView({ s, now, busy, act }: ActProps) {
  const p = s.program;
  if (!p) return <div className="empty">No programme yet. Start one from the Donor view.</div>;
  const c = cycleInfo(p, now);
  return (
    <div className="cols">
      <aside>
        <div className="panel">
          <h3>Programme rules</h3>
          <p className="small" style={{ margin: "0 0 4px" }}>{formatAmount(p.entitlement)} {TOKEN_SYMBOL} per person per cycle</p>
          <p className="small" style={{ margin: "0 0 4px" }}>Cycle {p.cycleLength / 60} min · grace {p.grace / 60} min · {c.lastCycle + 1} cycles</p>
          <p className="small" style={{ margin: 0 }}>{p.voucherMode ? "Voucher mode: spend only at approved vendors" : "Cash mode"}</p>
        </div>
        <div className="panel">
          <h3>End early</h3>
          <p className="small muted" style={{ marginTop: 0 }}>Closing stops claims and payments. Leftover funds can then only go back to the donor.</p>
          <button className="act danger" disabled={busy !== null || p.closed} onClick={() => act("close", { action: "close", program: p.address }, "Programme closed")}>
            {p.closed ? "Closed" : busy === "close" ? "Closing…" : "Close programme"}
          </button>
        </div>
      </aside>
      <section>
        <h2 className="section-title display">Who can claim, and where it can be spent</h2>
        <p className="section-lede">These two lists are trusted inputs: the program enforces them, but can&apos;t tell a real person from a ghost or an honest shop from a colluding one.</p>
        <div className="panel">
          <h3>Recipients</h3>
          <div className="people">
            {s.recipientRoles.map((r) => {
              const rec = s.recipients.find((x) => x.role === r);
              return (
                <div className="person" key={r}>
                  <div>
                    <div className="person-name">{s.roles[r].label}</div>
                    <div className="person-state">{rec ? <span className="state-ok">Enrolled</span> : "Not enrolled"} · <span className="mono">{short(s.roles[r].address)}</span></div>
                  </div>
                  {!rec && (
                    <button className="act" disabled={busy !== null || p.closed} onClick={() => act(`enrol-${r}`, { action: "enrol", program: p.address, role: r }, `${s.roles[r].label} enrolled`)}>
                      {busy === `enrol-${r}` ? "Enrolling…" : "Enrol"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        {p.voucherMode && (
          <div className="panel">
            <h3>Vendors</h3>
            <div className="people">
              {s.vendorRoles.map((v) => {
                const ven = s.vendors.find((x) => x.role === v);
                return (
                  <div className="person" key={v}>
                    <div>
                      <div className="person-name">{s.roles[v].label}</div>
                      <div className="person-state">
                        {ven ? (ven.approved ? <span className="state-ok">Approved</span> : <span className="state-no">Revoked</span>) : "Not approved"} · <span className="mono">{short(s.roles[v].address)}</span>
                      </div>
                    </div>
                    {!ven ? (
                      <button className="act" disabled={busy !== null || p.closed} onClick={() => act(`approve-${v}`, { action: "approve", program: p.address, role: v }, `${s.roles[v].label} approved`)}>
                        {busy === `approve-${v}` ? "Approving…" : "Approve"}
                      </button>
                    ) : (
                      <button className="act quiet" disabled={busy !== null || p.closed} onClick={() => act(`set-${v}`, { action: "setVendor", program: p.address, role: v, approved: !ven.approved }, `${s.roles[v].label} ${ven.approved ? "revoked" : "re-approved"}`)}>
                        {busy === `set-${v}` ? "Saving…" : ven.approved ? "Revoke" : "Re-approve"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

/* ---------------- Donor ---------------- */

function DonorView({ s, now, busy, act }: ActProps) {
  const [form, setForm] = useState({ entitlement: "50", cycleMinutes: "3", graceMinutes: "1", cycles: "20", voucherMode: true, fund: "500" });
  const [topUp, setTopUp] = useState("100");
  const p = s.program;
  const c = p ? cycleInfo(p, now) : null;
  const canWithdraw = p && (p.closed || now >= p.endTs + p.grace) && BigInt(p.vaultBalance) > 0n;
  const graceBad = Number(form.graceMinutes) >= Number(form.cycleMinutes);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  const donorBalance = "balances" in s ? s.balances.donor : null;

  return (
    <div className="cols">
      <aside>
        <div className="panel">
          <h3>Donor</h3>
          <p className="small muted" style={{ margin: 0 }}>Balance</p>
          <p className="big-figure display">{donorBalance ? formatAmount(donorBalance) : "-"}<span className="small mono"> {TOKEN_SYMBOL}</span></p>
          <p className="small muted" style={{ margin: 0 }}>Every programme locks its refund address to this wallet when it is created. The NGO can&apos;t change it.</p>
        </div>
        {p && (
          <div className="panel">
            <h3>Leftover funds</h3>
            <p className="small muted" style={{ marginTop: 0 }}>
              {canWithdraw
                ? `${amt(p.vaultBalance)} can go back to you now.`
                : p.closed || (c && c.ended)
                  ? "Returnable once the grace window after the end date passes."
                  : "Returnable after the programme ends or the NGO closes it."}
            </p>
            <button className="act" disabled={busy !== null || !canWithdraw} onClick={() => act("withdraw", { action: "withdraw", program: p.address }, "Leftover returned to the donor")}>
              {busy === "withdraw" ? "Returning…" : "Return leftover to donor"}
            </button>
          </div>
        )}
      </aside>
      <section>
        <h2 className="section-title display">{p && !p.closed ? "Fund the programme" : "Start a programme"}</h2>
        <p className="section-lede">The NGO runs it; the program holds the money. Cycles are minutes long here so the whole lifecycle fits in a demo.</p>
        {p && !p.closed && (
          <div className="panel">
            <h3>Top up the vault</h3>
            <div className="field" style={{ maxWidth: 220 }}>
              <label htmlFor="topup">Amount ({TOKEN_SYMBOL})</label>
              <input id="topup" inputMode="decimal" value={topUp} onChange={(e) => setTopUp(e.target.value)} />
            </div>
            <button className="act" disabled={busy !== null || !(Number(topUp) > 0)} onClick={() => act("fund", { action: "fund", program: p.address, amount: Number(topUp) }, `Vault topped up by ${topUp} ${TOKEN_SYMBOL}`)}>
              {busy === "fund" ? "Funding…" : "Fund"}
            </button>
          </div>
        )}
        <div className="panel">
          <h3>{p && !p.closed ? "Or start a new programme" : "New programme"}</h3>
          <div className="field-row">
            <div className="field"><label htmlFor="ent">Entitlement per cycle ({TOKEN_SYMBOL})</label><input id="ent" inputMode="decimal" value={form.entitlement} onChange={set("entitlement")} /></div>
            <div className="field"><label htmlFor="fund">Initial funding ({TOKEN_SYMBOL})</label><input id="fund" inputMode="decimal" value={form.fund} onChange={set("fund")} /></div>
          </div>
          <div className="field-row">
            <div className="field"><label htmlFor="cyc">Cycle length (minutes)</label><input id="cyc" inputMode="numeric" value={form.cycleMinutes} onChange={set("cycleMinutes")} /></div>
            <div className="field"><label htmlFor="gr">Grace window (minutes)</label><input id="gr" inputMode="numeric" value={form.graceMinutes} onChange={set("graceMinutes")} aria-invalid={graceBad} /></div>
          </div>
          <div className="field-row">
            <div className="field"><label htmlFor="n">Number of cycles</label><input id="n" inputMode="numeric" value={form.cycles} onChange={set("cycles")} /></div>
            <div />
          </div>
          <label className="check"><input type="checkbox" checked={form.voucherMode} onChange={set("voucherMode")} /> Voucher mode: spend only at approved vendors</label>
          {graceBad && <p className="small state-no" style={{ marginTop: -6 }}>Grace must be shorter than a cycle.</p>}
          <button
            className="act"
            disabled={busy !== null || graceBad}
            onClick={() =>
              act("create", { action: "create", entitlement: Number(form.entitlement), cycleMinutes: Number(form.cycleMinutes), graceMinutes: Number(form.graceMinutes), cycles: Number(form.cycles), voucherMode: form.voucherMode, fund: Number(form.fund) }, "Programme created and funded")
            }
          >
            {busy === "create" ? "Creating…" : "Create and fund"}
          </button>
        </div>
      </section>
    </div>
  );
}
