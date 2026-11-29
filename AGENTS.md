# AGENTS.md

ReliefVault: an Anchor program on Solana devnet that runs voucher aid programmes, plus a Next.js app that drives it. Program ID `GtFgZ4kroj12dYtPUvaZzYbWAfGFXdUXuG3C44iDxCT2`.

## Where things live

| Path | What |
| --- | --- |
| `programs/reliefvault/src/lib.rs` | The whole program: 17 instructions, accounts, events, 29 errors |
| `programs/reliefvault/tests/reliefvault.rs` | 20 LiteSVM tests |
| `idl/reliefvault.json` | Committed Anchor IDL (copied from `target/idl/` by `bun run codegen`) |
| `Anchor.toml` | Program ID for localnet and devnet, provider set to devnet |
| `scripts/build-test-program.sh` | SBPF v2 build for the tests (LiteSVM can't load the v3 build that devnet runs) |
| `app/` | Next.js app (console, vendor app, recipient pass). Read `app/AGENTS.md` before editing it. |
| `app/src/generated/reliefvault/` | Codama client generated from the IDL. Don't edit by hand. |
| `app/scripts/codama.mjs` | Regenerates that client |
| `app/src/lib/server/` | Server-side Solana code with @solana/kit: RPC, state reads, transaction sending, demo keys |
| `app/src/app/api/` | `state` (read) and `action` (send a transaction as a given party) routes |
| `app/scripts/setup-devnet.ts`, `reset-demo.ts` | Create demo keys, mint, org and roles; seed a fresh demo programme |

## Build and test

```bash
./scripts/build-test-program.sh   # SBPF v2 build into target/test-deploy/
cargo test -p reliefvault         # 20 tests, all should pass

NO_DNA=1 anchor build             # SBPF v3 build for deployment, writes target/idl/
cd app && bun install && bun run codegen   # after anchor build: refresh idl/ and the client
bun run dev                       # needs app/.env, see app/.env.example
```

Use Bun in `app/` (there is a `bun.lock`). `keys/` and `app/.env` are gitignored and must stay that way.

## Claims

Each product claim mapped to the function that enforces it and the test that proves it: [README, Claims to code](README.md#claims-to-code).
