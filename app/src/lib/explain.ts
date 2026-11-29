import type { ActionBody } from "@/app/api/action/route";
import type { AppState } from "@/lib/server/state";
import { PARTY_INFO, type Party, type Staff } from "@/lib/parties";

/** Program error names, in the words a programme officer would use. */
const ERRORS: Record<string, string> = {
  AlreadyClaimedThisCycle: "Already claimed this cycle.",
  CycleNotClaimable: "This cycle isn't open.",
  CycleNotApproved: "Finance hasn't approved this cycle yet.",
  CycleNotPlanned: "This cycle isn't waiting for approval.",
  CycleClosed: "This cycle is already closed.",
  CycleStillOpen: "The cycle can close after its grace period.",
  VendorNotApproved: "This vendor isn't approved.",
  VendorNotProposed: "This vendor isn't waiting for approval.",
  InsufficientVoucher: "More than the voucher has left.",
  VoucherExpired: "The voucher expired. The money stays in the vault.",
  ProgramClosed: "The programme is closed.",
  ProgramStillActive: "Refunds open once the programme ends.",
  VaultInsufficient: "Not enough free money in the vault.",
  NotEnrolled: "Not enrolled, or deactivated.",
  Unauthorized: "Only the org admin can assign roles.",
  NotVoucherMode: "This programme pays cash, not vouchers.",
  AdminCannotHoldRole: "The admin can't hold an operational role.",
  RoleRevoked: "This key's role was revoked.",
  WrongRole: "This key doesn't have the role for this.",
  PlannerCannotApprove: "The planner can't approve their own cycle.",
  ProposerCannotApprove: "The proposer can't approve their own vendor.",
  MissingVoucherCycle: "The unspent voucher's cycle must be included.",
  InvalidParams: "Those settings aren't valid.",
};

export function explain(error: string, action?: string) {
  if (error === "AccountNotInitialized") {
    if (action === "redeem") return "This shop isn't a vendor on this programme.";
    if (action === "claim") return "Not enrolled in this programme.";
    return "This key has no role in the org.";
  }
  if (error === "ConstraintSeeds") return "This key has no role in the org.";
  return ERRORS[error] ?? error;
}

export const ACTION_TITLE: Record<ActionBody["action"], string> = {
  create: "Programme created",
  fund: "Vault funded",
  planCycle: "Cycle planned",
  approveCycle: "Cycle approved",
  closeCycle: "Cycle closed",
  proposeVendor: "Vendor proposed",
  approveVendor: "Vendor approved",
  revokeVendor: "Vendor revoked",
  enrol: "Recipient enrolled",
  setActive: "Recipient updated",
  claim: "Voucher claimed",
  redeem: "Vendor paid",
  closeProgram: "Programme closed",
  withdraw: "Remainder refunded",
  setRole: "Role granted",
  revokeRole: "Role revoked",
};

export const INSTRUCTION_LABEL: Record<string, string> = {
  InitOrg: "Create org",
  SetRole: "Grant role",
  RevokeRole: "Revoke role",
  CreateProgram: "Create programme",
  Fund: "Fund vault",
  PlanCycle: "Plan cycle",
  ApproveCycle: "Approve cycle",
  CloseCycle: "Close cycle",
  ProposeVendor: "Propose vendor",
  ApproveVendor: "Approve vendor",
  RevokeVendor: "Revoke vendor",
  EnrolRecipient: "Enrol recipient",
  SetRecipientActive: "Change recipient status",
  Claim: "Claim",
  Redeem: "Redeem",
  CloseProgram: "Close programme",
  WithdrawRemaining: "Refund remainder",
};

type Role = AppState["staff"][number]["role"];

function roleOf(state: AppState, who: Staff): { role: Role; active: boolean } {
  const s = state.staff.find((x) => x.party === who);
  return { role: s?.role ?? null, active: s?.active ?? false };
}

/**
 * What the program will say before you send. Mirrors the on-chain checks for
 * the two-person and role rules only; the chain remains the authority.
 */
export function predict(state: AppState, actor: Staff, body: ActionBody): string | null {
  const name = PARTY_INFO[actor].name.split(" ")[0];
  const { role, active } = roleOf(state, actor);
  const need = (r: NonNullable<Role>) => {
    if (!role) return `${name} has no role. The program will reject this.`;
    if (!active) return `${name}'s role is revoked. The program will reject this.`;
    if (role !== r) return `Needs ${r === "Finance" ? "Finance" : `a ${r.toLowerCase()}`}. The program will reject this.`;
    return null;
  };
  const me = state.parties[actor].address;
  switch (body.action) {
    case "approveCycle": {
      const c = state.cycles.find((x) => x.index === body.index);
      if (c && c.plannedBy === me) return `${name} planned this. The program will reject it.`;
      return need("Finance");
    }
    case "approveVendor": {
      const v = state.vendors.find((x) => x.party === body.vendor);
      if (v && v.proposedBy === me) return `${name} proposed this. The program will reject it.`;
      return need("Finance");
    }
    case "planCycle":
    case "proposeVendor":
    case "create":
      return need("Programme manager");
    case "enrol":
    case "setActive":
      return need("Field officer");
    case "closeProgram":
      return need("Finance");
    case "revokeVendor":
      if (role === "Programme manager" || role === "Finance") return active ? null : need("Finance");
      return need("Programme manager");
    default:
      return null;
  }
}

export function partyName(state: AppState, address: string | null | undefined): string {
  if (!address) return "Unknown";
  for (const [k, v] of Object.entries(state.parties)) if (v.address === address) return PARTY_INFO[k as Party].name;
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

export function partyKey(state: AppState, address: string | null | undefined): Party | null {
  if (!address) return null;
  for (const [k, v] of Object.entries(state.parties)) if (v.address === address) return k as Party;
  return null;
}
