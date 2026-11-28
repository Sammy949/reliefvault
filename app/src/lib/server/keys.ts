import "server-only";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { createKeyPairSignerFromBytes, type KeyPairSigner } from "@solana/kit";

/**
 * Devnet demo keys. Each role is a plain keypair held by this server so a
 * judge can drive every role from one screen. The sponsor is the NGO
 * authority and pays every fee and rent; recipients, vendors and the donor
 * hold no SOL. Not for real funds.
 *
 * Source: DEMO_KEYS env var (JSON), or ../keys/demo-keys.json in local dev.
 */
export const ROLES = ["sponsor", "donor", "amina", "joseph", "grace", "pharmacy", "cornershop"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  sponsor: "Relief NGO (sponsor)",
  donor: "Donor",
  amina: "Amina",
  joseph: "Joseph",
  grace: "Grace",
  pharmacy: "Pharmacy",
  cornershop: "Corner shop",
};

export const RECIPIENT_ROLES = ["amina", "joseph", "grace"] as const satisfies readonly Role[];
export const VENDOR_ROLES = ["pharmacy", "cornershop"] as const satisfies readonly Role[];

type KeyFile = { mint: string } & Record<Role, number[]>;

let cache: Promise<{ signers: Record<Role, KeyPairSigner>; mint: string }> | null = null;

function readKeyFile(): KeyFile {
  if (process.env.DEMO_KEYS) return JSON.parse(process.env.DEMO_KEYS);
  const file = path.join(process.cwd(), "..", "keys", "demo-keys.json");
  if (!existsSync(file)) {
    throw new Error("Demo keys missing. Run `bun run setup:devnet` or set DEMO_KEYS.");
  }
  return JSON.parse(readFileSync(file, "utf8"));
}

export function demoKeys() {
  if (!cache) {
    cache = (async () => {
      const file = readKeyFile();
      const entries = await Promise.all(
        ROLES.map(async (r) => [r, await createKeyPairSignerFromBytes(Uint8Array.from(file[r]))] as const),
      );
      return { signers: Object.fromEntries(entries) as Record<Role, KeyPairSigner>, mint: file.mint };
    })();
  }
  return cache;
}

export async function labelFor(address: string): Promise<string | null> {
  const { signers } = await demoKeys();
  for (const r of ROLES) if (signers[r].address === address) return ROLE_LABELS[r];
  return null;
}
