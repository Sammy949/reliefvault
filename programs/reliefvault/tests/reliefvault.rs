//! LiteSVM tests for ReliefVault. Each test maps to an invariant in the plan.

use {
    anchor_lang::{
        prelude::{Clock, Pubkey},
        solana_program::{instruction::Instruction, system_program},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    litesvm::LiteSVM,
    reliefvault::{AidProgram, Recipient, Vendor},
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_program_pack::Pack,
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
    spl_associated_token_account_interface::{
        address::get_associated_token_address, instruction::create_associated_token_account,
        program::ID as ATA_PROGRAM_ID,
    },
    spl_token_interface::{
        instruction as token_ix,
        state::{Account as TokenAccount, Mint},
        ID as TOKEN_PROGRAM_ID,
    },
};

const DECIMALS: u8 = 6;
const USDC: u64 = 1_000_000; // 1 token with 6 decimals
const ENTITLEMENT: u64 = 50 * USDC;
const CYCLE: i64 = 7 * 24 * 3600; // one week
const GRACE: i64 = 2 * 24 * 3600; // two days
const START: i64 = 1_800_000_000;

struct Env {
    svm: LiteSVM,
    ngo: Keypair,
    donor: Keypair,
    mint: Pubkey,
    aid_program: Pubkey,
    vault: Pubkey,
}

fn send(svm: &mut LiteSVM, ixs: &[Instruction], payer: &Keypair, signers: &[&Keypair]) -> Result<(), String> {
    svm.expire_blockhash();
    let blockhash = svm.latest_blockhash();
    let msg = Message::new_with_blockhash(ixs, Some(&payer.pubkey()), &blockhash);
    let mut all: Vec<&Keypair> = vec![payer];
    all.extend(signers.iter().copied().filter(|k| k.pubkey() != payer.pubkey()));
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &all).unwrap();
    svm.send_transaction(tx)
        .map(|_| ())
        .map_err(|e| format!("{:?}\n{}", e.err, e.meta.logs.join("\n")))
}

fn expect_err(res: Result<(), String>, code: &str) {
    match res {
        Ok(()) => panic!("expected error {code}, but transaction succeeded"),
        Err(log) => assert!(log.contains(code), "expected error {code}, got:\n{log}"),
    }
}

fn set_time(svm: &mut LiteSVM, ts: i64) {
    let mut clock: Clock = svm.get_sysvar();
    clock.unix_timestamp = ts;
    svm.set_sysvar(&clock);
}

fn token_balance(svm: &LiteSVM, account: &Pubkey) -> u64 {
    TokenAccount::unpack(&svm.get_account(account).unwrap().data).unwrap().amount
}

fn fetch<T: AccountDeserialize>(svm: &LiteSVM, key: &Pubkey) -> T {
    let acc = svm.get_account(key).unwrap();
    T::try_deserialize(&mut acc.data.as_slice()).unwrap()
}

fn recipient_pda(aid: &Pubkey, wallet: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[b"recipient", aid.as_ref(), wallet.as_ref()], &reliefvault::id()).0
}

fn vendor_pda(aid: &Pubkey, wallet: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[b"vendor", aid.as_ref(), wallet.as_ref()], &reliefvault::id()).0
}

/// Create a funded wallet with an ATA for the mint.
fn new_wallet(env: &mut Env) -> (Keypair, Pubkey) {
    let kp = Keypair::new();
    env.svm.airdrop(&kp.pubkey(), 1_000_000_000).unwrap();
    let ata = get_associated_token_address(&kp.pubkey(), &env.mint);
    let ix = create_associated_token_account(&env.ngo.pubkey(), &kp.pubkey(), &env.mint, &TOKEN_PROGRAM_ID);
    let ngo = env.ngo.insecure_clone();
    send(&mut env.svm, &[ix], &ngo, &[]).unwrap();
    (kp, ata)
}

