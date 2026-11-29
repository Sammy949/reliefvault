import "server-only";
import {
  getBase58Decoder,
  getBase58Encoder,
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
  CYCLE_APPROVED_EVENT_DISCRIMINATOR,
  CYCLE_CLOSED_EVENT_DISCRIMINATOR,
  CYCLE_PLANNED_EVENT_DISCRIMINATOR,
  ENROLLED_EVENT_DISCRIMINATOR,
  FUNDED_EVENT_DISCRIMINATOR,
  PROGRAM_CREATED_EVENT_DISCRIMINATOR,
  REDEEMED_EVENT_DISCRIMINATOR,
  REFUNDED_EVENT_DISCRIMINATOR,
  ROLE_REVOKED_EVENT_DISCRIMINATOR,
  ROLE_SET_EVENT_DISCRIMINATOR,
  VENDOR_APPROVED_EVENT_DISCRIMINATOR,
  VENDOR_PROPOSED_EVENT_DISCRIMINATOR,
  VENDOR_REVOKED_EVENT_DISCRIMINATOR,
  CycleStatus,
  RoleKind,
  VendorStatus,
  findCyclePda,
  findOrgPda,
  findRecipientPda,
  findRolePda,
  findVendorPda,
  getAidProgramDecoder,
  getClaimedEventDecoder,
  getCycleApprovedEventDecoder,
  getCycleClosedEventDecoder,
  getCycleDecoder,
  getCyclePlannedEventDecoder,
  getEnrolledEventDecoder,
  getFundedEventDecoder,
  getProgramCreatedEventDecoder,
  getRecipientDecoder,
  getRedeemedEventDecoder,
  getRefundedEventDecoder,
  getRoleDecoder,
  getRoleRevokedEventDecoder,
  getRoleSetEventDecoder,
  getVendorApprovedEventDecoder,
  getVendorDecoder,
  getVendorProposedEventDecoder,
  getVendorRevokedEventDecoder,
} from "@/generated/reliefvault";
import { PROGRAM_ID } from "@/lib/config";
import { PARTIES, PARTY_INFO, RECIPIENTS, STAFF, VENDORS, type Party, type RoleName } from "@/lib/parties";
import { rpc } from "./rpc";
import { demoKeys } from "./keys";
import { errorFromLogs } from "./send";

const b58 = getBase58Decoder();
const b58enc = getBase58Encoder();
const b64 = getBase64Encoder();
const bytes58 = (b: ReadonlyUint8Array) => b58.decode(b) as Base58EncodedBytes;

