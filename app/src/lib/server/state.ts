import "server-only";
import {
  getBase58Decoder,
  getBase64Encoder,
  type Address,
  type Base58EncodedBytes,
  type ReadonlyUint8Array,
  type Signature,
} from "@solana/kit";
import { TOKEN_PROGRAM_ADDRESS, findAssociatedTokenPda, getTokenDecoder } from "@solana-program/token";
import {
  AID_PROGRAM_DISCRIMINATOR,
  CLAIMED_EVENT_DISCRIMINATOR,
  FUNDED_EVENT_DISCRIMINATOR,
  REDEEMED_EVENT_DISCRIMINATOR,
  REFUNDED_EVENT_DISCRIMINATOR,
  getAidProgramDecoder,
  getClaimedEventDecoder,
  getFundedEventDecoder,
  getRecipientDecoder,
  getRedeemedEventDecoder,
  getRefundedEventDecoder,
  getVendorDecoder,
  findRecipientPda,
  findVendorPda,
} from "@/generated/reliefvault";
import { PROGRAM_ID } from "@/lib/config";
import { rpc } from "./rpc";
import { demoKeys, RECIPIENT_ROLES, ROLE_LABELS, ROLES, VENDOR_ROLES, type Role } from "./keys";
import { errorFromLogs } from "./send";

const b58 = getBase58Decoder();
const b64 = getBase64Encoder();
const bytes58 = (b: ReadonlyUint8Array) => b58.decode(b) as Base58EncodedBytes;

