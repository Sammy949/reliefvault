import { NextResponse } from "next/server";
import { address, type Address, type Instruction, type KeyPairSigner } from "@solana/kit";
import { TOKEN_PROGRAM_ADDRESS, findAssociatedTokenPda } from "@solana-program/token";
import {
  RoleKind,
  fetchAidProgram,
  fetchMaybeRecipient,
  findAidProgramPda,
  findCyclePda,
  findOrgPda,
  findRecipientPda,
  findRolePda,
  findVendorPda,
  getApproveCycleInstructionAsync,
  getApproveVendorInstruction,
  getClaimInstructionAsync,
  getCloseCycleInstructionAsync,
  getCloseProgramInstruction,
  getCreateProgramInstructionAsync,
  getEnrolRecipientInstructionAsync,
  getFundInstructionAsync,
  getPlanCycleInstructionAsync,
  getProposeVendorInstructionAsync,
  getRedeemInstructionAsync,
  getRevokeRoleInstructionAsync,
  getRevokeVendorInstruction,
  getSetRecipientActiveInstruction,
  getSetRoleInstructionAsync,
  getWithdrawRemainingInstructionAsync,
} from "@/generated/reliefvault";
import { isRecipient, isStaff, isVendor, type Staff } from "@/lib/parties";
import { demoKeys } from "@/lib/server/keys";
import { rpc } from "@/lib/server/rpc";
import { send } from "@/lib/server/send";
import { getState, invalidateState } from "@/lib/server/state";
import { explorerTx, toRaw } from "@/lib/config";

/**
 * Every staff action names the acting key. The server does not check roles:
 * the program does, so a wrong-person attempt lands on-chain as a rejection.
 */
export type ActionBody =
  | { action: "create"; actor: Staff; days: number; graceMinutes: number; voucherMode: boolean; fund: number }
  | { action: "fund"; amount: number }
  | { action: "planCycle"; actor: Staff; entitlement: number; opensInMinutes: number; lengthMinutes: number }
  | { action: "approveCycle"; actor: Staff; index: number }
  | { action: "closeCycle"; index: number }
  | { action: "proposeVendor"; actor: Staff; vendor: string }
  | { action: "approveVendor"; actor: Staff; vendor: string }
  | { action: "revokeVendor"; actor: Staff; vendor: string }
  | { action: "enrol"; actor: Staff; recipient: string }
  | { action: "setActive"; actor: Staff; recipient: string; active: boolean }
  | { action: "claim"; recipient: string; cycle: number }
  | { action: "redeem"; recipient: string; vendor: string; amount: number }
  | { action: "closeProgram"; actor: Staff }
  | { action: "withdraw" }
  | { action: "setRole"; key: Staff; role: "manager" | "finance" | "officer" }
  | { action: "revokeRole"; key: Staff };

const ROLE_KIND = { manager: RoleKind.ProgrammeManager, finance: RoleKind.Finance, officer: RoleKind.FieldOfficer } as const;

class BadRequest extends Error {}

function int(v: unknown, min: number, max: number, what: string) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new BadRequest(`${what} must be between ${min} and ${max}.`);
  return Math.trunc(n);
}

function amount(v: unknown, what = "Amount") {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0 || n > 100_000) throw new BadRequest(`${what} must be more than 0 and at most 100,000.`);
  return toRaw(n);
}

async function ata(owner: Address, mint: Address) {
  return (await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS }))[0];
}

/** The newest programme for the demo org, as the state reader sees it. */
async function currentProgram() {
  const s = await getState();
  if (!s.program) throw new BadRequest("No programme yet. Create one first.");
  return address(s.program.address);
}

