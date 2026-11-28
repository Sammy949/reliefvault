/**
 * The demo cast. Shared by server and client. Names are fictional.
 * Staff hold distinct keys per role; the program enforces distinct keys,
 * not distinct humans.
 */
export const STAFF = ["admin", "manager", "finance", "officer"] as const;
export const RECIPIENTS = ["amina", "joseph", "grace"] as const;
export const VENDORS = ["pharmacy", "grocer", "cornershop"] as const;
export const PARTIES = ["sponsor", "donor", ...STAFF, ...RECIPIENTS, ...VENDORS] as const;

export type Staff = (typeof STAFF)[number];
export type RecipientParty = (typeof RECIPIENTS)[number];
export type VendorParty = (typeof VENDORS)[number];
export type Party = (typeof PARTIES)[number];

/** On-chain role enum order: ProgrammeManager = 0, Finance = 1, FieldOfficer = 2. */
export type RoleName = "Programme manager" | "Finance" | "Field officer";

export const PARTY_INFO: Record<Party, { name: string; title: string }> = {
  sponsor: { name: "Fee sponsor", title: "Pays network fees and rent" },
  donor: { name: "Donor", title: "Funds the vault; refunds return here" },
  admin: { name: "Ruth Achieng", title: "Org admin" },
  manager: { name: "Kemi Balogun", title: "Programme manager" },
  finance: { name: "Daniel Mensah", title: "Finance approver" },
  officer: { name: "Musa Ibrahim", title: "Field officer" },
  amina: { name: "Amina", title: "Recipient" },
  joseph: { name: "Joseph", title: "Recipient" },
  grace: { name: "Grace", title: "Recipient" },
  pharmacy: { name: "Lifeline Pharmacy", title: "Vendor" },
  grocer: { name: "Market Grocer", title: "Vendor" },
  cornershop: { name: "Corner Shop", title: "Not an approved vendor" },
};

export const STAFF_ROLE: Record<Exclude<Staff, "admin">, RoleName> = {
  manager: "Programme manager",
  finance: "Finance",
  officer: "Field officer",
};

export const isStaff = (p: string): p is Staff => (STAFF as readonly string[]).includes(p);
export const isRecipient = (p: string): p is RecipientParty => (RECIPIENTS as readonly string[]).includes(p);
export const isVendor = (p: string): p is VendorParty => (VENDORS as readonly string[]).includes(p);
