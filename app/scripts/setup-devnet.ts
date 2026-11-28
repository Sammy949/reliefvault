// One-time devnet setup for the demo: generates demo role keys, funds the
// sponsor from the deployer, creates the dUSDC test mint and gives the donor
// test tokens. Safe to re-run. Run from app/: bun run setup:devnet
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  address,
  createKeyPairSignerFromBytes,
  generateKeyPairSigner,
  lamports,
  type KeyPairSigner,
} from "@solana/kit";
import { getCreateAccountInstruction, getTransferSolInstruction } from "@solana-program/system";
import {
  TOKEN_PROGRAM_ADDRESS,
  fetchMaybeToken,
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  getInitializeMint2Instruction,
  getMintSize,
  getMintToInstruction,
} from "@solana-program/token";
import { rpc } from "../src/lib/server/rpc";
import { send } from "../src/lib/server/send";

const ROLES = ["sponsor", "donor", "amina", "joseph", "grace", "pharmacy", "cornershop"] as const;
const keysDir = path.join(process.cwd(), "..", "keys");
const keyFile = path.join(keysDir, "demo-keys.json");
const DECIMALS = 6;
const DONOR_TOKENS = 10_000n * 10n ** 6n;
const SPONSOR_MIN = 1_000_000_000n; // 1 SOL

async function exportBytes(s: KeyPairSigner): Promise<number[]> {
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", s.keyPair.privateKey));
  const secret = pkcs8.slice(-32);
  const { getAddressEncoder } = await import("@solana/kit");
  const pub = new Uint8Array(getAddressEncoder().encode(s.address));
  return [...secret, ...pub];
}

async function loadOrCreateKeys() {
  mkdirSync(keysDir, { recursive: true, mode: 0o700 });
  if (existsSync(keyFile)) return JSON.parse(readFileSync(keyFile, "utf8"));
  const file: Record<string, unknown> = {};
  for (const r of ROLES) {
    const s = await generateKeyPairSigner(true);
    file[r] = await exportBytes(s);
  }
  const mint = await generateKeyPairSigner(true);
  file.mintKeypair = await exportBytes(mint);
  file.mint = mint.address;
  writeFileSync(keyFile, JSON.stringify(file), { mode: 0o600 });
  console.log("Wrote", keyFile);
  return file;
}

async function main() {
  const file = await loadOrCreateKeys();
  const s = Object.fromEntries(
    await Promise.all(ROLES.map(async (r) => [r, await createKeyPairSignerFromBytes(Uint8Array.from(file[r]))])),
  ) as Record<(typeof ROLES)[number], KeyPairSigner>;
  const mintSigner = await createKeyPairSignerFromBytes(Uint8Array.from(file.mintKeypair));
  const sponsor = s.sponsor;
  console.log("sponsor", sponsor.address);

  // 1. Fund the sponsor from the deployer.
  const { value: bal } = await rpc.getBalance(sponsor.address).send();
  if (bal < SPONSOR_MIN) {
    const deployer = await createKeyPairSignerFromBytes(
      Uint8Array.from(JSON.parse(readFileSync(path.join(keysDir, "deployer.json"), "utf8"))),
    );
    const amount = 2n * SPONSOR_MIN - bal;
    const r = await send(deployer, [
      getTransferSolInstruction({ source: deployer, destination: sponsor.address, amount: lamports(amount) }),
    ]);
    if (!r.ok) throw new Error(`Funding sponsor failed: ${r.error}`);
    console.log("Funded sponsor:", r.signature);
  }

  // 2. Create the test mint.
  const mintInfo = await rpc.getAccountInfo(mintSigner.address, { encoding: "base64" }).send();
  if (!mintInfo.value) {
    const space = BigInt(getMintSize());
    const rent = await rpc.getMinimumBalanceForRentExemption(space).send();
    const r = await send(sponsor, [
      getCreateAccountInstruction({
        payer: sponsor,
        newAccount: mintSigner,
        lamports: rent,
        space,
        programAddress: TOKEN_PROGRAM_ADDRESS,
      }),
      getInitializeMint2Instruction({ mint: mintSigner.address, decimals: DECIMALS, mintAuthority: sponsor.address }),
    ]);
    if (!r.ok) throw new Error(`Mint creation failed: ${r.error}`);
    console.log("Created mint", mintSigner.address, r.signature);
  }
  const mint = address(file.mint);

  // 3. Token accounts for everyone (sponsor pays rent), and donor tokens.
  const owners = ROLES.map((r) => s[r]);
  const resolved = await Promise.all(
    owners.map(async (o) => (await findAssociatedTokenPda({ owner: o.address, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS }))[0]),
  );
  const ataIxs = owners.map((o, i) =>
    getCreateAssociatedTokenIdempotentInstruction({ payer: sponsor, owner: o.address, mint, ata: resolved[i] }),
  );
  const r = await send(sponsor, ataIxs);
  if (!r.ok) throw new Error(`ATA creation failed: ${r.error}`);
  console.log("Token accounts ready", r.signature);

  const donorAta = resolved[ROLES.indexOf("donor")];
  const donorToken = await fetchMaybeToken(rpc, donorAta);
  const have = donorToken.exists ? donorToken.data.amount : 0n;
  if (have < DONOR_TOKENS / 2n) {
    const m = await send(sponsor, [
      getMintToInstruction({ mint, token: donorAta, mintAuthority: sponsor, amount: DONOR_TOKENS }),
    ]);
    if (!m.ok) throw new Error(`Mint to donor failed: ${m.error}`);
    console.log("Minted 10,000 dUSDC to donor", m.signature);
  }
  console.log("Setup complete. Mint:", file.mint);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
