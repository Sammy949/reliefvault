# ReliefVault

ReliefVault is a Solana program and web app for voucher-based humanitarian aid. A donor funds a programme vault with a test stablecoin (dUSDC). Staff hold on-chain roles: a manager plans each aid cycle and proposes shops, and a different person in Finance must approve them. Recipients claim one voucher per cycle and spend it at an approved shop, and the shop is paid from the vault in the same transaction. Every refusal (a second claim, an unapproved shop, a planner approving their own plan) is a failed transaction on-chain with the program's reason. Leftover funds can only go back to the donor's refund address. It runs on Solana devnet and has not been audited.

- Live demo: https://reliefvault.vercel.app (devnet, test dUSDC)
- Program ID (devnet): GtFgZ4kroj12dYtPUvaZzYbWAfGFXdUXuG3C44iDxCT2 ([explorer](https://explorer.solana.com/address/GtFgZ4kroj12dYtPUvaZzYbWAfGFXdUXuG3C44iDxCT2?cluster=devnet))
- Demo video (2:58): https://youtu.be/ZLFapaA1CX0
- Tracks entered: Best App Overall, Best DeFi
- Program size: 17 instructions, 29 named errors, 20 LiteSVM tests
- Repo map for agents: [AGENTS.md](AGENTS.md). Jump to: [Qualification checklist](#qualification-checklist), [Claims to code](#claims-to-code), [Verify it yourself](#verify-it-yourself)

In a voucher aid programme, a recipient hands a voucher to a pharmacy, and then the paperwork starts. The pharmacy waits to be paid. The NGO reconciles vendor claims against its own records. The donor gets a report weeks later and has to trust it.

ReliefVault puts the money and the rules in one place. A Solana program holds the programme's USDC, decides who can claim and where vouchers can be spent, and pays the vendor in the same transaction the recipient approves. The donor, the NGO and the vendor all read the same record.

![ReliefVault console: vault balance, paid to vendors, reserved vouchers, the next actions and the latest on-chain activity](assets/console-overview.png)

**A recipient claims a voucher each cycle, spends it at an approved shop, and the shop is paid from the vault in that same transaction.** A double claim, an unapproved shop or an expired voucher is refused by the program, and the refusal lands on-chain where anyone can see it.

The program decides every payout. The app predicts what the program will say and explains it, but it always sends the transaction and shows the program's answer.

> Built during the Dev3pack Global hackathon (27 to 29 November 2026). It runs on Solana devnet with a test token, dUSDC. It hasn't been audited, and the program's upgrade authority is still set (the deployer can upgrade it). Don't use it with real funds.

## Qualification checklist

| Requirement | Proof |
| --- | --- |
| Unique Rust program, deployed to devnet | Source: [`programs/reliefvault/src/lib.rs`](programs/reliefvault/src/lib.rs) (one Anchor program, 17 instructions). Program ID `GtFgZ4kroj12dYtPUvaZzYbWAfGFXdUXuG3C44iDxCT2`, [on Solana Explorer (devnet)](https://explorer.solana.com/address/GtFgZ4kroj12dYtPUvaZzYbWAfGFXdUXuG3C44iDxCT2?cluster=devnet). Also in [`Anchor.toml`](Anchor.toml) under `[programs.devnet]` and in the committed IDL [`idl/reliefvault.json`](idl/reliefvault.json) (`address`). |
| Program address in README | This line: `GtFgZ4kroj12dYtPUvaZzYbWAfGFXdUXuG3C44iDxCT2` |
| Public repo with README and setup | This README. Setup: [Run it yourself](#run-it-yourself). Licence: [MIT](LICENSE). |
| Demo video under 3 minutes, and live demo link | Video (2:58): https://youtu.be/ZLFapaA1CX0. Live demo: https://reliefvault.vercel.app |
| Bonus: Solana libraries and SDKs | See the list below. |

Solana libraries and SDKs used:

- **Anchor 1.2.1** (`anchor-lang`, `anchor-spl`): the program, [`programs/reliefvault/src/lib.rs`](programs/reliefvault/src/lib.rs), configured in [`Anchor.toml`](Anchor.toml) and [`programs/reliefvault/Cargo.toml`](programs/reliefvault/Cargo.toml).
- **SPL Token CPI**: `transfer_checked` CPI into the classic Token program, in `fund` and in `AidProgram::pay_from_vault` ([`lib.rs`](programs/reliefvault/src/lib.rs), used by `claim`, `redeem` and `withdraw_remaining`). The vault is the programme PDA's associated token account.
- **@solana/kit 8**: every server-side read and transaction, in [`app/src/lib/server/send.ts`](app/src/lib/server/send.ts), [`rpc.ts`](app/src/lib/server/rpc.ts), [`state.ts`](app/src/lib/server/state.ts), [`keys.ts`](app/src/lib/server/keys.ts), [`app/src/app/api/action/route.ts`](app/src/app/api/action/route.ts) and [`app/scripts/setup-devnet.ts`](app/scripts/setup-devnet.ts). Also `@solana-program/token` and `@solana-program/system`.
- **Codama**: client generated from the Anchor IDL by [`app/scripts/codama.mjs`](app/scripts/codama.mjs) into [`app/src/generated/reliefvault/`](app/src/generated/reliefvault/) (instructions, accounts, PDAs, errors, events).
- **LiteSVM**: the 20 program tests, [`programs/reliefvault/tests/reliefvault.rs`](programs/reliefvault/tests/reliefvault.rs).

## Claims to code

Every rule below is enforced by the program, not the app. File is [`programs/reliefvault/src/lib.rs`](programs/reliefvault/src/lib.rs) unless stated; tests are in [`programs/reliefvault/tests/reliefvault.rs`](programs/reliefvault/tests/reliefvault.rs).

| Claim | Where it is enforced | Test that proves it |
| --- | --- | --- |
| Two-person rule: the person who plans a cycle can't approve it, and the person who proposes a vendor can't approve it | `approve_cycle`: `require_keys_neq!(signer, c.planned_by, PlannerCannotApprove)`. `approve_vendor`: `require_keys_neq!(signer, v.proposed_by, ProposerCannotApprove)`. The planner and proposer are stored on the `Cycle` and `Vendor` accounts. | `n1_planner_cannot_approve_own_cycle`, `n2_proposer_cannot_approve_own_vendor` |
| The planner can't approve even after being moved to Finance | Same check in `approve_cycle`. It compares the signer to the stored `planned_by` key and runs before the role check, so a later role change doesn't help. | `n1_planner_cannot_approve_own_cycle` (reassigns the planner to Finance, approval still fails), `n2_proposer_cannot_approve_own_vendor` (same for vendors) |
| One claim per cycle | `claim`: `require!(cycle_index > r.last_claimed_cycle, AlreadyClaimedThisCycle)`, then sets `last_claimed_cycle` | `t2_double_claim_rejected_next_cycle_ok` |
| A vendor must be approved before it can be paid | `redeem`: `require!(vendor.status == VendorStatus::Approved, VendorNotApproved)`. The `Vendor` account is a PDA, so a shop that was never proposed fails with `AccountNotInitialized`. The `Redeem` accounts check `vendor_token.owner == vendor.wallet` (`WrongVendorAccount`). | `t4_unapproved_and_revoked_vendor_rejected` (never proposed, proposed but unapproved, revoked, and wrong token account) |
| Over-issuance guard: vouchers can never exceed what the vault holds | `plan_cycle`: vault minus outstanding vouchers must cover entitlement × active recipients (`VaultInsufficient`). `claim`: outstanding vouchers plus this claim must not exceed the vault, checked again on every claim. | `t9_vouchers_cannot_exceed_vault` |
| Donor-locked refund | `create_program` fixes `refund_to`. `withdraw_remaining` only runs after end date plus grace, or once closed (`ProgramStillActive`). The `WithdrawRemaining` accounts check `refund_token.owner == aid_program.refund_to` (`WrongRefundAccount`). | `t6_withdraw_only_after_end_and_only_to_refund_to`, `t6b_close_early_refunds_donor_and_blocks_claims` |
| Classic SPL Token only | `CreateProgram` accounts: `#[account(address = anchor_spl::token::ID @ UnsupportedTokenProgram)]` on `token_program`. The vault is created there as a classic-Token associated account, and later instructions bind to that vault and its mint (`WrongMint`). | No dedicated test for `UnsupportedTokenProgram`. `wrong_mint_fund_rejected` covers funding with a different mint. |
| Vendor counter reconciliation | `redeem` adds each payment to the vendor's on-chain `total_redeemed` and `redemption_count` and emits a `Redeemed` event. The app compares the two in `vendorSummary` ([`app/src/lib/client/csv.ts`](app/src/lib/client/csv.ts)), shown on the ledger page. | `t8_vendor_counters_match_redemptions` (counters vs token balances), `n7_cycle_totals_match_events` (cycle counters vs decoded events) |

## Verify it yourself

**Run the 20 tests.** You need Rust and the Solana CLI (for `cargo build-sbf`). The tests load an SBPF v2 build of the program, so build that first:

```bash
git clone https://github.com/Sammy949/reliefvault
cd reliefvault
./scripts/build-test-program.sh     # writes target/test-deploy/reliefvault.so
cargo test -p reliefvault           # expect: test result: ok. 20 passed; 0 failed
```

**Check the deployment.**

```bash
solana -u devnet account GtFgZ4kroj12dYtPUvaZzYbWAfGFXdUXuG3C44iDxCT2
# Owner: BPFLoaderUpgradeab1e11111111111111111111111
```

**Devnet transactions** from the current demo programme (29 November 2026). Open each on the explorer to read the program logs.

| What | Result | Transaction |
| --- | --- | --- |
| Payment: Amina pays Lifeline Pharmacy 20 dUSDC; vault 2,000 → 1,980, pharmacy +20 | Success (`Redeem`) | [`465xP27b…ggN37GJ`](https://explorer.solana.com/tx/465xP27b2Hy1F3hAcFrTakxChXb9BDriZwBXvXnmCr3hBBE5ewWyNqpWbg7AFk2FX8A6r39euTgRj3o95ggN37GJ?cluster=devnet) |
| Refusal: the manager tries to approve the cycle they planned | Failed with `PlannerCannotApprove` (6021) | [`CenPU4Cm…e5ap4D2QfnV`](https://explorer.solana.com/tx/CenPU4CMyzkzkGzvqsa31qsM1Jd4C7QoCNF17AZvTuBXrXQaFxYRPhjSVxmRsKRfbFJY7KTLjNf2e5ap4D2QfnV?cluster=devnet) |
| Approval: Finance approves the same cycle | Success (`ApproveCycle`) | [`tTs8VyGb…rib5qPMQ2P`](https://explorer.solana.com/tx/tTs8VyGbUHFBi7a4iMaUge4HK1isMNpSK2hmchUW5iFbaddsYVZojB3HQdBQqWWQaB9Jn72XjSQc2rib5qPMQ2P?cluster=devnet) |
| Refusal: a recipient claims the same cycle twice | Failed with `AlreadyClaimedThisCycle` (6001) | [`5wzm5aMF…T2W9rBSYhbBd`](https://explorer.solana.com/tx/5wzm5aMFrPTLGdt2ag8bQnYgAMfkkxg9WjwJZS1gqWEx3bMgT63zzcLiTKk3vxwRHieJGxRcRQ5svP5XfNMsUmpZ?cluster=devnet) |

You can also create fresh ones in the [live demo](https://reliefvault.vercel.app) by following [Try it](#try-it); every receipt links its transaction.

## Status: built, mocked, not solved

- **Built and on devnet:** the 17-instruction program, roles and two-person approvals, cycles with voucher reservation, vendor payment in the recipient's transaction, on-chain refusals, donor-locked refund, the console, vendor app and recipient pass, the ledger with reconciliation and CSV export, sponsored fees.
- **Mocked:** cash out to local currency (screen labelled MOCKED, nothing is sent). Key custody: the server holds a devnet key for every party so one person can drive the demo (see [Key custody](#key-custody)).
- **Not solved:** ghost enrolment, vendor collusion and coercion at the point of payment; recipient privacy (activity is linkable on a public chain); no external audit; the program's upgrade authority is still set.

## Try it

Open [the live demo](https://reliefvault.vercel.app). One person can play every role: the console's "Go to or act as" menu (Ctrl K) switches between staff, and the phone apps switch between recipients and shops.

Each cycle is open for 24 hours. If the overview says no cycle is open, start one first: on [Cycles](https://reliefvault.vercel.app/cycles), plan the next cycle as Kemi Balogun (programme manager), then switch to Daniel Mensah (Finance) and approve it. Trying to approve as Kemi first shows the two-person rule refusing it.

1. **Pay a vendor.** Open the [vendor app](https://reliefvault.vercel.app/vendor), pick Amina's pass, enter an amount and confirm. The vault pays Lifeline Pharmacy and the payment appears in the [ledger](https://reliefvault.vercel.app/ledger) with its transaction.
2. **Get refused.** Switch the counter to Corner Shop and try again. Corner Shop isn't a vendor on this programme, so the program rejects the payment and the failed transaction is linked from the receipt. Market Grocer is proposed but not yet approved by Finance, so it's refused too.
3. **Claim twice.** Open [Grace's pass](https://reliefvault.vercel.app/pass/grace), claim the open cycle, then try claiming it again. The second claim is rejected: one claim per cycle.
4. **Check the books.** The ledger matches every vendor's payments against the program's own counter for that vendor, and exports both as CSV.

<table>
  <tr>
    <td width="50%"><img src="assets/vendor-app.png" alt="The vendor app running inside a phone frame, with an Act as counter switch beside it"></td>
    <td width="50%"><img src="assets/vendor-rejected.png" alt="A payment at Corner Shop refused: This shop isn't a vendor on this programme, with a link to the failed transaction"></td>
  </tr>
  <tr>
    <td><em>The vendor app: scan or pick a pass, enter the amount, the recipient approves.</em></td>
    <td><em>A payment at a shop that isn't a vendor, refused on-chain.</em></td>
  </tr>
</table>

## What it does

Everything below works on devnet today, except where it says *mocked*.

- **Pays the vendor in one step.** When a recipient approves a payment, the program checks the shop, the voucher and its window, then moves dUSDC from the vault to the shop and adds it to the shop's on-chain total. There's no claim for the shop to file later.
- **Refuses what the rules forbid, on the record.** A second claim in the same cycle, a payment at a shop that isn't an approved vendor, a payment above the voucher balance, a voucher past its window, and a deactivated recipient are all refused by the program. The app sends these transactions anyway, so each refusal is a failed transaction on the chain with the program's reason, and it shows up in the ledger.

  ![The ledger: payments, claims and three rejections with reasons, each linked to its transaction, with vendor reconciliation and CSV export on the right](assets/ledger-reconciliation.png)

- **Needs two people for money decisions.** Staff hold roles on-chain: programme manager, finance, and field officer. A manager plans a cycle and Finance approves it, and the program refuses an approval from the person who planned it, even if they've since been given the finance role. Vendors work the same way: a manager proposes, Finance approves. Field officers enrol recipients. The org admin grants roles but can't hold one.

  ![Cycles: cycle 0 open, planned by Kemi Balogun and approved by Daniel Mensah, each linked to its transaction](assets/cycles-two-person-rule.png)

- **Reserves vouchers.** A cycle can only be planned if the vault can cover every active recipient's entitlement, and claimed vouchers stay reserved until they're spent or lapse. Unspent vouchers lapse back into the vault when the cycle closes, so nothing needs clawing back.
- **Locks leftover funds to the donor.** The donor's refund address is fixed when the programme is created. When the programme ends or is closed, anyone can trigger the refund, and it can only go to that address, never to the NGO.
- **Reconciles and exports.** The ledger checks each vendor's payments against the program's counter and exports redemptions and vendor totals as CSV. Recipients appear in exports as a salted hash, never a name.
- **Gives recipients a pass.** Each recipient has a pass with their balance, the open cycle and a QR code the vendor scans. It opens full screen for the camera, and prints as a wallet-sized card for people without a smartphone.
- **Sponsors every fee.** Recipients never hold SOL. A sponsor key pays fees and account rent, and the recipient only signs.
- **Cash out to local currency.** *(mocked)* Turning dUSDC into money a pharmacy can use needs a licensed off-ramp partner. The screen is there and labelled MOCKED; nothing is sent.

<table>
  <tr>
    <td width="50%"><img src="assets/recipient-pass.png" alt="Amina's pass: balance, cycle voucher and a QR code to show at the counter"></td>
    <td width="50%"><img src="assets/audit-log.png" alt="The audit log: who planned, approved, proposed and enrolled, with transactions"></td>
  </tr>
  <tr>
    <td><em>A recipient's pass.</em></td>
    <td><em>The audit log: every staff action, by person, with its transaction.</em></td>
  </tr>
</table>

On a phone, the vendor app and the pass run full screen:

<p>
  <img src="assets/phone-vendor.png" alt="Vendor app on a phone: Lifeline Pharmacy, Scan a pass, and each pass with its status" width="260">
  &nbsp;
  <img src="assets/phone-pass.png" alt="Grace's pass on a phone: the pass card with balance and QR code, and the claim button" width="260">
</p>

## How it works

One Anchor program, `reliefvault`, with 17 instructions. Accounts are PDAs derived from known seeds, so the app reads almost everything with one `getMultipleAccounts` call.

| Account | Seeds | Holds |
| --- | --- | --- |
| `Org` | `org`, admin | The organisation and its admin |
| `Role` | `role`, org, key | One role per key: manager, finance or field officer, and whether it's active |
| `AidProgram` | `program`, org, seed | Mint, refund address, end date, grace window, voucher mode, running totals |
| `Cycle` | `cycle`, programme, index | Entitlement, window, status (planned, approved, closed), who planned and approved it |
| `Vendor` | `vendor`, programme, wallet | Status (proposed, approved, revoked), who proposed and approved it, total paid, payment count |
| `Recipient` | `recipient`, programme, wallet | Active flag, last claimed cycle, voucher balance and its cycle |

The vault is the programme PDA's associated token account. Classic SPL Token only.

| Instruction | Who signs | What the program enforces |
| --- | --- | --- |
| `init_org`, `set_role`, `revoke_role` | Org admin | One role per key. The admin can't hold a role. |
| `create_program` | Manager | End date, grace window, voucher or cash mode. The donor's refund address is fixed here. |
| `fund` | Anyone | dUSDC into the vault. |
| `plan_cycle` | Manager | Entitlement and window, inside the programme's dates. Refused if the vault can't cover every active recipient. |
| `approve_cycle` | Finance | Refused if the approver planned the cycle. |
| `close_cycle` | Anyone | Only after the window and grace end. Unspent vouchers lapse back to the vault. |
| `propose_vendor` / `approve_vendor` | Manager / Finance | Refused if the approver proposed the vendor. |
| `revoke_vendor` | Manager or Finance | Stops payments to that vendor. |
| `enrol_recipient`, `set_recipient_active` | Field officer | Who can claim. |
| `claim(cycle)` | Recipient | An approved cycle, inside its window or grace period. Once per cycle. Voucher mode issues a voucher; cash mode pays out. |
| `redeem(cycle, amount)` | Recipient | Approved vendor, voucher from that cycle, inside its window, not above the balance. Pays the vendor from the vault. |
| `close_program` | Finance | Stops claims and payments. |
| `withdraw_remaining` | Anyone | Only after the end date plus grace, or once closed. Everything left goes to the refund address. |

Every action emits an event (`Funded`, `Claimed`, `Redeemed`, `CyclePlanned`, `VendorApproved` and so on). The ledger is built from those events plus the failed transactions, and the reconciliation compares the `Redeemed` events with each vendor's on-chain counter.

The program has 29 named errors, from `AlreadyClaimedThisCycle` and `VendorNotApproved` to `PlannerCannotApprove`. The app turns each into one plain sentence.

**The app** is Next.js on Vercel. Server routes hold the demo keys, build transactions with [@solana/kit](https://github.com/anza-xyz/kit) and a client generated by [Codama](https://github.com/codama-idl/codama) from the program's IDL, and send them with the sponsor as fee payer. The server never checks roles itself: the chain does.

## Why

Cash and vouchers are already the most efficient way to deliver aid. ALNAP's *State of the Humanitarian System 2026* finds that 71–77% of a cash or voucher budget reaches recipients directly, against 54–56% for in-kind food aid. Most of that gap is programme cost (staff, registration, targeting, monitoring), which a blockchain doesn't remove. The part a payment rail can change is the cost of moving and reconciling the money: Mercy Corps reports stablecoin transaction costs falling from 10% to 2.5% in its pilots.

The same report says 69% of aid practitioners rate corruption and aid diversion in their contexts as moderate or high. ReliefVault removes three specific kinds of leakage:

- **Double claims.** Each recipient can claim once per cycle, enforced by the program.
- **Spending at unapproved shops.** Voucher money can only be paid to vendors that two people approved.
- **Funds stuck or quietly reallocated after a programme ends.** Leftovers can only go to the donor's refund address.

It does **not** fix ghost enrolment, vendor collusion, or coercion at the point of payment. The recipient list and vendor list are still trusted inputs.

## Run it yourself

You need Rust, the Solana CLI 4.1+, Anchor 1.2.1 (via `avm`) and [Bun](https://bun.sh).

```bash
git clone https://github.com/Sammy949/reliefvault
cd reliefvault

# Program
NO_DNA=1 anchor build               # SBPF v3 build, for deployment
./scripts/build-test-program.sh     # SBPF v2 build of the same source, for LiteSVM
cargo test -p reliefvault           # 20 tests

# App
cd app
bun install
bun run codegen                     # regenerate the client from the IDL, after anchor build
```

**Against a local validator** (no RPC account needed):

```bash
solana-test-validator --bpf-program GtFgZ4kroj12dYtPUvaZzYbWAfGFXdUXuG3C44iDxCT2 target/deploy/reliefvault.so

# in another terminal, from the repo root
mkdir -p keys && solana-keygen new --no-bip39-passphrase -o keys/deployer.json
solana -u localhost airdrop 10 $(solana-keygen pubkey keys/deployer.json)

cd app
echo "SOLANA_RPC_URL=http://127.0.0.1:8899" > .env
bun run setup:devnet                # demo keys, test mint, org and roles, on whatever cluster the RPC points at
bun run dev
```

`keys/` is gitignored.

Then open the console and press **Seed a demo programme**. It runs nine transactions, each signed by the right person: create and fund, enrol three recipients, propose two vendors, approve one, plan and approve a cycle.

**Against devnet**, put a devnet RPC URL in `app/.env` as `SOLANA_RPC_URL` and fund `keys/deployer.json` with devnet SOL (from [faucet.solana.com](https://faucet.solana.com)) before `setup:devnet`. The program is already deployed there, and each org is keyed by its admin, so your own keys get your own org. Public devnet rate-limits by IP, so use a dedicated RPC for anything shared. `app/.env.example` documents both settings.

**Deploying your own copy** to Vercel needs two environment variables: `SOLANA_RPC_URL`, and `DEMO_KEYS`, the contents of `keys/demo-keys.json` on one line (`jq -c . keys/demo-keys.json`). `app/vercel.json` pins the framework.

## Privacy

ReliefVault today is **pseudonymous but linkable**. No personal data is stored on-chain: recipients are wallet addresses, and names exist only in the demo app. But anyone with an explorer can link a recipient's wallet to the shops it paid, and the vendor list is public. It isn't private, and the roadmap under [Next](#next) is what would change that.

## Key custody

The intended design is that recipients hold their own keys through an embedded wallet. **This demo doesn't do that.** The server holds a devnet keypair for every party (admin, three staff, donor, sponsor, three recipients, three shops), so one person can drive the whole flow from one browser. They're devnet keys for a test token.

## Limitations

- **Not audited.** The program has 20 LiteSVM tests covering the rules above, including a duplicate-account regression, but no external review.
- **Upgrade authority is still set.** The deployer key can upgrade the devnet program. A production deployment would hand it to a multisig or make the program immutable.
- **Server-held keys.** See [Key custody](#key-custody). Anyone using the live demo acts as every party.
- **The enrolment and vendor lists are trusted.** The program enforces who can be paid, not whether those people are real.
- **Some RPC providers refuse `getProgramAccounts`.** The app uses it once, to find the latest programme. When a provider returns an error, it falls back to the org account's transaction history and caches the result.
- **Cash out is mocked.** Real value to a pharmacy depends on an off-ramp.

## Solana quirks worth knowing

- **Two builds of one program.** Anchor 1.2 builds SBPF v3 by default, and devnet runs it. The LiteSVM releases on the Solana 3.x crates that Anchor uses can't load v3 yet, so the tests run against an SBPF v2 build of the same source (`scripts/build-test-program.sh`).
- **Codama and self-referencing seeds.** `revoke_role` takes the role holder's key as an argument instead of reading it from the `Role` account, because Codama can't generate a PDA resolver for an account whose seeds point at its own fields.
- **Refusals need `skipPreflight`.** By default an RPC simulates a transaction and drops it if it would fail, so a refused claim would leave no trace. The app sends with preflight off, so the failure lands on-chain and can be linked from the ledger.

## Prior art

- **WFP Building Blocks** has run restricted vouchers for refugees since 2017 on a private, permissioned version of Ethereum. ReliefVault is open, usable across NGOs, and settles in USDC on a public chain.
- **Stellar Aid Assist with UNHCR** and **HesabPay on Algorand** deliver aid as stablecoins with strong cash-out networks.
- Earlier Solana hackathon projects in aid distribution include Aidledger, Open G2P, iTribe, Sethyra and ReliefRail. ReliefVault's angle is vendor settlement and reconciliation, two-person approval for cycles and vendors, a grace-period claim window and a donor-locked refund.

## Next

- **Talk to three to five people who run cash and voucher programmes.** Ask how they reconcile vendor claims today, and what would stop them using a public chain.
- **Private but auditable activity,** through Token-2022 confidential transfers (the ZK ElGamal proof program is enabled on mainnet and devnet, per Solana's docs) or Helius Custom Privacy Rings (under audit, Q4 2026 mainnet target).
- **Recipient custody and recovery** through an embedded wallet.
- **Recipient import from CSV** for field officers, and a real off-ramp partner for cash out.
- **Push instead of poll.** The app polls, behind a cheap change check and a throttled RPC client. In production, a webhook or a small indexer would stream program events into storage, and programme addresses would come from a counter so they can be derived instead of searched for.

## What existed before the hackathon

Everything in this repository was written during the build window; the first commit is from 28 November 2026. The interface is a custom design. The rest comes from the open-source libraries under Credits.

## Credits

Built with [Anchor](https://www.anchor-lang.com), [@solana/kit](https://github.com/anza-xyz/kit), [Codama](https://github.com/codama-idl/codama), [LiteSVM](https://github.com/LiteSVM/litesvm), [Next.js](https://nextjs.org), [shadcn/ui](https://ui.shadcn.com), [Phosphor Icons](https://phosphoricons.com), [uqr](https://github.com/unjs/uqr) and the [Geist](https://vercel.com/font) typeface.

Not affiliated with WFP, UNHCR, Mercy Corps or ALNAP.

## License

[MIT](LICENSE)