fn setup(voucher_mode: bool, fund_amount: u64) -> Env {
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../test-deploy/reliefvault.so"));
    svm.add_program(reliefvault::id(), bytes).unwrap();
    set_time(&mut svm, START);

    let ngo = Keypair::new();
    let donor = Keypair::new();
    svm.airdrop(&ngo.pubkey(), 10_000_000_000).unwrap();
    svm.airdrop(&donor.pubkey(), 1_000_000_000).unwrap();

    // Test stablecoin standing in for USDC.
    let mint_kp = Keypair::new();
    let mint = mint_kp.pubkey();
    let rent = svm.minimum_balance_for_rent_exemption(Mint::LEN);
    let create_mint = anchor_lang::solana_program::system_instruction::create_account(
        &ngo.pubkey(), &mint, rent, Mint::LEN as u64, &TOKEN_PROGRAM_ID,
    );
    let init_mint = token_ix::initialize_mint2(&TOKEN_PROGRAM_ID, &mint, &ngo.pubkey(), None, DECIMALS).unwrap();
    send(&mut svm, &[create_mint, init_mint], &ngo, &[&mint_kp]).unwrap();

    // Donor gets tokens.
    let donor_ata = get_associated_token_address(&donor.pubkey(), &mint);
    let mk_ata = create_associated_token_account(&ngo.pubkey(), &donor.pubkey(), &mint, &TOKEN_PROGRAM_ID);
    let mint_to = token_ix::mint_to(&TOKEN_PROGRAM_ID, &mint, &donor_ata, &ngo.pubkey(), &[], 1_000_000 * USDC).unwrap();
    send(&mut svm, &[mk_ata, mint_to], &ngo, &[]).unwrap();

    let seed: u64 = 1;
    let aid_program = Pubkey::find_program_address(
        &[b"program", ngo.pubkey().as_ref(), &seed.to_le_bytes()],
        &reliefvault::id(),
    ).0;
    let vault = get_associated_token_address(&aid_program, &mint);

    let ix = Instruction::new_with_bytes(
        reliefvault::id(),
        &reliefvault::instruction::CreateProgram {
            program_seed: seed,
            entitlement_per_cycle: ENTITLEMENT,
            cycle_length_secs: CYCLE,
            end_ts: START + 4 * CYCLE,
            grace_secs: GRACE,
            voucher_mode,
            refund_to: donor.pubkey(),
        }
        .data(),
        reliefvault::accounts::CreateProgram {
            authority: ngo.pubkey(),
            aid_program,
            mint,
            vault,
            token_program: TOKEN_PROGRAM_ID,
            associated_token_program: ATA_PROGRAM_ID,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(&mut svm, &[ix], &ngo, &[]).unwrap();

    let mut env = Env { svm, ngo, donor, mint, aid_program, vault };
    if fund_amount > 0 {
        let donor = env.donor.insecure_clone();
        let ix = fund_ix(&env, &donor, fund_amount);
        send(&mut env.svm, &[ix], &donor, &[]).unwrap();
    }
    env
}

fn fund_ix(env: &Env, funder: &Keypair, amount: u64) -> Instruction {
    Instruction::new_with_bytes(
        reliefvault::id(),
        &reliefvault::instruction::Fund { amount }.data(),
        reliefvault::accounts::Fund {
            funder: funder.pubkey(),
            aid_program: env.aid_program,
            mint: env.mint,
            funder_token: get_associated_token_address(&funder.pubkey(), &env.mint),
            vault: env.vault,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
    )
}

fn enrol(env: &mut Env, signer: &Keypair, wallet: &Pubkey) -> Result<(), String> {
    let ix = Instruction::new_with_bytes(
        reliefvault::id(),
        &reliefvault::instruction::EnrolRecipient { wallet: *wallet }.data(),
        reliefvault::accounts::EnrolRecipient {
            authority: signer.pubkey(),
            aid_program: env.aid_program,
            recipient: recipient_pda(&env.aid_program, wallet),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(&mut env.svm, &[ix], signer, &[])
}

fn approve(env: &mut Env, signer: &Keypair, wallet: &Pubkey) -> Result<(), String> {
    let ix = Instruction::new_with_bytes(
        reliefvault::id(),
        &reliefvault::instruction::ApproveVendor { wallet: *wallet }.data(),
        reliefvault::accounts::ApproveVendor {
            authority: signer.pubkey(),
            aid_program: env.aid_program,
            vendor: vendor_pda(&env.aid_program, wallet),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(&mut env.svm, &[ix], signer, &[])
}

/// The fee payer is the NGO (sponsor); the recipient only signs.
fn claim(env: &mut Env, wallet: &Keypair, cycle: i64, cash_ata: Option<Pubkey>) -> Result<(), String> {
    let ix = Instruction::new_with_bytes(
        reliefvault::id(),
        &reliefvault::instruction::Claim { cycle }.data(),
        reliefvault::accounts::Claim {
            wallet: wallet.pubkey(),
            aid_program: env.aid_program,
            recipient: recipient_pda(&env.aid_program, &wallet.pubkey()),
            mint: env.mint,
            vault: env.vault,
            recipient_token: cash_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
    );
    let sponsor = env.ngo.insecure_clone();
    send(&mut env.svm, &[ix], &sponsor, &[wallet])
}

fn redeem(env: &mut Env, wallet: &Keypair, vendor_wallet: &Pubkey, vendor_ata: &Pubkey, amount: u64) -> Result<(), String> {
    let ix = Instruction::new_with_bytes(
        reliefvault::id(),
        &reliefvault::instruction::Redeem { amount }.data(),
        reliefvault::accounts::Redeem {
            wallet: wallet.pubkey(),
            aid_program: env.aid_program,
            recipient: recipient_pda(&env.aid_program, &wallet.pubkey()),
            vendor: vendor_pda(&env.aid_program, vendor_wallet),
            mint: env.mint,
            vault: env.vault,
            vendor_token: *vendor_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
    );
    let sponsor = env.ngo.insecure_clone();
    send(&mut env.svm, &[ix], &sponsor, &[wallet])
}

fn withdraw(env: &mut Env, caller: &Keypair, refund_token: &Pubkey) -> Result<(), String> {
    let ix = Instruction::new_with_bytes(
        reliefvault::id(),
        &reliefvault::instruction::WithdrawRemaining {}.data(),
        reliefvault::accounts::WithdrawRemaining {
            aid_program: env.aid_program,
            mint: env.mint,
            vault: env.vault,
            refund_token: *refund_token,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
    );
    send(&mut env.svm, &[ix], caller, &[])
}

// ---------------- tests ----------------

#[test]
fn t1_happy_path_cash_mode() {
    let mut env = setup(false, 1_000 * USDC);
    let (alice, alice_ata) = new_wallet(&mut env);
    let ngo = env.ngo.insecure_clone();
    enrol(&mut env, &ngo, &alice.pubkey()).unwrap();

    claim(&mut env, &alice, 0, Some(alice_ata)).unwrap();
    assert_eq!(token_balance(&env.svm, &alice_ata), ENTITLEMENT);
    assert_eq!(token_balance(&env.svm, &env.vault), 1_000 * USDC - ENTITLEMENT);
    let p: AidProgram = fetch(&env.svm, &env.aid_program);
    assert_eq!(p.total_claimed, ENTITLEMENT);
    assert_eq!(p.total_funded, 1_000 * USDC);
}

#[test]
fn t1_happy_path_voucher_mode() {
    let mut env = setup(true, 1_000 * USDC);
    let (alice, _) = new_wallet(&mut env);
    let (pharmacy, pharmacy_ata) = new_wallet(&mut env);
    let ngo = env.ngo.insecure_clone();
    enrol(&mut env, &ngo, &alice.pubkey()).unwrap();
    approve(&mut env, &ngo, &pharmacy.pubkey()).unwrap();

    claim(&mut env, &alice, 0, None).unwrap();
    // Voucher: nothing leaves the vault at claim time.
    assert_eq!(token_balance(&env.svm, &env.vault), 1_000 * USDC);
    let r: Recipient = fetch(&env.svm, &recipient_pda(&env.aid_program, &alice.pubkey()));
    assert_eq!(r.voucher_balance, ENTITLEMENT);

    redeem(&mut env, &alice, &pharmacy.pubkey(), &pharmacy_ata, 20 * USDC).unwrap();
    assert_eq!(token_balance(&env.svm, &pharmacy_ata), 20 * USDC);
    let r: Recipient = fetch(&env.svm, &recipient_pda(&env.aid_program, &alice.pubkey()));
    assert_eq!(r.voucher_balance, 30 * USDC);

    // Cannot redeem more than the remaining voucher.
    expect_err(redeem(&mut env, &alice, &pharmacy.pubkey(), &pharmacy_ata, 31 * USDC), "InsufficientVoucher");
}

#[test]
fn t2_double_claim_rejected_next_cycle_ok() {
    let mut env = setup(false, 1_000 * USDC);
    let (alice, alice_ata) = new_wallet(&mut env);
    let ngo = env.ngo.insecure_clone();
    enrol(&mut env, &ngo, &alice.pubkey()).unwrap();

    claim(&mut env, &alice, 0, Some(alice_ata)).unwrap();
    expect_err(claim(&mut env, &alice, 0, Some(alice_ata)), "AlreadyClaimedThisCycle");
    // Can't claim a future cycle early either.
    expect_err(claim(&mut env, &alice, 1, Some(alice_ata)), "CycleNotClaimable");

    set_time(&mut env.svm, START + CYCLE + 10);
    claim(&mut env, &alice, 1, Some(alice_ata)).unwrap();
    assert_eq!(token_balance(&env.svm, &alice_ata), 2 * ENTITLEMENT);
}

#[test]
fn t3_grace_catch_up_then_rejected_after_grace() {
    let mut env = setup(false, 1_000 * USDC);
    let (alice, alice_ata) = new_wallet(&mut env);
    let (bob, bob_ata) = new_wallet(&mut env);
    let ngo = env.ngo.insecure_clone();
    enrol(&mut env, &ngo, &alice.pubkey()).unwrap();
    enrol(&mut env, &ngo, &bob.pubkey()).unwrap();

    // Alice missed cycle 0; one day into cycle 1 she is still inside grace.
    set_time(&mut env.svm, START + CYCLE + 24 * 3600);
    claim(&mut env, &alice, 0, Some(alice_ata)).unwrap();
    // And she can still claim the current cycle.
    claim(&mut env, &alice, 1, Some(alice_ata)).unwrap();
    assert_eq!(token_balance(&env.svm, &alice_ata), 2 * ENTITLEMENT);

    // Bob tries to catch up cycle 0 after grace has passed.
    set_time(&mut env.svm, START + CYCLE + GRACE + 1);
    expect_err(claim(&mut env, &bob, 0, Some(bob_ata)), "CycleNotClaimable");
}

#[test]
fn t4_unapproved_and_revoked_vendor_rejected() {
    let mut env = setup(true, 1_000 * USDC);
    let (alice, _) = new_wallet(&mut env);
    let (shop, shop_ata) = new_wallet(&mut env);
    let (pharmacy, pharmacy_ata) = new_wallet(&mut env);
    let ngo = env.ngo.insecure_clone();
    enrol(&mut env, &ngo, &alice.pubkey()).unwrap();
    approve(&mut env, &ngo, &pharmacy.pubkey()).unwrap();
    claim(&mut env, &alice, 0, None).unwrap();

    // The shop has no Vendor account at all: the PDA doesn't exist.
    expect_err(redeem(&mut env, &alice, &shop.pubkey(), &shop_ata, USDC), "AccountNotInitialized");

    // A revoked vendor is rejected.
    let ix = Instruction::new_with_bytes(
        reliefvault::id(),
        &reliefvault::instruction::SetVendorApproved { approved: false }.data(),
        reliefvault::accounts::SetVendorApproved {
            authority: ngo.pubkey(),
            aid_program: env.aid_program,
            vendor: vendor_pda(&env.aid_program, &pharmacy.pubkey()),
        }
        .to_account_metas(None),
    );
    send(&mut env.svm, &[ix], &ngo, &[]).unwrap();
    expect_err(redeem(&mut env, &alice, &pharmacy.pubkey(), &pharmacy_ata, USDC), "VendorNotApproved");

    // Paying an approved vendor's PDA but routing tokens to someone else's account is rejected.
    approve(&mut env, &ngo, &shop.pubkey()).unwrap();
    expect_err(redeem(&mut env, &alice, &shop.pubkey(), &pharmacy_ata, USDC), "WrongVendorAccount");
    assert_eq!(token_balance(&env.svm, &shop_ata), 0);
}

#[test]
fn t5_redeem_after_voucher_window_rejected() {
    let mut env = setup(true, 1_000 * USDC);
    let (alice, _) = new_wallet(&mut env);
    let (pharmacy, pharmacy_ata) = new_wallet(&mut env);
    let ngo = env.ngo.insecure_clone();
    enrol(&mut env, &ngo, &alice.pubkey()).unwrap();
    approve(&mut env, &ngo, &pharmacy.pubkey()).unwrap();
    claim(&mut env, &alice, 0, None).unwrap();

    // Still fine inside grace.
    set_time(&mut env.svm, START + CYCLE + GRACE - 1);
    redeem(&mut env, &alice, &pharmacy.pubkey(), &pharmacy_ata, USDC).unwrap();
    // Lapsed after grace; the unspent voucher stays in the vault.
    set_time(&mut env.svm, START + CYCLE + GRACE);
    expect_err(redeem(&mut env, &alice, &pharmacy.pubkey(), &pharmacy_ata, USDC), "VoucherExpired");
    assert_eq!(token_balance(&env.svm, &env.vault), 1_000 * USDC - USDC);
}

#[test]
fn t6_withdraw_only_after_end_and_only_to_refund_to() {
    let mut env = setup(false, 1_000 * USDC);
    let donor_ata = get_associated_token_address(&env.donor.pubkey(), &env.mint);
    let ngo = env.ngo.insecure_clone();
    let ngo_ata = get_associated_token_address(&ngo.pubkey(), &env.mint);
    let mk = create_associated_token_account(&ngo.pubkey(), &ngo.pubkey(), &env.mint, &TOKEN_PROGRAM_ID);
    send(&mut env.svm, &[mk], &ngo, &[]).unwrap();

    expect_err(withdraw(&mut env, &ngo, &donor_ata), "ProgramStillActive");

    let end = START + 4 * CYCLE;
    set_time(&mut env.svm, end + GRACE - 1);
    expect_err(withdraw(&mut env, &ngo, &donor_ata), "ProgramStillActive");

    set_time(&mut env.svm, end + GRACE);
    // The NGO cannot route the refund to itself.
    expect_err(withdraw(&mut env, &ngo, &ngo_ata), "WrongRefundAccount");

    let before = token_balance(&env.svm, &donor_ata);
    withdraw(&mut env, &ngo, &donor_ata).unwrap();
    assert_eq!(token_balance(&env.svm, &donor_ata) - before, 1_000 * USDC);
    assert_eq!(token_balance(&env.svm, &env.vault), 0);
    let p: AidProgram = fetch(&env.svm, &env.aid_program);
    assert!(p.closed);
    assert_eq!(p.total_refunded, 1_000 * USDC);
}

#[test]
fn t6b_close_early_refunds_donor_and_blocks_claims() {
    let mut env = setup(false, 1_000 * USDC);
    let (alice, alice_ata) = new_wallet(&mut env);
    let ngo = env.ngo.insecure_clone();
    enrol(&mut env, &ngo, &alice.pubkey()).unwrap();
    let ix = Instruction::new_with_bytes(
        reliefvault::id(),
        &reliefvault::instruction::CloseProgram {}.data(),
        reliefvault::accounts::CloseProgram { authority: ngo.pubkey(), aid_program: env.aid_program }
            .to_account_metas(None),
    );
    send(&mut env.svm, &[ix], &ngo, &[]).unwrap();
    expect_err(claim(&mut env, &alice, 0, Some(alice_ata)), "ProgramClosed");
    let donor_ata = get_associated_token_address(&env.donor.pubkey(), &env.mint);
    withdraw(&mut env, &ngo, &donor_ata).unwrap();
    assert_eq!(token_balance(&env.svm, &env.vault), 0);
}

#[test]
fn t7_non_authority_cannot_enrol_approve_or_close() {
    let mut env = setup(true, 1_000 * USDC);
    let (mallory, _) = new_wallet(&mut env);
    expect_err(enrol(&mut env, &mallory, &mallory.pubkey()), "Unauthorized");
    expect_err(approve(&mut env, &mallory, &mallory.pubkey()), "Unauthorized");
    let ix = Instruction::new_with_bytes(
        reliefvault::id(),
        &reliefvault::instruction::CloseProgram {}.data(),
        reliefvault::accounts::CloseProgram { authority: mallory.pubkey(), aid_program: env.aid_program }
            .to_account_metas(None),
    );
    expect_err(send(&mut env.svm, &[ix], &mallory, &[]), "Unauthorized");
    // A non-enrolled wallet cannot claim.
    expect_err(claim(&mut env, &mallory, 0, None), "AccountNotInitialized");
}

#[test]
fn t8_vendor_counters_match_redemptions() {
    let mut env = setup(true, 1_000 * USDC);
    let (alice, _) = new_wallet(&mut env);
    let (bob, _) = new_wallet(&mut env);
    let (pharmacy, pharmacy_ata) = new_wallet(&mut env);
    let ngo = env.ngo.insecure_clone();
    enrol(&mut env, &ngo, &alice.pubkey()).unwrap();
    enrol(&mut env, &ngo, &bob.pubkey()).unwrap();
    approve(&mut env, &ngo, &pharmacy.pubkey()).unwrap();
    claim(&mut env, &alice, 0, None).unwrap();
    claim(&mut env, &bob, 0, None).unwrap();

    let amounts = [(&alice, 10 * USDC), (&bob, 25 * USDC), (&alice, 15 * USDC)];
    for (who, amt) in amounts {
        redeem(&mut env, who, &pharmacy.pubkey(), &pharmacy_ata, amt).unwrap();
    }
    let total: u64 = amounts.iter().map(|(_, a)| a).sum();
    let v: Vendor = fetch(&env.svm, &vendor_pda(&env.aid_program, &pharmacy.pubkey()));
    assert_eq!(v.redemption_count, 3);
    assert_eq!(v.total_redeemed, total);
    assert_eq!(token_balance(&env.svm, &pharmacy_ata), total);
    let p: AidProgram = fetch(&env.svm, &env.aid_program);
    assert_eq!(p.total_redeemed, total);
    assert_eq!(token_balance(&env.svm, &env.vault), 1_000 * USDC - total);
}

#[test]
fn wrong_mint_fund_rejected() {
    let mut env = setup(false, 0);
    // A second mint the program was not created with.
    let ngo = env.ngo.insecure_clone();
    let other = Keypair::new();
    let rent = env.svm.minimum_balance_for_rent_exemption(Mint::LEN);
    let create = anchor_lang::solana_program::system_instruction::create_account(
        &ngo.pubkey(), &other.pubkey(), rent, Mint::LEN as u64, &TOKEN_PROGRAM_ID,
    );
    let init = token_ix::initialize_mint2(&TOKEN_PROGRAM_ID, &other.pubkey(), &ngo.pubkey(), None, DECIMALS).unwrap();
    send(&mut env.svm, &[create, init], &ngo, &[&other]).unwrap();
    let other_ata = get_associated_token_address(&ngo.pubkey(), &other.pubkey());
    let mk = create_associated_token_account(&ngo.pubkey(), &ngo.pubkey(), &other.pubkey(), &TOKEN_PROGRAM_ID);
    let mint_to = token_ix::mint_to(&TOKEN_PROGRAM_ID, &other.pubkey(), &other_ata, &ngo.pubkey(), &[], USDC).unwrap();
    send(&mut env.svm, &[mk, mint_to], &ngo, &[]).unwrap();
    let ix = Instruction::new_with_bytes(
        reliefvault::id(),
        &reliefvault::instruction::Fund { amount: USDC }.data(),
        reliefvault::accounts::Fund {
            funder: ngo.pubkey(),
            aid_program: env.aid_program,
            mint: other.pubkey(),
            funder_token: get_associated_token_address(&ngo.pubkey(), &other.pubkey()),
            vault: env.vault,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
    );
    expect_err(send(&mut env.svm, &[ix], &ngo, &[]), "WrongMint");
}

#[test]
fn t9_vouchers_cannot_exceed_vault() {
    // Vault holds 60, entitlement is 50: only one voucher can be backed.
    let mut env = setup(true, 60 * USDC);
    let (alice, _) = new_wallet(&mut env);
    let (bob, _) = new_wallet(&mut env);
    let (pharmacy, pharmacy_ata) = new_wallet(&mut env);
    let ngo = env.ngo.insecure_clone();
    enrol(&mut env, &ngo, &alice.pubkey()).unwrap();
    enrol(&mut env, &ngo, &bob.pubkey()).unwrap();
    approve(&mut env, &ngo, &pharmacy.pubkey()).unwrap();

    claim(&mut env, &alice, 0, None).unwrap();
    expect_err(claim(&mut env, &bob, 0, None), "VaultInsufficient");
    let p: AidProgram = fetch(&env.svm, &env.aid_program);
    assert_eq!(p.outstanding_vouchers, ENTITLEMENT);

    // Alice spends 40; 10 of her voucher is still reserved.
    redeem(&mut env, &alice, &pharmacy.pubkey(), &pharmacy_ata, 40 * USDC).unwrap();
    let p: AidProgram = fetch(&env.svm, &env.aid_program);
    assert_eq!(p.outstanding_vouchers, 10 * USDC);

    // Next cycle: Alice's leftover lapses and is released, but 20 left can't back a new 50 voucher.
    set_time(&mut env.svm, START + CYCLE + 10);
    expect_err(claim(&mut env, &alice, 1, None), "VaultInsufficient");

    // A top-up makes it claimable again, and the old leftover is no longer counted.
    let donor = env.donor.insecure_clone();
    let ix = fund_ix(&env, &donor, 30 * USDC);
    send(&mut env.svm, &[ix], &donor, &[]).unwrap();
    claim(&mut env, &alice, 1, None).unwrap();
    let p: AidProgram = fetch(&env.svm, &env.aid_program);
    assert_eq!(p.outstanding_vouchers, ENTITLEMENT);
}
