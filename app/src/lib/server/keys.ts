import "server-only";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { createKeyPairSignerFromBytes, type KeyPairSigner } from "@solana/kit";
import { PARTIES, PARTY_INFO, type Party } from "@/lib/parties";

/**
 * Devnet demo keys. Every party is a plain keypair held by this server so a
 * judge can drive every role from one screen. The sponsor pays every fee and
 * rent; staff, recipients, vendors and the donor hold no SOL. Not for real funds.
 *
 * Source: DEMO_KEYS env var (JSON), or ../keys/demo-keys.json in local dev.
 */
type KeyFile = { mint: string } & Record<Party, number[]>;

let cache: Promise<{ signers: Record<Party, KeyPairSigner>; mint: string }> | null = null;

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
      const missing = PARTIES.filter((p) => !Array.isArray(file[p]));
      if (missing.length) throw new Error(`Demo keys missing for: ${missing.join(", ")}. Re-run \`bun run setup:devnet\`.`);
      const entries = await Promise.all(
        PARTIES.map(async (p) => [p, await createKeyPairSignerFromBytes(Uint8Array.from(file[p]))] as const),
      );
      return { signers: Object.fromEntries(entries) as Record<Party, KeyPairSigner>, mint: file.mint };
    })();
  }
  return cache;
}

export async function labelFor(address: string): Promise<string | null> {
  const { signers } = await demoKeys();
  for (const p of PARTIES) if (signers[p].address === address) return PARTY_INFO[p].name;
  return null;
}
