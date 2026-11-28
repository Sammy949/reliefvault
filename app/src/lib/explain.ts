import type { ActionBody } from "@/app/api/action/route";
import type { AppState } from "@/lib/server/state";
import { PARTY_INFO, type Party, type Staff } from "@/lib/parties";

/** Program error names, in the words a programme officer would use. */
const ERRORS: Record<string, string> = {
  AlreadyClaimedThisCycle: "Already claimed for this cycle. One claim per person per cycle.",
  CycleNotClaimable: "This cycle isn't open: it hasn't started, or its window and grace have ended.",
  CycleNotApproved: "This cycle hasn't been approved by Finance yet, so nothing can be claimed against it.",
  CycleNotPlanned: "This cycle isn't waiting for approval.",
  CycleClosed: "This cycle is already closed.",
  CycleStillOpen: "A cycle can only be closed after its window and grace period end.",
  VendorNotApproved: "This vendor isn't approved for the programme (proposed but not approved, or revoked).",
  VendorNotProposed: "This vendor isn't waiting for approval.",
  InsufficientVoucher: "The amount is more than the voucher has left.",
  VoucherExpired: "The voucher lapsed when its cycle and grace window ended. The money stays in the vault.",
  ProgramClosed: "The programme is closed.",
  ProgramStillActive: "Leftover funds can only be returned after the programme ends (end date plus grace) or is closed.",
  VaultInsufficient: "The vault doesn't hold enough free funds. Every issued voucher is reserved in full.",
  NotEnrolled: "This person isn't enrolled, or was deactivated.",
  Unauthorized: "Only the org admin can assign roles.",
  NotVoucherMode: "This programme pays cash, not vouchers.",
  AdminCannotHoldRole: "The org admin can't hold an operational role. Admin assigns roles and nothing else.",
  RoleRevoked: "This key's role was revoked. It can no longer act.",
  WrongRole: "This key doesn't hold the role this action needs.",
  PlannerCannotApprove: "The person who planned a cycle can't approve it. A second finance key must.",
  ProposerCannotApprove: "The person who proposed a vendor can't approve it. A second finance key must.",
  MissingVoucherCycle: "The cycle of the unspent voucher must be included.",
  InvalidParams: "Those settings aren't valid.",
};

export function explain(error: string, action?: string) {
  if (error === "AccountNotInitialized") {
    if (action === "redeem") return "This shop isn't a vendor on this programme. It has no vendor record to pay.";
    if (action === "claim") return "This person isn't enrolled in the programme, or that cycle doesn't exist.";
    return "This key holds no role in the org, so the program has nothing to authorise it with.";
  }
  if (error === "ConstraintSeeds") return "This key holds no role in the org.";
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
    if (!role) return `${name} holds no role in the org, so the program will reject this.`;
    if (!active) return `${name}'s role was revoked, so the program will reject this.`;
    if (role !== r) return `${name} is ${role === "Finance" ? "in Finance" : `a ${role.toLowerCase()}`}, not ${r === "Finance" ? "Finance" : `a ${r.toLowerCase()}`}. The program will reject this.`;
    return null;
  };
  const me = state.parties[actor].address;
  switch (body.action) {
    case "approveCycle": {
      const c = state.cycles.find((x) => x.index === body.index);
      if (c && c.plannedBy === me) return `${name} planned this cycle. The program will reject approval by the same key.`;
      return need("Finance");
    }
    case "approveVendor": {
      const v = state.vendors.find((x) => x.party === body.vendor);
      if (v && v.proposedBy === me) return `${name} proposed this vendor. The program will reject approval by the same key.`;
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