async function build(body: ActionBody) {
  const { signers, mint: mintStr } = await demoKeys();
  const sponsor = signers.sponsor;
  const mint = address(mintStr);
  const tokenProgram = TOKEN_PROGRAM_ADDRESS;
  const [org] = await findOrgPda({ admin: signers.admin.address });

  const staff = (a: unknown): KeyPairSigner => {
    if (typeof a !== "string" || !isStaff(a)) throw new BadRequest("Unknown staff member.");
    return signers[a];
  };
  const roleOf = async (who: KeyPairSigner) => (await findRolePda({ org, manager: who.address }))[0];
  const recipient = (r: unknown) => {
    if (typeof r !== "string" || !isRecipient(r)) throw new BadRequest("Unknown recipient.");
    return signers[r];
  };
  const vendorKey = (v: unknown) => {
    if (typeof v !== "string" || !isVendor(v)) throw new BadRequest("Unknown vendor.");
    return signers[v];
  };

  switch (body.action) {
    case "create": {
      const manager = staff(body.actor);
      const days = int(body.days, 1, 365, "Programme length (days)");
      const grace = int(body.graceMinutes, 0, 60 * 24 * 14, "Grace (minutes)");
      const seed = BigInt(Date.now());
      const [aidProgram] = await findAidProgramPda({ org, programSeed: seed });
      const ixs: Instruction[] = [
        await getCreateProgramInstructionAsync({
          payer: sponsor,
          manager,
          org,
          role: await roleOf(manager),
          mint,
          tokenProgram,
          programSeed: seed,
          endTs: BigInt(Math.floor(Date.now() / 1000) + days * 86_400),
          graceSecs: BigInt(grace * 60),
          voucherMode: Boolean(body.voucherMode),
          refundTo: signers.donor.address,
        }),
      ];
      if (Number(body.fund) > 0) {
        ixs.push(
          await getFundInstructionAsync({
            funder: signers.donor,
            aidProgram,
            mint,
            funderToken: await ata(signers.donor.address, mint),
            tokenProgram,
            amount: amount(body.fund, "Opening deposit"),
          }),
        );
      }
      return ixs;
    }
    case "fund": {
      const aidProgram = await currentProgram();
      return [
        await getFundInstructionAsync({
          funder: signers.donor,
          aidProgram,
          mint,
          funderToken: await ata(signers.donor.address, mint),
          tokenProgram,
          amount: amount(body.amount),
        }),
      ];
    }
    case "planCycle": {
      const manager = staff(body.actor);
      const aidProgram = await currentProgram();
      const p = await fetchAidProgram(rpc, aidProgram);
      const opensIn = int(body.opensInMinutes, 0, 60 * 24 * 30, "Opens in (minutes)");
      const length = int(body.lengthMinutes, 1, 60 * 24 * 60, "Cycle length (minutes)");
      const now = Math.floor(Date.now() / 1000);
      const opens = now + opensIn * 60;
      return [
        await getPlanCycleInstructionAsync({
          payer: sponsor,
          manager,
          role: await roleOf(manager),
          aidProgram,
          mint,
          tokenProgram,
          index: p.data.cycleCount,
          entitlement: amount(body.entitlement, "Entitlement"),
          opensTs: BigInt(opens),
          closesTs: BigInt(Math.min(opens + length * 60, Number(p.data.endTs))),
        }),
      ];
    }
    case "approveCycle": {
      const approver = staff(body.actor);
      const aidProgram = await currentProgram();
      return [
        await getApproveCycleInstructionAsync({ approver, role: await roleOf(approver), aidProgram, index: int(body.index, 0, 10_000, "Cycle") }),
      ];
    }
    case "closeCycle": {
      const aidProgram = await currentProgram();
      return [await getCloseCycleInstructionAsync({ aidProgram, index: int(body.index, 0, 10_000, "Cycle") })];
    }
    case "proposeVendor": {
      const manager = staff(body.actor);
      const aidProgram = await currentProgram();
      return [
        await getProposeVendorInstructionAsync({ payer: sponsor, manager, role: await roleOf(manager), aidProgram, wallet: vendorKey(body.vendor).address }),
      ];
    }
    case "approveVendor":
    case "revokeVendor": {
      const who = staff(body.actor);
      const aidProgram = await currentProgram();
      const [vendor] = await findVendorPda({ aidProgram, wallet: vendorKey(body.vendor).address });
      const role = await roleOf(who);
      return [
        body.action === "approveVendor"
          ? getApproveVendorInstruction({ approver: who, role, aidProgram, vendor })
          : getRevokeVendorInstruction({ signer: who, role, aidProgram, vendor }),
      ];
    }
    case "enrol": {
      const officer = staff(body.actor);
      const aidProgram = await currentProgram();
      return [
        await getEnrolRecipientInstructionAsync({ payer: sponsor, officer, role: await roleOf(officer), aidProgram, wallet: recipient(body.recipient).address }),
      ];
    }
    case "setActive": {
      const officer = staff(body.actor);
      const aidProgram = await currentProgram();
      const [rec] = await findRecipientPda({ aidProgram, wallet: recipient(body.recipient).address });
      const r = await fetchMaybeRecipient(rpc, rec);
      const voucherCycle =
        r.exists && r.data.voucherBalance > 0n ? (await findCyclePda({ aidProgram, index: Number(r.data.voucherCycle) }))[0] : undefined;
      return [
        getSetRecipientActiveInstruction({ officer, role: await roleOf(officer), aidProgram, recipient: rec, voucherCycle, active: Boolean(body.active) }),
      ];
    }
    case "claim": {
      const wallet = recipient(body.recipient);
      const aidProgram = await currentProgram();
      const p = await fetchAidProgram(rpc, aidProgram);
      const [rec] = await findRecipientPda({ aidProgram, wallet: wallet.address });
      const r = await fetchMaybeRecipient(rpc, rec);
      const index = int(body.cycle, 0, 10_000, "Cycle");
      // The previous voucher's cycle, only when it is a different cycle: passing the
      // same account twice would hide the real reason (already claimed) behind a
      // duplicate-account error.
      const prev = r.exists ? Number(r.data.voucherCycle) : -1;
      const voucherCycle =
        r.exists && r.data.voucherBalance > 0n && prev !== index ? (await findCyclePda({ aidProgram, index: prev }))[0] : undefined;
      return [
        await getClaimInstructionAsync({
          wallet,
          aidProgram,
          cycle: (await findCyclePda({ aidProgram, index }))[0],
          voucherCycle,
          mint,
          tokenProgram,
          recipientToken: p.data.voucherMode ? undefined : await ata(wallet.address, mint),
          cycleIndex: index,
        }),
      ];
    }
    case "redeem": {
      const wallet = recipient(body.recipient);
      const vendorWallet = vendorKey(body.vendor).address;
      const aidProgram = await currentProgram();
      const [rec] = await findRecipientPda({ aidProgram, wallet: wallet.address });
      const r = await fetchMaybeRecipient(rpc, rec);
      // Redeem against the recipient's current voucher; with none, cycle 0 lets the
      // program say why (not enrolled, nothing claimed).
      const index = r.exists && r.data.voucherCycle >= 0n ? Number(r.data.voucherCycle) : 0;
      const [vendor] = await findVendorPda({ aidProgram, wallet: vendorWallet });
      return [
        await getRedeemInstructionAsync({
          wallet,
          aidProgram,
          cycle: (await findCyclePda({ aidProgram, index }))[0],
          vendor,
          mint,
          vendorToken: await ata(vendorWallet, mint),
          tokenProgram,
          cycleIndex: index,
          amount: amount(body.amount),
        }),
      ];
    }
    case "closeProgram": {
      const who = staff(body.actor);
      const aidProgram = await currentProgram();
      return [getCloseProgramInstruction({ approver: who, role: await roleOf(who), aidProgram })];
    }
    case "withdraw": {
      const aidProgram = await currentProgram();
      return [
        await getWithdrawRemainingInstructionAsync({ aidProgram, mint, refundToken: await ata(signers.donor.address, mint), tokenProgram }),
      ];
    }
    case "setRole": {
      const key = staff(body.key);
      const kind = ROLE_KIND[body.role];
      if (kind === undefined) throw new BadRequest("Unknown role.");
      return [await getSetRoleInstructionAsync({ payer: sponsor, admin: signers.admin, org, key: key.address, kind })];
    }
    case "revokeRole": {
      const key = staff(body.key);
      return [await getRevokeRoleInstructionAsync({ admin: signers.admin, org, key: key.address })];
    }
    default:
      throw new BadRequest("Unknown action.");
  }
}

export async function POST(req: Request) {
  let body: ActionBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  let ixs: Instruction[];
  try {
    ixs = await build(body);
  } catch (e) {
    const status = e instanceof BadRequest ? 400 : 502;
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status });
  }

  try {
    const { signers } = await demoKeys();
    const r = await send(signers.sponsor, ixs);
    invalidateState();
    if (r.ok) return NextResponse.json({ ok: true, signature: r.signature, explorer: explorerTx(r.signature) });
    return NextResponse.json({
      ok: false,
      rejected: r.signature !== null,
      signature: r.signature,
      explorer: r.signature ? explorerTx(r.signature) : null,
      error: r.error,
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 502 });
  }
}
