// One-time devnet setup for the demo: generates demo keys (adding any that are
// missing), funds the sponsor from the deployer, creates the dUSDC test mint,
// gives the donor test tokens, creates the org and grants each staff key its
// role. Safe to re-run. Run from app/: bun run setup:devnet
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
import { findOrgPda, findRolePda, fetchMaybeRole, getInitOrgInstructionAsync, getSetRoleInstructionAsync, RoleKind } from "../src/generated/reliefvault";
import { PARTIES } from "../src/lib/parties";
import { rpc } from "../src/lib/server/rpc";
import { send } from "../src/lib/server/send";

const ROLES = PARTIES;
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
  // Keep existing keys (and the mint) so balances and history survive; add new parties.
  const file: Record<string, unknown> = existsSync(keyFile) ? JSON.parse(readFileSync(keyFile, "utf8")) : {};
  let changed = false;
  for (const r of ROLES) {
    if (Array.isArray(file[r])) continue;
    file[r] = await exportBytes(await generateKeyPairSigner(true));
    changed = true;
  }
  if (!file.mint) {
    const mint = await generateKeyPairSigner(true);
    file.mintKeypair = await exportBytes(mint);
    file.mint = mint.address;
    changed = true;
  }
  if (changed) {
    writeFileSync(keyFile, JSON.stringify(file), { mode: 0o600 });
    console.log("Wrote", keyFile);
  }
  return file as Record<string, number[]> & { mint: string; mintKeypair: number[] };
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
  // 4. Org, owned by the admin key, and one role per staff key.
  const [org] = await findOrgPda({ admin: s.admin.address });
  const orgInfo = await rpc.getAccountInfo(org, { encoding: "base64" }).send();
  if (!orgInfo.value) {
    const nameHash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("ReliefVault demo NGO")));
    const o = await send(sponsor, [await getInitOrgInstructionAsync({ payer: sponsor, admin: s.admin, nameHash })]);
    if (!o.ok) throw new Error(`Org creation failed: ${o.error}`);
    console.log("Created org", org, o.signature);
  }
  const grants = [
    [s.manager, RoleKind.ProgrammeManager],
    [s.finance, RoleKind.Finance],
    [s.officer, RoleKind.FieldOfficer],
  ] as const;
  for (const [who, kind] of grants) {
    const [role] = await findRolePda({ org, manager: who.address });
    const existing = await fetchMaybeRole(rpc, role);
    if (existing.exists && existing.data.active && existing.data.kind === kind) continue;
    const g = await send(sponsor, [await getSetRoleInstructionAsync({ payer: sponsor, admin: s.admin, org, key: who.address, kind })]);
    if (!g.ok) throw new Error(`Granting ${RoleKind[kind]} failed: ${g.error}`);
    console.log("Granted", RoleKind[kind], "to", who.address, g.signature);
  }
  console.log("Setup complete. Mint:", file.mint, "Org:", org);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
