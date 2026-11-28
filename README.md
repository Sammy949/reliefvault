# ReliefVault

Voucher aid that settles on Solana. An NGO runs a USDC aid programme, recipients get a fixed entitlement each cycle, approved vendors redeem vouchers and are paid in one step, and the donor, NGO and vendor all see the same redemption record, with no paper.

- **Program ID (devnet):** [`GtFgZ4kroj12dYtPUvaZzYbWAfGFXdUXuG3C44iDxCT2`](https://explorer.solana.com/address/GtFgZ4kroj12dYtPUvaZzYbWAfGFXdUXuG3C44iDxCT2?cluster=devnet)
- **Live demo:** _link added at deployment_
- **Demo video:** _link added at submission_

## Why

Cash and vouchers are the most efficient way to deliver aid, but some of every budget never reaches recipients. ALNAP's *State of the Humanitarian System 2026* finds that 71–77% of a cash or voucher budget reaches recipients directly, against 54–56% for in-kind food aid. Most of that gap is programme cost (staff, registration, targeting, monitoring), which a blockchain doesn't remove. The part a payment rail can change is the cost of moving the money: Mercy Corps reports stablecoin transaction costs falling from 10% to 2.5% in its pilots.

The same report says 69% of aid practitioners rate corruption and aid diversion in their contexts as moderate or high. ReliefVault removes three specific kinds of leakage:

- **Double claims:** each recipient can claim once per cycle, enforced by the program.
- **Spending at unapproved vendors:** voucher money can only be paid to vendors the NGO approved.
- **Funds stuck or quietly reallocated after a programme ends:** leftover funds can only go back to the donor's refund address, fixed when the programme is created.

It does **not** fix ghost enrolment, vendor collusion, or coercion at the point of payment. The enrolment list and vendor list are still trusted inputs.

## How it works

Lead with settlement: when a recipient pays an approved pharmacy from their voucher, the pharmacy is paid from the vault in the same transaction, and the redemption is recorded against the vendor's on-chain counter. The ledger view matches each redemption to its payment and checks every vendor's total against that counter.

| Instruction | Who signs | What the program enforces |
|---|---|---|
| `create_program` | NGO | Entitlement, cycle length, grace window, end date, cash or voucher mode. The donor's refund address is fixed here. Classic SPL Token only. |
| `fund` | Anyone | USDC into the vault (an ATA owned by the programme PDA). |
| `enrol_recipient` / `set_recipient_active` | NGO | Who can claim. |
| `approve_vendor` / `set_vendor_approved` | NGO | Where vouchers can be spent. |
| `claim(cycle)` | Recipient | The current cycle, or the previous one inside its grace window. Once per cycle. Cash mode pays out; voucher mode issues a voucher and reserves it in the vault. |
| `redeem(amount)` | Recipient | Approved vendor only, inside the voucher's window, never above the voucher balance. Pays the vendor from the vault. |
| `close_program` | NGO | Stops claims and payments. |
| `withdraw_remaining` | Anyone | Only after end + grace, or once closed. Sends everything left to the donor's refund address, never to the NGO. |

Unspent vouchers lapse after their grace window. The money never left the vault, so nothing needs clawing back. Outstanding vouchers are reserved: the program won't issue a voucher the vault can't cover.

Recipients never pay fees and never hold SOL: a sponsor pays every fee and the recipient only signs.

## What's built, mocked and not built

- **Built:** the Anchor program (claims with grace, vouchers with reservation, vendor redemption counters, donor-locked refunds), 12 LiteSVM tests, the ledger and reconciliation view, recipient, NGO and donor views, fee sponsorship. Deployed to devnet, where the full demo (claim, rejected double claim, vendor payment, rejected unapproved shop, grace catch-up, reconciliation) has been run end to end.
- **Mocked:** cash-out from USDC to local currency. It needs a licensed off-ramp partner. It's labelled MOCKED in the app.
- **Not built (roadmap):** private but auditable per-person activity, via Token-2022 confidential transfers (the ZK ElGamal proof program is enabled on mainnet and devnet, per Solana's docs) or Helius Custom Privacy Rings (under audit, Q4 2026 mainnet target); embedded-wallet custody and recovery for recipients; real NGO onboarding.

## Privacy

Version 1 is **pseudonymous but linkable**. No personal data is stored on-chain, but anyone with an explorer can link a recipient's wallet to a vendor's wallet, and the vendor list is public. It isn't private, and the roadmap above is what would change that.

## Key custody

The intended design is that recipients hold their own keys through an embedded wallet. **This demo doesn't do that:** the server holds a devnet keypair for every role (NGO, donor, three recipients, two vendors) so one person can drive the whole flow from one screen. These are devnet keys only.

## Prior art

- **WFP Building Blocks** has run restricted vouchers for refugees since 2017 on a private, permissioned version of Ethereum. ReliefVault differs by being open, usable across NGOs, and settling in USDC on a public chain.
- **Stellar Aid Assist / UNHCR** and **HesabPay on Algorand** deliver aid as stablecoins with strong cash-out networks.
- Earlier Solana hackathon attempts at aid distribution include Aidledger, Open G2P, iTribe, Sethyra and ReliefRail. ReliefVault's angle is vendor settlement and reconciliation, a grace-period claim window, and a donor-locked refund address.

## Run it

Requirements: Rust, Solana CLI 4.1+, Anchor 1.2.1 (via `avm`), Bun.

```bash
# Program
NO_DNA=1 anchor build                 # SBPF v3 build for deployment
./scripts/build-test-program.sh       # SBPF v2 build of the same source, for LiteSVM
cargo test -p reliefvault             # 12 tests

# App
cd app
bun install
bun run codegen                       # regenerate the Kit client from the IDL (after anchor build)
bun run setup:devnet                  # demo keys, test mint, donor tokens (needs a funded keys/deployer.json)
bun run dev
```

`app/.env.example` lists the settings. Leave `SOLANA_RPC_URL` unset for public devnet, or point it at `http://127.0.0.1:8899` for a local validator. Public devnet rate-limits by IP, so a shared deployment should use a dedicated devnet RPC URL.

**Why two builds:** Anchor 1.2 builds SBPF v3 by default, which devnet supports. LiteSVM releases on the Solana 3.x crates that Anchor uses can't load v3 yet, so the tests run against an SBPF v2 build of the same source.

## Next step

Talk to three to five people who run cash-and-voucher programmes. Ask how they reconcile vendor claims today, and what would stop them using a public chain.

## Notes

This is a hackathon prototype and hasn't been audited. Don't use it with real funds.