function eq(a: ReadonlyUint8Array, b: ReadonlyUint8Array) {
  if (a.length < b.length) return false;
  for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

async function programAccounts(discriminator: ReadonlyUint8Array, field?: { offset: number; address: Address }) {
  const filters: { memcmp: { offset: bigint; bytes: Base58EncodedBytes; encoding: "base58" } }[] = [
    { memcmp: { offset: 0n, bytes: bytes58(discriminator), encoding: "base58" } },
  ];
  if (field) filters.push({ memcmp: { offset: BigInt(field.offset), bytes: field.address as unknown as Base58EncodedBytes, encoding: "base58" } });
  const res = await rpc.getProgramAccounts(PROGRAM_ID, { encoding: "base64", filters, commitment: "confirmed" }).send();
  return res.map((a) => ({ address: a.pubkey, data: b64.encode(a.account.data[0]) }));
}

export type LedgerEntry =
  | { kind: "redeemed"; signature: Signature; time: number | null; vendor: string; recipient: string; amount: string; cycle: number }
  | { kind: "claimed"; signature: Signature; time: number | null; recipient: string; amount: string; cycle: number; voucher: boolean }
  | { kind: "funded"; signature: Signature; time: number | null; funder: string; amount: string }
  | { kind: "refunded"; signature: Signature; time: number | null; refundTo: string; amount: string }
  | { kind: "rejected"; signature: Signature; time: number | null; instruction: string; error: string; signer: string | null };

// Confirmed transactions never change; cache their parsed entries per signature.
const txCache = new Map<string, LedgerEntry[]>();

function ixName(logs: readonly string[]) {
  for (const l of logs) {
    const m = l.match(/Program log: Instruction: (\w+)/);
    if (m) return m[1];
  }
  return "Unknown";
}

async function parseTx(signature: Signature, labels: Map<string, string>): Promise<LedgerEntry[]> {
  const hit = txCache.get(signature);
  if (hit) return hit;
  const tx = await rpc
    .getTransaction(signature, { maxSupportedTransactionVersion: 1, encoding: "json", commitment: "confirmed" })
    .send();
  if (!tx) return [];
  const time = tx.blockTime ? Number(tx.blockTime) : null;
  const logs = tx.meta?.logMessages ?? [];
  const label = (a: string) => labels.get(a) ?? a;
  const entries: LedgerEntry[] = [];

  if (tx.meta?.err) {
    const keys = tx.transaction.message.accountKeys;
    // Second signer is the acting party (first is the fee sponsor).
    const signer = keys.length > 1 && tx.transaction.message.header.numRequiredSignatures > 1 ? label(keys[1]) : null;
    entries.push({ kind: "rejected", signature, time, instruction: ixName(logs), error: errorFromLogs(logs) ?? "Failed", signer });
  } else {
    for (const l of logs) {
      if (!l.startsWith("Program data: ")) continue;
      const data = b64.encode(l.slice("Program data: ".length));
      if (eq(data, REDEEMED_EVENT_DISCRIMINATOR)) {
        const e = getRedeemedEventDecoder().decode(data);
        entries.push({ kind: "redeemed", signature, time, vendor: label(e.vendor), recipient: label(e.recipient), amount: e.amount.toString(), cycle: Number(e.cycle) });
      } else if (eq(data, CLAIMED_EVENT_DISCRIMINATOR)) {
        const e = getClaimedEventDecoder().decode(data);
        entries.push({ kind: "claimed", signature, time, recipient: label(e.recipient), amount: e.amount.toString(), cycle: Number(e.cycle), voucher: e.voucher });
      } else if (eq(data, FUNDED_EVENT_DISCRIMINATOR)) {
        const e = getFundedEventDecoder().decode(data);
        entries.push({ kind: "funded", signature, time, funder: label(e.funder), amount: e.amount.toString() });
      } else if (eq(data, REFUNDED_EVENT_DISCRIMINATOR)) {
        const e = getRefundedEventDecoder().decode(data);
        entries.push({ kind: "refunded", signature, time, refundTo: label(e.refundTo), amount: e.amount.toString() });
      }
    }
  }
  txCache.set(signature, entries);
  return entries;
}

async function readState() {
  const { signers, mint } = await demoKeys();
  const sponsor = signers.sponsor.address;
  const labels = new Map<string, string>(ROLES.map((r) => [signers[r].address, ROLE_LABELS[r]]));
  const roleOf = (a: string) => ROLES.find((r) => signers[r].address === a) ?? null;

  const slotTime = await rpc.getBlockTime(await rpc.getSlot({ commitment: "confirmed" }).send()).send();
  const now = Number(slotTime ?? Math.floor(Date.now() / 1000));

  // Latest programme run by the demo NGO (authority field at offset 8).
  const progs = (await programAccounts(AID_PROGRAM_DISCRIMINATOR, { offset: 8, address: sponsor }))
    .map((a) => ({ address: a.address, ...getAidProgramDecoder().decode(a.data) }))
    .sort((a, b) => Number(b.startTs - a.startTs));
  const p = progs[0];

  const base = {
    now,
    programId: PROGRAM_ID,
    mint,
    roles: Object.fromEntries(ROLES.map((r) => [r, { address: signers[r].address, label: ROLE_LABELS[r] }])) as unknown as Record<Role, { address: string; label: string }>,
    recipientRoles: RECIPIENT_ROLES,
    vendorRoles: VENDOR_ROLES,
  };
  if (!p) return { ...base, program: null };

  // Recipient and vendor PDAs come from known seeds, so one getMultipleAccounts call
  // replaces two getProgramAccounts scans and the per-wallet token reads. Public devnet
  // rate-limits getProgramAccounts hard enough that the scans failed most polls.
  const ataOf = async (owner: Address) => (await findAssociatedTokenPda({ owner, mint: p.mint, tokenProgram: TOKEN_PROGRAM_ADDRESS }))[0];
  const balanceRoles = [...RECIPIENT_ROLES, ...VENDOR_ROLES, "donor" as const];
  const vault = await ataOf(p.address);
  const recPdas = await Promise.all(RECIPIENT_ROLES.map(async (r) => (await findRecipientPda({ aidProgram: p.address, wallet: signers[r].address }))[0]));
  const venPdas = await Promise.all(VENDOR_ROLES.map(async (r) => (await findVendorPda({ aidProgram: p.address, wallet: signers[r].address }))[0]));
  const balAtas = await Promise.all(balanceRoles.map((r) => ataOf(signers[r].address)));
  const keys = [...recPdas, ...venPdas, vault, ...balAtas];
  const [multi, sigs] = await Promise.all([
    rpc.getMultipleAccounts(keys, { encoding: "base64", commitment: "confirmed" }).send(),
    rpc.getSignaturesForAddress(p.address, { limit: 60, commitment: "confirmed" }).send(),
  ]);
  const accs = multi.value.map((a, i) => (a ? { address: keys[i], data: b64.encode(a.data[0]) } : null));
  const recAccs = accs.slice(0, recPdas.length).filter((a) => a !== null);
  const venAccs = accs.slice(recPdas.length, recPdas.length + venPdas.length).filter((a) => a !== null);
  const tokenDecoder = getTokenDecoder();
  const vaultAcc = accs[recPdas.length + venPdas.length];
  const balAccs = accs.slice(recPdas.length + venPdas.length + 1);

  const recipients = recAccs.map((a) => {
    const r = getRecipientDecoder().decode(a.data);
    return {
      address: a.address,
      wallet: r.wallet,
      role: roleOf(r.wallet),
      label: labels.get(r.wallet) ?? r.wallet,
      active: r.active,
      lastClaimedCycle: Number(r.lastClaimedCycle),
      totalClaimed: r.totalClaimed.toString(),
      voucherBalance: r.voucherBalance.toString(),
      voucherCycle: Number(r.voucherCycle),
    };
  });
  const vendors = venAccs.map((a) => {
    const v = getVendorDecoder().decode(a.data);
    return {
      address: a.address,
      wallet: v.wallet,
      role: roleOf(v.wallet),
      label: labels.get(v.wallet) ?? v.wallet,
      approved: v.approved,
      totalRedeemed: v.totalRedeemed.toString(),
      redemptionCount: Number(v.redemptionCount),
    };
  });

  // Parse transactions in small batches to stay inside public RPC limits.
  const ledger: LedgerEntry[] = [];
  const list = sigs.map((s) => s.signature);
  for (let i = 0; i < list.length; i += 6) {
    const chunk = await Promise.all(list.slice(i, i + 6).map((s) => parseTx(s, labels)));
    chunk.forEach((c) => ledger.push(...c));
  }

  const balances = balanceRoles.map((r, i) => {
    const a = balAccs[i];
    return [r, a ? tokenDecoder.decode(a.data).amount.toString() : "0"] as const;
  });

  return {
    ...base,
    program: {
      address: p.address,
      vault,
      vaultBalance: vaultAcc ? tokenDecoder.decode(vaultAcc.data).amount.toString() : "0",
      refundTo: p.refundTo,
      refundToLabel: labels.get(p.refundTo) ?? p.refundTo,
      entitlement: p.entitlementPerCycle.toString(),
      cycleLength: Number(p.cycleLengthSecs),
      startTs: Number(p.startTs),
      endTs: Number(p.endTs),
      grace: Number(p.graceSecs),
      voucherMode: p.voucherMode,
      closed: p.closed,
      totals: {
        funded: p.totalFunded.toString(),
        claimed: p.totalClaimed.toString(),
        redeemed: p.totalRedeemed.toString(),
        refunded: p.totalRefunded.toString(),
        outstandingVouchers: p.outstandingVouchers.toString(),
      },
    },
    recipients,
    vendors,
    ledger,
    balances: Object.fromEntries(balances) as Record<string, string>,
  };
}

// Every open tab polls. Share one chain read across concurrent requests and reuse it
// for a few seconds, so visitors don't multiply RPC load. Actions invalidate it.
const TTL_MS = 4000;
let cached: { at: number; value: Promise<Awaited<ReturnType<typeof readState>>> } | null = null;

export function getState() {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  const value = readState();
  const entry = { at: Date.now(), value };
  cached = entry;
  value.catch(() => {
    if (cached === entry) cached = null;
  });
  return value;
}

export function invalidateState() {
  cached = null;
}

export type AppState = Awaited<ReturnType<typeof readState>>;
