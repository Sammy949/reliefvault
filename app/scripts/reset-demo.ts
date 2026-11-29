// Fresh demo programme for a recording or a judge's first look. Run from app/:
//   bun run reset:demo                         # the live site
//   bun run reset:demo http://localhost:3007   # a local dev server
//
// Creates a new programme through the app's own API (so every transaction is
// signed by the right demo party), funds it, enrols three recipients, proposes
// two vendors and approves one. It plans no cycle, so the demo starts with
// "Plan cycle 0". The app always shows the latest programme; older ones stay
// on-chain but drop out of view.

const FUND = 2000; // test dUSDC moved from the donor into each new vault
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const base = (process.argv[2] ?? "https://reliefvault.vercel.app").replace(/\/$/, "");

const steps: [string, Record<string, unknown>][] = [
  ["Create the programme and fund 2,000 dUSDC", { action: "create", actor: "manager", days: 30, graceMinutes: 10, voucherMode: true, fund: FUND }],
  ["Enrol Amina", { action: "enrol", actor: "officer", recipient: "amina" }],
  ["Enrol Joseph", { action: "enrol", actor: "officer", recipient: "joseph" }],
  ["Enrol Grace", { action: "enrol", actor: "officer", recipient: "grace" }],
  ["Propose Lifeline Pharmacy", { action: "proposeVendor", actor: "manager", vendor: "pharmacy" }],
  ["Propose Market Grocer", { action: "proposeVendor", actor: "manager", vendor: "grocer" }],
  ["Approve Lifeline Pharmacy", { action: "approveVendor", actor: "finance", vendor: "pharmacy" }],
];

type Result = { ok?: boolean; reason?: string; error?: string };

async function post(body: Record<string, unknown>): Promise<Result> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(`${base}/api/action`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      return (await res.json().catch(() => ({ ok: false, reason: `HTTP ${res.status}` }))) as Result;
    } catch (e) {
      if (attempt >= 3) return { ok: false, reason: `Network error: ${(e as Error).message}` };
      await sleep(3000);
    }
  }
}

console.log(`Resetting the demo on ${base}\n`);

for (const [label, body] of steps) {
  const r = await post(body);
  if (!r.ok) {
    console.error(`  ✗ ${label}: ${r.reason || r.error || "failed"}`);
    // SPL Token's error 0x1 is InsufficientFunds: the donor can't cover the deposit.
    if (body.action === "create" && /custom program error: 0x1\b/.test(`${r.reason} ${r.error}`)) {
      console.error(`\nThe donor doesn't have ${FUND} test dUSDC left. Mint more (10,000 to the donor; needs app/.env and keys/), then run this again:`);
      console.error("  bun run setup:devnet");
      process.exit(1);
    }
    console.error("\nStopped. Nothing after this step was sent. Run it again to start over with a new programme.");
    process.exit(1);
  }
  console.log(`  ✓ ${label}`);
  await sleep(1200);
}

await sleep(2000);
const s = await (await fetch(`${base}/api/state`)).json();
const p = s.program;
const vendors = s.vendors.map((v: { party: string; status: string }) => `${v.party} ${v.status.toLowerCase()}`).join(", ");
console.log(`\nReady. Vault ${Number(p.vaultBalance) / 1e6} dUSDC, ${s.cycles.length} cycles, ${s.recipients.length} recipients enrolled, ${vendors}.`);

export {};
