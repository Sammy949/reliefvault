import { NextResponse } from "next/server";
import { address, type Address, type Instruction } from "@solana/kit";
import { TOKEN_PROGRAM_ADDRESS, findAssociatedTokenPda } from "@solana-program/token";
import {
  fetchAidProgram,
  findAidProgramPda,
  findVendorPda,
  getApproveVendorInstructionAsync,
  getClaimInstructionAsync,
  getCloseProgramInstruction,
  getCreateProgramInstructionAsync,
  getEnrolRecipientInstructionAsync,
  getFundInstructionAsync,
  getRedeemInstructionAsync,
  getSetVendorApprovedInstruction,
  getWithdrawRemainingInstructionAsync,
} from "@/generated/reliefvault";
import { demoKeys, RECIPIENT_ROLES, VENDOR_ROLES, type Role } from "@/lib/server/keys";
import { rpc } from "@/lib/server/rpc";
import { send } from "@/lib/server/send";
import { invalidateState } from "@/lib/server/state";
import { explorerTx, toRaw } from "@/lib/config";

type Body =
  | { action: "create"; entitlement: number; cycleMinutes: number; graceMinutes: number; cycles: number; voucherMode: boolean; fund: number }
  | { action: "fund"; program: string; amount: number }
  | { action: "enrol"; program: string; role: Role }
  | { action: "approve"; program: string; role: Role }
  | { action: "setVendor"; program: string; role: Role; approved: boolean }
  | { action: "claim"; program: string; role: Role; cycle: number }
  | { action: "redeem"; program: string; role: Role; vendor: Role; amount: number }
  | { action: "close"; program: string }
  | { action: "withdraw"; program: string };

const isRecipient = (r: string): r is (typeof RECIPIENT_ROLES)[number] => (RECIPIENT_ROLES as readonly string[]).includes(r);
const isVendor = (r: string): r is (typeof VENDOR_ROLES)[number] => (VENDOR_ROLES as readonly string[]).includes(r);

async function ata(owner: Address, mint: Address) {
  return (await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS }))[0];
}

export async function POST(req: Request) {
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
  const { signers, mint: mintStr } = await demoKeys();
  const sponsor = signers.sponsor;
  const donor = signers.donor;
  const mint = address(mintStr);
  const tokenProgram = TOKEN_PROGRAM_ADDRESS;
  const ixs: Instruction[] = [];

  try {
    switch (body.action) {
      case "create": {
        const e = Number(body.entitlement), c = Number(body.cycleMinutes), g = Number(body.graceMinutes), n = Number(body.cycles), f = Number(body.fund);
        if (!(e > 0 && e <= 10_000 && c >= 1 && c <= 60 * 24 * 7 && g >= 0 && g < c && n >= 1 && n <= 52 && f >= 0 && f <= 10_000)) {
          return NextResponse.json({ ok: false, error: "Check the programme settings: grace must be shorter than a cycle." }, { status: 400 });
        }
        const seed = BigInt(Date.now());
        const now = Math.floor(Date.now() / 1000);
        const [aidProgram] = await findAidProgramPda({ authority: sponsor.address, programSeed: seed });
        ixs.push(
          await getCreateProgramInstructionAsync({
            authority: sponsor,
            mint,
            tokenProgram,
            programSeed: seed,
            entitlementPerCycle: toRaw(e),
            cycleLengthSecs: BigInt(c * 60),
            endTs: BigInt(now + n * c * 60),
            graceSecs: BigInt(g * 60),
            voucherMode: Boolean(body.voucherMode),
            refundTo: donor.address,
          }),
        );
        if (f > 0) {
          ixs.push(
            await getFundInstructionAsync({ funder: donor, aidProgram, mint, funderToken: await ata(donor.address, mint), tokenProgram, amount: toRaw(f) }),
          );
        }
        break;
      }
      case "fund": {
        const aidProgram = address(body.program);
        ixs.push(await getFundInstructionAsync({ funder: donor, aidProgram, mint, funderToken: await ata(donor.address, mint), tokenProgram, amount: toRaw(Number(body.amount)) }));
        break;
      }
      case "enrol": {
        if (!isRecipient(body.role)) throw new Error("Unknown recipient");
        ixs.push(await getEnrolRecipientInstructionAsync({ authority: sponsor, aidProgram: address(body.program), wallet: signers[body.role].address }));
        break;
      }
      case "approve": {
        if (!isVendor(body.role)) throw new Error("Unknown vendor");
        ixs.push(await getApproveVendorInstructionAsync({ authority: sponsor, aidProgram: address(body.program), wallet: signers[body.role].address }));
        break;
      }
      case "setVendor": {
        if (!isVendor(body.role)) throw new Error("Unknown vendor");
        const aidProgram = address(body.program);
        const [vendor] = await findVendorPda({ aidProgram, wallet: signers[body.role].address });
        ixs.push(getSetVendorApprovedInstruction({ authority: sponsor, aidProgram, vendor, approved: Boolean(body.approved) }));
        break;
      }
      case "claim": {
        if (!isRecipient(body.role)) throw new Error("Unknown recipient");
        const aidProgram = address(body.program);
        const p = await fetchAidProgram(rpc, aidProgram);
        const wallet = signers[body.role];
        ixs.push(
          await getClaimInstructionAsync({
            wallet,
            aidProgram,
            mint,
            tokenProgram,
            recipientToken: p.data.voucherMode ? undefined : await ata(wallet.address, mint),
            cycle: BigInt(Math.trunc(Number(body.cycle))),
          }),
        );
        break;
      }
      case "redeem": {
        if (!isRecipient(body.role) || !isVendor(body.vendor)) throw new Error("Unknown party");
        const aidProgram = address(body.program);
        const vendorWallet = signers[body.vendor].address;
        const [vendor] = await findVendorPda({ aidProgram, wallet: vendorWallet });
        ixs.push(
          await getRedeemInstructionAsync({
            wallet: signers[body.role],
            aidProgram,
            vendor,
            mint,
            vendorToken: await ata(vendorWallet, mint),
            tokenProgram,
            amount: toRaw(Number(body.amount)),
          }),
        );
        break;
      }
      case "close":
        ixs.push(getCloseProgramInstruction({ authority: sponsor, aidProgram: address(body.program) }));
        break;
      case "withdraw":
        ixs.push(
          await getWithdrawRemainingInstructionAsync({ aidProgram: address(body.program), mint, refundToken: await ata(donor.address, mint), tokenProgram }),
        );
        break;
      default:
        return NextResponse.json({ ok: false, error: "Unknown action" }, { status: 400 });
    }
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 400 });
  }

  try {
    const r = await send(sponsor, ixs);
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