function startsWith(a: ReadonlyUint8Array, b: ReadonlyUint8Array) {
  if (a.length < b.length) return false;
  for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

const ROLE_NAME: Record<RoleKind, RoleName> = {
  [RoleKind.ProgrammeManager]: "Programme manager",
  [RoleKind.Finance]: "Finance",
  [RoleKind.FieldOfficer]: "Field officer",
};
export type CycleStatusName = "Planned" | "Approved" | "Closed";
export type VendorStatusName = "Proposed" | "Approved" | "Revoked";
const CYCLE_STATUS: Record<CycleStatus, CycleStatusName> = { [CycleStatus.Planned]: "Planned", [CycleStatus.Approved]: "Approved", [CycleStatus.Closed]: "Closed" };
const VENDOR_STATUS: Record<VendorStatus, VendorStatusName> = { [VendorStatus.Proposed]: "Proposed", [VendorStatus.Approved]: "Approved", [VendorStatus.Revoked]: "Revoked" };

type Base = { signature: Signature; time: number | null };
/** One row per on-chain event, plus one per rejected transaction. Addresses are raw. */
export type LedgerEntry = Base &
  (
    | { kind: "redeemed"; vendor: string; recipient: string; amount: string; cycle: number }
    | { kind: "claimed"; recipient: string; amount: string; cycle: number; voucher: boolean }
    | { kind: "funded"; funder: string; amount: string }
    | { kind: "refunded"; refundTo: string; amount: string }
    | { kind: "programCreated"; actor: string; refundTo: string }
    | { kind: "cyclePlanned"; actor: string; cycle: number; entitlement: string; opensTs: number; closesTs: number }
    | { kind: "cycleApproved"; actor: string; cycle: number }
    | { kind: "cycleClosed"; cycle: number; lapsed: string }
    | { kind: "vendorProposed"; actor: string; vendor: string }
    | { kind: "vendorApproved"; actor: string; vendor: string }
    | { kind: "vendorRevoked"; actor: string; vendor: string }
    | { kind: "enrolled"; actor: string; recipient: string }
    | { kind: "roleSet"; key: string; role: RoleName }
    | { kind: "roleRevoked"; key: string; role: RoleName }
    | { kind: "rejected"; instruction: string; error: string; actor: string | null; cycle: number | null; accounts: string[] }
  );

// Confirmed transactions never change; cache their parsed entries per signature.
const txCache = new Map<string, LedgerEntry[]>();

function ixName(logs: readonly string[]) {
  for (const l of logs) {
    const m = l.match(/Program log: Instruction: (\w+)/);
    if (m) return m[1];
  }
  return "Unknown";
}

function decodeEvent(base: Base, data: ReadonlyUint8Array): LedgerEntry | null {
  const is = (d: ReadonlyUint8Array) => startsWith(data, d);
  if (is(REDEEMED_EVENT_DISCRIMINATOR)) {
    const e = getRedeemedEventDecoder().decode(data);
    return { ...base, kind: "redeemed", vendor: e.vendor, recipient: e.recipient, amount: e.amount.toString(), cycle: e.cycle };
  }
  if (is(CLAIMED_EVENT_DISCRIMINATOR)) {
    const e = getClaimedEventDecoder().decode(data);
    return { ...base, kind: "claimed", recipient: e.recipient, amount: e.amount.toString(), cycle: e.cycle, voucher: e.voucher };
  }
  if (is(FUNDED_EVENT_DISCRIMINATOR)) {
    const e = getFundedEventDecoder().decode(data);
    return { ...base, kind: "funded", funder: e.funder, amount: e.amount.toString() };
  }
  if (is(REFUNDED_EVENT_DISCRIMINATOR)) {
    const e = getRefundedEventDecoder().decode(data);
    return { ...base, kind: "refunded", refundTo: e.refundTo, amount: e.amount.toString() };
  }
  if (is(PROGRAM_CREATED_EVENT_DISCRIMINATOR)) {
    const e = getProgramCreatedEventDecoder().decode(data);
    return { ...base, kind: "programCreated", actor: e.createdBy, refundTo: e.refundTo };
  }
  if (is(CYCLE_PLANNED_EVENT_DISCRIMINATOR)) {
    const e = getCyclePlannedEventDecoder().decode(data);
    return { ...base, kind: "cyclePlanned", actor: e.plannedBy, cycle: e.index, entitlement: e.entitlement.toString(), opensTs: Number(e.opensTs), closesTs: Number(e.closesTs) };
  }
  if (is(CYCLE_APPROVED_EVENT_DISCRIMINATOR)) {
    const e = getCycleApprovedEventDecoder().decode(data);
    return { ...base, kind: "cycleApproved", actor: e.approvedBy, cycle: e.index };
  }
  if (is(CYCLE_CLOSED_EVENT_DISCRIMINATOR)) {
    const e = getCycleClosedEventDecoder().decode(data);
    return { ...base, kind: "cycleClosed", cycle: e.index, lapsed: e.lapsed.toString() };
  }
  if (is(VENDOR_PROPOSED_EVENT_DISCRIMINATOR)) {
    const e = getVendorProposedEventDecoder().decode(data);
    return { ...base, kind: "vendorProposed", actor: e.proposedBy, vendor: e.wallet };
  }
  if (is(VENDOR_APPROVED_EVENT_DISCRIMINATOR)) {
    const e = getVendorApprovedEventDecoder().decode(data);
    return { ...base, kind: "vendorApproved", actor: e.approvedBy, vendor: e.wallet };
  }
  if (is(VENDOR_REVOKED_EVENT_DISCRIMINATOR)) {
    const e = getVendorRevokedEventDecoder().decode(data);
    return { ...base, kind: "vendorRevoked", actor: e.revokedBy, vendor: e.wallet };
  }
  if (is(ENROLLED_EVENT_DISCRIMINATOR)) {
    const e = getEnrolledEventDecoder().decode(data);
    return { ...base, kind: "enrolled", actor: e.enrolledBy, recipient: e.wallet };
  }
  if (is(ROLE_SET_EVENT_DISCRIMINATOR)) {
    const e = getRoleSetEventDecoder().decode(data);
    return { ...base, kind: "roleSet", key: e.key, role: ROLE_NAME[e.kind] };
  }
  if (is(ROLE_REVOKED_EVENT_DISCRIMINATOR)) {
    const e = getRoleRevokedEventDecoder().decode(data);
    return { ...base, kind: "roleRevoked", key: e.key, role: ROLE_NAME[e.kind] };
  }
  return null;
}

async function parseTx(signature: Signature): Promise<LedgerEntry[]> {
  const hit = txCache.get(signature);
  if (hit) return hit;
  const tx = await rpc
    .getTransaction(signature, { maxSupportedTransactionVersion: 1, encoding: "json", commitment: "confirmed" })
    .send();
  if (!tx) return [];
  const base: Base = { signature, time: tx.blockTime ? Number(tx.blockTime) : null };
  const logs = tx.meta?.logMessages ?? [];
  const entries: LedgerEntry[] = [];

  if (tx.meta?.err) {
    const msg = tx.transaction.message;
    // The second signer is the acting party; the first is the fee sponsor.
    const actor = msg.header.numRequiredSignatures > 1 ? msg.accountKeys[1] : null;
    // Find our instruction to recover what it targeted: its accounts, and the cycle
    // index for cycle instructions (a u32 right after the 8-byte discriminator).
    const ix = msg.instructions.find((i) => msg.accountKeys[i.programIdIndex] === PROGRAM_ID);
    const accounts = ix ? ix.accounts.map((a) => msg.accountKeys[a]) : [];
    const name = ixName(logs);
    let cycle: number | null = null;
    if (ix && ["ApproveCycle", "CloseCycle", "Claim", "Redeem", "PlanCycle"].includes(name)) {
      const data = b58enc.encode(ix.data);
      if (data.length >= 12) cycle = data[8] | (data[9] << 8) | (data[10] << 16) | (data[11] << 24);
    }
    entries.push({ ...base, kind: "rejected", instruction: name, error: errorFromLogs(logs) ?? "Failed", actor, cycle, accounts });
  } else {
    for (const l of logs) {
      if (!l.startsWith("Program data: ")) continue;
      const e = decodeEvent(base, b64.encode(l.slice("Program data: ".length)));
      if (e) entries.push(e);
    }
  }
  txCache.set(signature, entries);
  return entries;
}

async function latestProgram(org: Address) {
  // AidProgram.org sits right after the 8-byte discriminator.
  const filters = [
    { memcmp: { offset: 0n, bytes: bytes58(AID_PROGRAM_DISCRIMINATOR), encoding: "base58" as const } },
    { memcmp: { offset: 8n, bytes: org as unknown as Base58EncodedBytes, encoding: "base58" as const } },
  ];
  if (gpaRefused) return latestProgramFromHistory(org);
  try {
    const res = await rpc.getProgramAccounts(PROGRAM_ID, { encoding: "base64", filters, commitment: "confirmed" }).send();
    return res
      .map((a) => ({ address: a.pubkey, ...getAidProgramDecoder().decode(b64.encode(a.account.data[0])) }))
      .sort((a, b) => Number(b.createdTs - a.createdTs))[0];
  } catch {
    // Some RPC providers refuse getProgramAccounts outright (HTTP 400 on free plans).
    // Don't ask again on this instance: a refused call still costs throughput.
    gpaRefused = true;
    return latestProgramFromHistory(org);
  }
}

let gpaRefused = false;

/** Last programme found through history, keyed by org, plus the org signature it came from. */
const historyHit = new Map<string, { topSig: Signature; address: Address | null }>();

/**
 * Fallback without getProgramAccounts: create_program is one of the few
 * instructions that takes the Org account, so the newest org transaction that
 * also holds an AidProgram account names the latest programme. Cached until a
 * new transaction touches the org, so polling costs one call.
 */
async function latestProgramFromHistory(org: Address) {
  const sigs = await rpc.getSignaturesForAddress(org, { limit: 25, commitment: "confirmed" }).send();
  const ok = sigs.filter((s) => !s.err);
  const top = ok[0]?.signature;
  let address = top && historyHit.get(org)?.topSig === top ? historyHit.get(org)!.address : undefined;
  if (address === undefined) {
    address = null;
    for (const s of ok) {
      const tx = await rpc.getTransaction(s.signature, { maxSupportedTransactionVersion: 1, encoding: "json", commitment: "confirmed" }).send();
      const keys = (tx?.transaction.message.accountKeys ?? []) as Address[];
      if (!keys.length) continue;
      const infos = await rpc.getMultipleAccounts(keys, { encoding: "base64", commitment: "confirmed" }).send();
      const hit = infos.value.findIndex((a) => {
        if (!a || a.owner !== PROGRAM_ID) return false;
        const data = b64.encode(a.data[0]);
        return startsWith(data, AID_PROGRAM_DISCRIMINATOR) && b58.decode(data.slice(8, 40)) === org;
      });
      if (hit >= 0) {
        address = keys[hit];
        break;
      }
    }
    if (top) historyHit.set(org, { topSig: top, address });
  }
  if (!address) return undefined;
  const acc = await rpc.getAccountInfo(address, { encoding: "base64", commitment: "confirmed" }).send();
  if (!acc.value) return undefined;
  return { address, ...getAidProgramDecoder().decode(b64.encode(acc.value.data[0])) };
}

async function parseSignatures(list: Signature[]) {
  // Small batches; the throttled transport paces them further.
  const out: LedgerEntry[] = [];
  for (let i = 0; i < list.length; i += 3) {
    const chunk = await Promise.all(list.slice(i, i + 3).map(parseTx));
    chunk.forEach((c) => out.push(...c));
  }
  return out;
}

type SigInfo = Awaited<ReturnType<ReturnType<typeof rpc.getSignaturesForAddress>["send"]>>[number];
/** Signatures seen per address, newest first. Later reads only ask for what's newer. */
const sigLog = new Map<string, SigInfo[]>();
const SIG_CAP = 150;

async function signaturesFor(address: Address, firstLimit: number) {
  const known = sigLog.get(address);
  const fresh = await rpc
    .getSignaturesForAddress(address, known?.length ? { until: known[0].signature, limit: 100, commitment: "confirmed" } : { limit: firstLimit, commitment: "confirmed" })
    .send();
  const merged = [...fresh, ...(known ?? [])].slice(0, SIG_CAP);
  sigLog.set(address, merged);
  return merged;
}

async function readState() {
  const { signers, mint } = await demoKeys();
  const addr = (p: Party) => signers[p].address;
  const [org] = await findOrgPda({ admin: addr("admin") });

  // The server clock stands in for the cluster clock: devnet block times track
  // wall time within seconds, and it saves two calls on every read.
  const now = Math.floor(Date.now() / 1000);

  const p = await latestProgram(org);
  const rolePdas = await Promise.all(STAFF.map(async (s) => (await findRolePda({ org, manager: addr(s) }))[0]));

  const base = {
    now,
    programId: PROGRAM_ID,
    mint,
    org,
    parties: Object.fromEntries(PARTIES.map((x) => [x, { address: addr(x), ...PARTY_INFO[x] }])) as unknown as Record<
      Party,
      { address: string; name: string; title: string }
    >,
  };

  // Every account we need comes from known seeds, so one getMultipleAccounts call
  // replaces program-wide scans. Public devnet rate-limits getProgramAccounts hard.
  const ataOf = async (owner: Address, m: Address) => (await findAssociatedTokenPda({ owner, mint: m, tokenProgram: TOKEN_PROGRAM_ADDRESS }))[0];
  const balanceParties = [...RECIPIENTS, ...VENDORS, "donor" as const];
  const programMint = p?.mint ?? (mint as Address);
  const vault = p ? await ataOf(p.address, programMint) : null;
  const cycleCount = p ? p.cycleCount : 0;
  const cyclePdas = p ? await Promise.all(Array.from({ length: cycleCount }, async (_, i) => (await findCyclePda({ aidProgram: p.address, index: i }))[0])) : [];
  const recPdas = p ? await Promise.all(RECIPIENTS.map(async (r) => (await findRecipientPda({ aidProgram: p.address, wallet: addr(r) }))[0])) : [];
  const venPdas = p ? await Promise.all(VENDORS.map(async (v) => (await findVendorPda({ aidProgram: p.address, wallet: addr(v) }))[0])) : [];
  const balAtas = await Promise.all(balanceParties.map((x) => ataOf(addr(x), programMint)));

  const groups = [rolePdas, cyclePdas, recPdas, venPdas, vault ? [vault] : [], balAtas];
  const keys = groups.flat();
  const [multi, progSigs, orgSigs] = await Promise.all([
    rpc.getMultipleAccounts(keys, { encoding: "base64", commitment: "confirmed" }).send(),
    p ? signaturesFor(p.address, 50) : Promise.resolve([] as SigInfo[]),
    signaturesFor(org, 30),
  ]);
  const accs = multi.value.map((a) => (a ? b64.encode(a.data[0]) : null));
  const take = (() => {
    let i = 0;
    return (n: number) => accs.slice(i, (i += n));
  })();
  const [roleAccs, cycleAccs, recAccs, venAccs, vaultAccs, balAccs] = groups.map((g) => take(g.length));
  const token = getTokenDecoder();

  const staff = STAFF.map((s, i) => {
    const data = roleAccs[i];
    const r = data ? getRoleDecoder().decode(data) : null;
    return {
      party: s,
      address: addr(s),
      role: r ? ROLE_NAME[r.kind] : null,
      active: r ? r.active : false,
      grantedTs: r ? Number(r.grantedTs) : null,
    };
  });

  // Rejected transactions that touched no program account (e.g. a key with no Role
  // PDA) still list the program, so program signatures cover them. Org signatures
  // add role grants and revocations.
  const seen = new Set<string>();
  const allSigs = [...progSigs, ...orgSigs]
    .filter((s) => (seen.has(s.signature) ? false : (seen.add(s.signature), true)))
    .sort((a, b) => Number((b.blockTime ?? 0n) - (a.blockTime ?? 0n)))
    .map((s) => s.signature);
  const ledger = await parseSignatures(allSigs);

  const balances = Object.fromEntries(
    balanceParties.map((x, i) => [x, balAccs[i] ? token.decode(balAccs[i]!).amount.toString() : "0"]),
  ) as Record<string, string>;

  if (!p || !vault) return { ...base, staff, program: null, cycles: [], recipients: [], vendors: [], ledger, balances };

  const cycles = cycleAccs.flatMap((data, i) => {
    if (!data) return [];
    const c = getCycleDecoder().decode(data);
    return [
      {
        index: c.index,
        address: cyclePdas[i],
        entitlement: c.entitlement.toString(),
        opensTs: Number(c.opensTs),
        closesTs: Number(c.closesTs),
        status: CYCLE_STATUS[c.status],
        plannedBy: c.plannedBy,
        approvedBy: c.status === CycleStatus.Planned ? null : c.approvedBy,
        totalIssued: c.totalIssued.toString(),
        totalRedeemed: c.totalRedeemed.toString(),
        released: c.released.toString(),
        claimCount: c.claimCount,
        redemptionCount: c.redemptionCount,
      },
    ];
  });

  const recipients = recAccs.flatMap((data, i) => {
    if (!data) return [];
    const r = getRecipientDecoder().decode(data);
    return [
      {
        party: RECIPIENTS[i],
        address: recPdas[i],
        wallet: r.wallet,
        active: r.active,
        enrolledBy: r.enrolledBy,
        lastClaimedCycle: Number(r.lastClaimedCycle),
        totalClaimed: r.totalClaimed.toString(),
        voucherBalance: r.voucherBalance.toString(),
        voucherCycle: Number(r.voucherCycle),
      },
    ];
  });

  const vendors = venAccs.flatMap((data, i) => {
    if (!data) return [];
    const v = getVendorDecoder().decode(data);
    return [
      {
        party: VENDORS[i],
        address: venPdas[i],
        wallet: v.wallet,
        status: VENDOR_STATUS[v.status],
        proposedBy: v.proposedBy,
        approvedBy: v.status === VendorStatus.Proposed ? null : v.approvedBy,
        totalRedeemed: v.totalRedeemed.toString(),
        redemptionCount: Number(v.redemptionCount),
      },
    ];
  });

  return {
    ...base,
    staff,
    program: {
      address: p.address,
      vault,
      vaultBalance: vaultAccs[0] ? token.decode(vaultAccs[0]).amount.toString() : "0",
      refundTo: p.refundTo,
      createdBy: p.createdBy,
      createdTs: Number(p.createdTs),
      endTs: Number(p.endTs),
      grace: Number(p.graceSecs),
      voucherMode: p.voucherMode,
      closed: p.closed,
      cycleCount: p.cycleCount,
      recipientCount: Number(p.recipientCount),
      activeRecipients: Number(p.activeRecipients),
      totals: {
        funded: p.totalFunded.toString(),
        claimed: p.totalClaimed.toString(),
        redeemed: p.totalRedeemed.toString(),
        refunded: p.totalRefunded.toString(),
        outstandingVouchers: p.outstandingVouchers.toString(),
      },
    },
    cycles,
    recipients,
    vendors,
    ledger,
    balances,
  };
}

type State = Awaited<ReturnType<typeof readState>>;

/*
 * Every open tab polls, so reads are shared and gated:
 * - within TTL_MS, every request reuses the last read with no RPC call;
 * - after that, one cheap call asks for the newest transaction that touched the
 *   program. Every ReliefVault transaction lists the program ID, rejections
 *   included, so if that signature hasn't changed, nothing on-chain has and the
 *   last read is reused;
 * - only a new signature, or an action (invalidateState), triggers a full read.
 * Concurrent requests share one check and one read.
 */
const TTL_MS = 10_000;
let cached: { at: number; top: string | null; value: Promise<State> } | null = null;
let checking: Promise<State> | null = null;

/** Time-based fields (cycle windows, expiry) are computed from now, so it's always current. */
const withNow = (s: State): State => ({ ...s, now: Math.floor(Date.now() / 1000) });

async function newestProgramSignature() {
  const [top] = await rpc.getSignaturesForAddress(PROGRAM_ID, { limit: 1, commitment: "confirmed" }).send();
  return top?.signature ?? null;
}

async function refresh(): Promise<State> {
  const top = await newestProgramSignature();
  if (cached && top !== null && top === cached.top) {
    cached.at = Date.now();
    return cached.value;
  }
  const value = readState();
  const entry = { at: Date.now(), top, value };
  cached = entry;
  value.catch(() => {
    if (cached === entry) cached = null;
  });
  return value;
}

export function getState(): Promise<State> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value.then(withNow);
  if (!checking) {
    const check: Promise<State> = refresh().finally(() => {
      if (checking === check) checking = null;
    });
    checking = check;
  }
  return checking.then(withNow);
}

export function invalidateState() {
  cached = null;
  checking = null; // a check started before the action could return pre-action state
}

export type AppState = State;
export type ProgramState = NonNullable<AppState["program"]>;
export type CycleState = AppState["cycles"][number];
export type RecipientState = AppState["recipients"][number];
export type VendorState = AppState["vendors"][number];
export type StaffState = AppState["staff"][number];
