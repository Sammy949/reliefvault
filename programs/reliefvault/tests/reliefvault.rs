//! LiteSVM tests for ReliefVault. Each test maps to an invariant in the plan.

use {
    anchor_lang::{
        prelude::{Clock, Pubkey},
        solana_program::{instruction::Instruction, system_program},
        AccountDeserialize, AnchorDeserialize, Discriminator, InstructionData, ToAccountMetas,
    },
    base64::{engine::general_purpose::STANDARD as B64, Engine},
    litesvm::LiteSVM,
    reliefvault::{AidProgram, Cycle, CycleStatus, Recipient, RoleKind, Vendor, VendorStatus},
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
const END: i64 = START + 4 * CYCLE;

/// One org with four distinct keys: admin, programme manager, finance, field officer.
/// The sponsor pays every fee and rent, so role keys hold no SOL.
struct Env {
    svm: LiteSVM,
    sponsor: Keypair,
    admin: Keypair,
    pm: Keypair,
    fin: Keypair,
    officer: Keypair,
    donor: Keypair,
    org: Pubkey,
    mint: Pubkey,
    aid_program: Pubkey,
    vault: Pubkey,
}

fn send_logs(svm: &mut LiteSVM, ixs: &[Instruction], payer: &Keypair, signers: &[&Keypair]) -> Result<Vec<String>, String> {
    svm.expire_blockhash();
    let blockhash = svm.latest_blockhash();
    let msg = Message::new_with_blockhash(ixs, Some(&payer.pubkey()), &blockhash);
    let mut all: Vec<&Keypair> = vec![payer];
    for k in signers {
        if !all.iter().any(|a| a.pubkey() == k.pubkey()) {
            all.push(k);
        }
    }
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &all).unwrap();
    svm.send_transaction(tx)
        .map(|m| m.logs)
        .map_err(|e| format!("{:?}\n{}", e.err, e.meta.logs.join("\n")))
}

fn send(svm: &mut LiteSVM, ixs: &[Instruction], payer: &Keypair, signers: &[&Keypair]) -> Result<(), String> {
    send_logs(svm, ixs, payer, signers).map(|_| ())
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

fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &reliefvault::id()).0
}
fn role_pda(org: &Pubkey, key: &Pubkey) -> Pubkey { pda(&[b"role", org.as_ref(), key.as_ref()]) }
fn cycle_pda(aid: &Pubkey, index: u32) -> Pubkey { pda(&[b"cycle", aid.as_ref(), &index.to_le_bytes()]) }
fn recipient_pda(aid: &Pubkey, wallet: &Pubkey) -> Pubkey { pda(&[b"recipient", aid.as_ref(), wallet.as_ref()]) }
fn vendor_pda(aid: &Pubkey, wallet: &Pubkey) -> Pubkey { pda(&[b"vendor", aid.as_ref(), wallet.as_ref()]) }

fn ix<D: InstructionData, A: ToAccountMetas>(data: D, accounts: A) -> Instruction {
    Instruction::new_with_bytes(reliefvault::id(), &data.data(), accounts.to_account_metas(None))
}

impl Env {
    /// Send with the sponsor paying; `signer` is the acting key.
    fn act(&mut self, i: Instruction, signer: &Keypair) -> Result<(), String> {
        let sponsor = self.sponsor.insecure_clone();
        send(&mut self.svm, &[i], &sponsor, &[signer])
    }

    fn set_role(&mut self, key: &Pubkey, kind: RoleKind) -> Result<(), String> {
        let admin = self.admin.insecure_clone();
        let i = ix(
            reliefvault::instruction::SetRole { key: *key, kind },
            reliefvault::accounts::SetRole {
                payer: self.sponsor.pubkey(),
                admin: admin.pubkey(),
                org: self.org,
                role: role_pda(&self.org, key),
                system_program: system_program::ID,
            },
        );
        self.act(i, &admin)
    }

    fn revoke_role(&mut self, key: &Pubkey) -> Result<(), String> {
        let admin = self.admin.insecure_clone();
        let i = ix(
            reliefvault::instruction::RevokeRole { key: *key },
            reliefvault::accounts::RevokeRole { admin: admin.pubkey(), org: self.org, role: role_pda(&self.org, key) },
        );
        self.act(i, &admin)
    }

    fn fund(&mut self, funder: &Keypair, amount: u64) -> Result<(), String> {
        let i = ix(
            reliefvault::instruction::Fund { amount },
            reliefvault::accounts::Fund {
                funder: funder.pubkey(),
                aid_program: self.aid_program,
                mint: self.mint,
                funder_token: get_associated_token_address(&funder.pubkey(), &self.mint),
                vault: self.vault,
                token_program: TOKEN_PROGRAM_ID,
            },
        );
        self.act(i, funder)
    }

    fn plan_as(&mut self, signer: &Keypair, index: u32, entitlement: u64, opens: i64, closes: i64) -> Result<(), String> {
        let i = ix(
            reliefvault::instruction::PlanCycle { index, entitlement, opens_ts: opens, closes_ts: closes },
            reliefvault::accounts::PlanCycle {
                payer: self.sponsor.pubkey(),
                manager: signer.pubkey(),
                role: role_pda(&self.org, &signer.pubkey()),
                aid_program: self.aid_program,
                cycle: cycle_pda(&self.aid_program, index),
                mint: self.mint,
                vault: self.vault,
                token_program: TOKEN_PROGRAM_ID,
                system_program: system_program::ID,
            },
        );
        self.act(i, signer)
    }

    fn approve_cycle_as(&mut self, signer: &Keypair, index: u32) -> Result<(), String> {
        let i = ix(
            reliefvault::instruction::ApproveCycle { index },
            reliefvault::accounts::ApproveCycle {
                approver: signer.pubkey(),
                role: role_pda(&self.org, &signer.pubkey()),
                aid_program: self.aid_program,
                cycle: cycle_pda(&self.aid_program, index),
            },
        );
        self.act(i, signer)
    }

    fn close_cycle(&mut self, index: u32) -> Result<(), String> {
        let sponsor = self.sponsor.insecure_clone();
        let i = ix(
            reliefvault::instruction::CloseCycle { index },
            reliefvault::accounts::CloseCycle { aid_program: self.aid_program, cycle: cycle_pda(&self.aid_program, index) },
        );
        send(&mut self.svm, &[i], &sponsor, &[])
    }

    /// Cycle `index` covering [START + index*CYCLE, START + (index+1)*CYCLE), planned by PM, approved by Finance.
    fn open_cycle(&mut self, index: u32) {
        let (pm, fin) = (self.pm.insecure_clone(), self.fin.insecure_clone());
        let opens = START + i64::from(index) * CYCLE;
        self.plan_as(&pm, index, ENTITLEMENT, opens, opens + CYCLE).unwrap();
        self.approve_cycle_as(&fin, index).unwrap();
    }

    fn propose_as(&mut self, signer: &Keypair, wallet: &Pubkey) -> Result<(), String> {
        let i = ix(
            reliefvault::instruction::ProposeVendor { wallet: *wallet },
            reliefvault::accounts::ProposeVendor {
                payer: self.sponsor.pubkey(),
                manager: signer.pubkey(),
                role: role_pda(&self.org, &signer.pubkey()),
                aid_program: self.aid_program,
                vendor: vendor_pda(&self.aid_program, wallet),
                system_program: system_program::ID,
            },
        );
        self.act(i, signer)
    }

    fn approve_vendor_as(&mut self, signer: &Keypair, wallet: &Pubkey) -> Result<(), String> {
        let i = ix(
            reliefvault::instruction::ApproveVendor {},
            reliefvault::accounts::ApproveVendor {
                approver: signer.pubkey(),
                role: role_pda(&self.org, &signer.pubkey()),
                aid_program: self.aid_program,
                vendor: vendor_pda(&self.aid_program, wallet),
            },
        );
        self.act(i, signer)
    }

    fn revoke_vendor_as(&mut self, signer: &Keypair, wallet: &Pubkey) -> Result<(), String> {
        let i = ix(
            reliefvault::instruction::RevokeVendor {},
            reliefvault::accounts::RevokeVendor {
                signer: signer.pubkey(),
                role: role_pda(&self.org, &signer.pubkey()),
                aid_program: self.aid_program,
                vendor: vendor_pda(&self.aid_program, wallet),
            },
        );
        self.act(i, signer)
    }

    /// PM proposes, Finance approves.
    fn add_vendor(&mut self, wallet: &Pubkey) {
        let (pm, fin) = (self.pm.insecure_clone(), self.fin.insecure_clone());
        self.propose_as(&pm, wallet).unwrap();
        self.approve_vendor_as(&fin, wallet).unwrap();
    }

    fn enrol_as(&mut self, signer: &Keypair, wallet: &Pubkey) -> Result<(), String> {
        let i = ix(
            reliefvault::instruction::EnrolRecipient { wallet: *wallet },
            reliefvault::accounts::EnrolRecipient {
                payer: self.sponsor.pubkey(),
                officer: signer.pubkey(),
                role: role_pda(&self.org, &signer.pubkey()),
                aid_program: self.aid_program,
                recipient: recipient_pda(&self.aid_program, wallet),
                system_program: system_program::ID,
            },
        );
        self.act(i, signer)
    }

    fn enrol(&mut self, wallet: &Pubkey) {
        let officer = self.officer.insecure_clone();
        self.enrol_as(&officer, wallet).unwrap();
    }

    fn set_active(&mut self, wallet: &Pubkey, active: bool, voucher_cycle: Option<u32>) -> Result<(), String> {
        let officer = self.officer.insecure_clone();
        let i = ix(
            reliefvault::instruction::SetRecipientActive { active },
            reliefvault::accounts::SetRecipientActive {
                officer: officer.pubkey(),
                role: role_pda(&self.org, &officer.pubkey()),
                aid_program: self.aid_program,
                recipient: recipient_pda(&self.aid_program, wallet),
                voucher_cycle: voucher_cycle.map(|c| cycle_pda(&self.aid_program, c)),
            },
        );
        self.act(i, &officer)
    }

    fn claim_ix(&self, wallet: &Keypair, cycle: u32, cash_ata: Option<Pubkey>) -> Instruction {
        // Pass the previous voucher's cycle whenever there is one, as the app does.
        let prev = self
            .svm
            .get_account(&recipient_pda(&self.aid_program, &wallet.pubkey()))
            .map(|a| Recipient::try_deserialize(&mut a.data.as_slice()).unwrap())
            .filter(|r| r.voucher_balance > 0)
            .map(|r| cycle_pda(&self.aid_program, r.voucher_cycle as u32));
        ix(
            reliefvault::instruction::Claim { cycle_index: cycle },
            reliefvault::accounts::Claim {
                wallet: wallet.pubkey(),
                aid_program: self.aid_program,
                cycle: cycle_pda(&self.aid_program, cycle),
                recipient: recipient_pda(&self.aid_program, &wallet.pubkey()),
                voucher_cycle: prev,
                mint: self.mint,
                vault: self.vault,
                recipient_token: cash_ata,
                token_program: TOKEN_PROGRAM_ID,
            },
        )
    }

    /// The sponsor pays fees; the recipient only signs.
    fn claim(&mut self, wallet: &Keypair, cycle: u32, cash_ata: Option<Pubkey>) -> Result<(), String> {
        let i = self.claim_ix(wallet, cycle, cash_ata);
        self.act(i, wallet)
    }

    fn redeem_ix(&self, wallet: &Keypair, cycle: u32, vendor_wallet: &Pubkey, vendor_ata: &Pubkey, amount: u64) -> Instruction {
        ix(
            reliefvault::instruction::Redeem { cycle_index: cycle, amount },
            reliefvault::accounts::Redeem {
                wallet: wallet.pubkey(),
                aid_program: self.aid_program,
                cycle: cycle_pda(&self.aid_program, cycle),
                recipient: recipient_pda(&self.aid_program, &wallet.pubkey()),
                vendor: vendor_pda(&self.aid_program, vendor_wallet),
                mint: self.mint,
                vault: self.vault,
                vendor_token: *vendor_ata,
                token_program: TOKEN_PROGRAM_ID,
            },
        )
    }

    fn redeem(&mut self, wallet: &Keypair, cycle: u32, vendor_wallet: &Pubkey, vendor_ata: &Pubkey, amount: u64) -> Result<(), String> {
        let i = self.redeem_ix(wallet, cycle, vendor_wallet, vendor_ata, amount);
        self.act(i, wallet)
    }

    fn close_program_as(&mut self, signer: &Keypair) -> Result<(), String> {
        let i = ix(
            reliefvault::instruction::CloseProgram {},
            reliefvault::accounts::CloseProgram {
                approver: signer.pubkey(),
                role: role_pda(&self.org, &signer.pubkey()),
                aid_program: self.aid_program,
            },
        );
        self.act(i, signer)
    }

    fn withdraw(&mut self, refund_token: &Pubkey) -> Result<(), String> {
        let sponsor = self.sponsor.insecure_clone();
        let i = ix(
            reliefvault::instruction::WithdrawRemaining {},
            reliefvault::accounts::WithdrawRemaining {
                aid_program: self.aid_program,
                mint: self.mint,
                vault: self.vault,
                refund_token: *refund_token,
                token_program: TOKEN_PROGRAM_ID,
            },
        );
        send(&mut self.svm, &[i], &sponsor, &[])
    }

    /// A new keypair with an ATA for the mint. Holds no SOL: the sponsor pays.
    fn new_wallet(&mut self) -> (Keypair, Pubkey) {
        let kp = Keypair::new();
        let ata = get_associated_token_address(&kp.pubkey(), &self.mint);
        let i = create_associated_token_account(&self.sponsor.pubkey(), &kp.pubkey(), &self.mint, &TOKEN_PROGRAM_ID);
        let sponsor = self.sponsor.insecure_clone();
        send(&mut self.svm, &[i], &sponsor, &[]).unwrap();
        (kp, ata)
    }

    fn cycle(&self, index: u32) -> Cycle { fetch(&self.svm, &cycle_pda(&self.aid_program, index)) }
    fn program(&self) -> AidProgram { fetch(&self.svm, &self.aid_program) }
}

fn setup(voucher_mode: bool, fund_amount: u64) -> Env {
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../test-deploy/reliefvault.so"));
    svm.add_program(reliefvault::id(), bytes).unwrap();
    set_time(&mut svm, START);

    let sponsor = Keypair::new();
    svm.airdrop(&sponsor.pubkey(), 100_000_000_000).unwrap();
    let (admin, pm, fin, officer, donor) = (Keypair::new(), Keypair::new(), Keypair::new(), Keypair::new(), Keypair::new());

    // Test stablecoin standing in for USDC.
    let mint_kp = Keypair::new();
    let mint = mint_kp.pubkey();
    let rent = svm.minimum_balance_for_rent_exemption(Mint::LEN);
    let create_mint = anchor_lang::solana_program::system_instruction::create_account(
        &sponsor.pubkey(), &mint, rent, Mint::LEN as u64, &TOKEN_PROGRAM_ID,
    );
    let init_mint = token_ix::initialize_mint2(&TOKEN_PROGRAM_ID, &mint, &sponsor.pubkey(), None, DECIMALS).unwrap();
    send(&mut svm, &[create_mint, init_mint], &sponsor, &[&mint_kp]).unwrap();

    let donor_ata = get_associated_token_address(&donor.pubkey(), &mint);
    let mk_ata = create_associated_token_account(&sponsor.pubkey(), &donor.pubkey(), &mint, &TOKEN_PROGRAM_ID);
    let mint_to = token_ix::mint_to(&TOKEN_PROGRAM_ID, &mint, &donor_ata, &sponsor.pubkey(), &[], 1_000_000 * USDC).unwrap();
    send(&mut svm, &[mk_ata, mint_to], &sponsor, &[]).unwrap();

    let org = pda(&[b"org", admin.pubkey().as_ref()]);
    let i = ix(
        reliefvault::instruction::InitOrg { name_hash: [7u8; 32] },
        reliefvault::accounts::InitOrg { payer: sponsor.pubkey(), admin: admin.pubkey(), org, system_program: system_program::ID },
    );
    send(&mut svm, &[i], &sponsor, &[&admin]).unwrap();

    let seed: u64 = 1;
    let aid_program = pda(&[b"program", org.as_ref(), &seed.to_le_bytes()]);
    let vault = get_associated_token_address(&aid_program, &mint);
    let mut env = Env { svm, sponsor, admin, pm, fin, officer, donor, org, mint, aid_program, vault };

    let (pm_k, fin_k, off_k) = (env.pm.pubkey(), env.fin.pubkey(), env.officer.pubkey());
    env.set_role(&pm_k, RoleKind::ProgrammeManager).unwrap();
    env.set_role(&fin_k, RoleKind::Finance).unwrap();
    env.set_role(&off_k, RoleKind::FieldOfficer).unwrap();

    let pm = env.pm.insecure_clone();
    let i = ix(
        reliefvault::instruction::CreateProgram { program_seed: seed, end_ts: END, grace_secs: GRACE, voucher_mode, refund_to: env.donor.pubkey() },
        reliefvault::accounts::CreateProgram {
            payer: env.sponsor.pubkey(),
            manager: pm.pubkey(),
            org,
            role: role_pda(&org, &pm.pubkey()),
            aid_program,
            mint,
            vault,
            token_program: TOKEN_PROGRAM_ID,
            associated_token_program: ATA_PROGRAM_ID,
            system_program: system_program::ID,
        },
    );
    env.act(i, &pm).unwrap();

    if fund_amount > 0 {
        let donor = env.donor.insecure_clone();
        env.fund(&donor, fund_amount).unwrap();
    }
    env
}

// ---------------- v1 invariants, carried over ----------------

#[test]
fn t1_happy_path_cash_mode() {
    let mut env = setup(false, 1_000 * USDC);
    let (alice, alice_ata) = env.new_wallet();
    env.enrol(&alice.pubkey());
    env.open_cycle(0);

    env.claim(&alice, 0, Some(alice_ata)).unwrap();
    assert_eq!(token_balance(&env.svm, &alice_ata), ENTITLEMENT);
    assert_eq!(token_balance(&env.svm, &env.vault), 1_000 * USDC - ENTITLEMENT);
    let p = env.program();
    assert_eq!(p.total_claimed, ENTITLEMENT);
    assert_eq!(p.total_funded, 1_000 * USDC);
    assert_eq!(env.cycle(0).total_issued, ENTITLEMENT);
}

#[test]
fn t1_happy_path_voucher_mode() {
    let mut env = setup(true, 1_000 * USDC);
    let (alice, _) = env.new_wallet();
    let (pharmacy, pharmacy_ata) = env.new_wallet();
    env.enrol(&alice.pubkey());
    env.add_vendor(&pharmacy.pubkey());
    env.open_cycle(0);

    env.claim(&alice, 0, None).unwrap();
    // Voucher: nothing leaves the vault at claim time.
    assert_eq!(token_balance(&env.svm, &env.vault), 1_000 * USDC);
    let r: Recipient = fetch(&env.svm, &recipient_pda(&env.aid_program, &alice.pubkey()));
    assert_eq!(r.voucher_balance, ENTITLEMENT);

    env.redeem(&alice, 0, &pharmacy.pubkey(), &pharmacy_ata, 20 * USDC).unwrap();
    assert_eq!(token_balance(&env.svm, &pharmacy_ata), 20 * USDC);
    let r: Recipient = fetch(&env.svm, &recipient_pda(&env.aid_program, &alice.pubkey()));
    assert_eq!(r.voucher_balance, 30 * USDC);

    expect_err(env.redeem(&alice, 0, &pharmacy.pubkey(), &pharmacy_ata, 31 * USDC), "InsufficientVoucher");
}

#[test]
fn t2_double_claim_rejected_next_cycle_ok() {
    let mut env = setup(false, 1_000 * USDC);
    let (alice, alice_ata) = env.new_wallet();
    env.enrol(&alice.pubkey());
    env.open_cycle(0);
    env.open_cycle(1);

    env.claim(&alice, 0, Some(alice_ata)).unwrap();
    expect_err(env.claim(&alice, 0, Some(alice_ata)), "AlreadyClaimedThisCycle");
    // Can't claim a future cycle before it opens.
    expect_err(env.claim(&alice, 1, Some(alice_ata)), "CycleNotClaimable");

    set_time(&mut env.svm, START + CYCLE + 10);
    env.claim(&alice, 1, Some(alice_ata)).unwrap();
    assert_eq!(token_balance(&env.svm, &alice_ata), 2 * ENTITLEMENT);
}

#[test]
fn t3_grace_catch_up_then_rejected_after_grace() {
    let mut env = setup(false, 1_000 * USDC);
    let (alice, alice_ata) = env.new_wallet();
    let (bob, bob_ata) = env.new_wallet();
    env.enrol(&alice.pubkey());
    env.enrol(&bob.pubkey());
    env.open_cycle(0);
    env.open_cycle(1);

    // Alice missed cycle 0; one day into cycle 1 she is still inside its grace.
    set_time(&mut env.svm, START + CYCLE + 24 * 3600);
    env.claim(&alice, 0, Some(alice_ata)).unwrap();
    env.claim(&alice, 1, Some(alice_ata)).unwrap();
    assert_eq!(token_balance(&env.svm, &alice_ata), 2 * ENTITLEMENT);

    // Bob tries to catch up cycle 0 after grace has passed.
    set_time(&mut env.svm, START + CYCLE + GRACE + 1);
    expect_err(env.claim(&bob, 0, Some(bob_ata)), "CycleNotClaimable");
}

#[test]
fn t4_unapproved_and_revoked_vendor_rejected() {
    let mut env = setup(true, 1_000 * USDC);
    let (alice, _) = env.new_wallet();
    let (shop, shop_ata) = env.new_wallet();
    let (pharmacy, pharmacy_ata) = env.new_wallet();
    env.enrol(&alice.pubkey());
    env.add_vendor(&pharmacy.pubkey());
    env.open_cycle(0);
    env.claim(&alice, 0, None).unwrap();

    // The shop has no Vendor account at all: the PDA doesn't exist.
    expect_err(env.redeem(&alice, 0, &shop.pubkey(), &shop_ata, USDC), "AccountNotInitialized");

    // Proposed but not yet approved is rejected too.
    let pm = env.pm.insecure_clone();
    env.propose_as(&pm, &shop.pubkey()).unwrap();
    expect_err(env.redeem(&alice, 0, &shop.pubkey(), &shop_ata, USDC), "VendorNotApproved");

    // A revoked vendor is rejected.
    let fin = env.fin.insecure_clone();
    env.revoke_vendor_as(&fin, &pharmacy.pubkey()).unwrap();
    expect_err(env.redeem(&alice, 0, &pharmacy.pubkey(), &pharmacy_ata, USDC), "VendorNotApproved");
    let v: Vendor = fetch(&env.svm, &vendor_pda(&env.aid_program, &pharmacy.pubkey()));
    assert_eq!(v.status, VendorStatus::Revoked);

    // Paying an approved vendor's PDA but routing tokens to someone else's account is rejected.
    env.approve_vendor_as(&fin, &shop.pubkey()).unwrap();
    expect_err(env.redeem(&alice, 0, &shop.pubkey(), &pharmacy_ata, USDC), "WrongVendorAccount");
    assert_eq!(token_balance(&env.svm, &shop_ata), 0);
}

#[test]
fn t5_redeem_after_voucher_window_rejected() {
    let mut env = setup(true, 1_000 * USDC);
    let (alice, _) = env.new_wallet();
    let (pharmacy, pharmacy_ata) = env.new_wallet();
    env.enrol(&alice.pubkey());
    env.add_vendor(&pharmacy.pubkey());
    env.open_cycle(0);
    env.claim(&alice, 0, None).unwrap();

    set_time(&mut env.svm, START + CYCLE + GRACE - 1);
    env.redeem(&alice, 0, &pharmacy.pubkey(), &pharmacy_ata, USDC).unwrap();
    // Lapsed after grace; the unspent voucher stays in the vault.
    set_time(&mut env.svm, START + CYCLE + GRACE);
    expect_err(env.redeem(&alice, 0, &pharmacy.pubkey(), &pharmacy_ata, USDC), "VoucherExpired");
    assert_eq!(token_balance(&env.svm, &env.vault), 1_000 * USDC - USDC);

    // Closing the cycle releases the lapsed reservation.
    assert_eq!(env.program().outstanding_vouchers, ENTITLEMENT - USDC);
    env.close_cycle(0).unwrap();
    assert_eq!(env.program().outstanding_vouchers, 0);
    let c = env.cycle(0);
    assert_eq!(c.status, CycleStatus::Closed);
    assert_eq!(c.released, ENTITLEMENT - USDC);
}

#[test]
fn t6_withdraw_only_after_end_and_only_to_refund_to() {
    let mut env = setup(false, 1_000 * USDC);
    let donor_ata = get_associated_token_address(&env.donor.pubkey(), &env.mint);
    let (_, ngo_ata) = env.new_wallet();

    expect_err(env.withdraw(&donor_ata), "ProgramStillActive");
    set_time(&mut env.svm, END + GRACE - 1);
    expect_err(env.withdraw(&donor_ata), "ProgramStillActive");

    set_time(&mut env.svm, END + GRACE);
    // Nobody can route the refund anywhere but refund_to.
    expect_err(env.withdraw(&ngo_ata), "WrongRefundAccount");

    let before = token_balance(&env.svm, &donor_ata);
    env.withdraw(&donor_ata).unwrap();
    assert_eq!(token_balance(&env.svm, &donor_ata) - before, 1_000 * USDC);
    assert_eq!(token_balance(&env.svm, &env.vault), 0);
    let p = env.program();
    assert!(p.closed);
    assert_eq!(p.total_refunded, 1_000 * USDC);
}

#[test]
fn t6b_close_early_refunds_donor_and_blocks_claims() {
    let mut env = setup(false, 1_000 * USDC);
    let (alice, alice_ata) = env.new_wallet();
    env.enrol(&alice.pubkey());
    env.open_cycle(0);
    // Only Finance can close: the PM cannot.
    let pm = env.pm.insecure_clone();
    expect_err(env.close_program_as(&pm), "WrongRole");
    let fin = env.fin.insecure_clone();
    env.close_program_as(&fin).unwrap();
    expect_err(env.claim(&alice, 0, Some(alice_ata)), "ProgramClosed");
    let donor_ata = get_associated_token_address(&env.donor.pubkey(), &env.mint);
    env.withdraw(&donor_ata).unwrap();
    assert_eq!(token_balance(&env.svm, &env.vault), 0);
}

#[test]
fn t7_keys_without_a_role_cannot_act() {
    let mut env = setup(true, 1_000 * USDC);
    let (mallory, _) = env.new_wallet();
    expect_err(env.enrol_as(&mallory, &mallory.pubkey()), "AccountNotInitialized");
    expect_err(env.propose_as(&mallory, &mallory.pubkey()), "AccountNotInitialized");
    expect_err(env.plan_as(&mallory, 0, ENTITLEMENT, START, START + CYCLE), "AccountNotInitialized");
    expect_err(env.close_program_as(&mallory), "AccountNotInitialized");
    // A non-enrolled wallet cannot claim.
    env.open_cycle(0);
    expect_err(env.claim(&mallory, 0, None), "AccountNotInitialized");
}

#[test]
fn t8_vendor_counters_match_redemptions() {
    let mut env = setup(true, 1_000 * USDC);
    let (alice, _) = env.new_wallet();
    let (bob, _) = env.new_wallet();
    let (pharmacy, pharmacy_ata) = env.new_wallet();
    env.enrol(&alice.pubkey());
    env.enrol(&bob.pubkey());
    env.add_vendor(&pharmacy.pubkey());
    env.open_cycle(0);
    env.claim(&alice, 0, None).unwrap();
    env.claim(&bob, 0, None).unwrap();

    let amounts = [(&alice, 10 * USDC), (&bob, 25 * USDC), (&alice, 15 * USDC)];
    for (who, amt) in amounts {
        env.redeem(who, 0, &pharmacy.pubkey(), &pharmacy_ata, amt).unwrap();
    }
    let total: u64 = amounts.iter().map(|(_, a)| a).sum();
    let v: Vendor = fetch(&env.svm, &vendor_pda(&env.aid_program, &pharmacy.pubkey()));
    assert_eq!(v.redemption_count, 3);
    assert_eq!(v.total_redeemed, total);
    assert_eq!(token_balance(&env.svm, &pharmacy_ata), total);
    assert_eq!(env.program().total_redeemed, total);
    assert_eq!(token_balance(&env.svm, &env.vault), 1_000 * USDC - total);
}

#[test]
fn wrong_mint_fund_rejected() {
    let mut env = setup(false, 0);
    let sponsor = env.sponsor.insecure_clone();
    let other = Keypair::new();
    let rent = env.svm.minimum_balance_for_rent_exemption(Mint::LEN);
    let create = anchor_lang::solana_program::system_instruction::create_account(
        &sponsor.pubkey(), &other.pubkey(), rent, Mint::LEN as u64, &TOKEN_PROGRAM_ID,
    );
    let init = token_ix::initialize_mint2(&TOKEN_PROGRAM_ID, &other.pubkey(), &sponsor.pubkey(), None, DECIMALS).unwrap();
    send(&mut env.svm, &[create, init], &sponsor, &[&other]).unwrap();
    let other_ata = get_associated_token_address(&sponsor.pubkey(), &other.pubkey());
    let mk = create_associated_token_account(&sponsor.pubkey(), &sponsor.pubkey(), &other.pubkey(), &TOKEN_PROGRAM_ID);
    let mint_to = token_ix::mint_to(&TOKEN_PROGRAM_ID, &other.pubkey(), &other_ata, &sponsor.pubkey(), &[], USDC).unwrap();
    send(&mut env.svm, &[mk, mint_to], &sponsor, &[]).unwrap();
    let i = ix(
        reliefvault::instruction::Fund { amount: USDC },
        reliefvault::accounts::Fund {
            funder: sponsor.pubkey(),
            aid_program: env.aid_program,
            mint: other.pubkey(),
            funder_token: other_ata,
            vault: env.vault,
            token_program: TOKEN_PROGRAM_ID,
        },
    );
    expect_err(send(&mut env.svm, &[i], &sponsor, &[]), "WrongMint");
}

#[test]
fn t9_vouchers_cannot_exceed_vault() {
    // Vault holds 60, entitlement is 50.
    let mut env = setup(true, 60 * USDC);
    let (alice, _) = env.new_wallet();
    let (bob, _) = env.new_wallet();
    let (pharmacy, pharmacy_ata) = env.new_wallet();
    env.enrol(&alice.pubkey());
    env.enrol(&bob.pubkey());
    env.add_vendor(&pharmacy.pubkey());

    // Planning checks the vault covers every active recipient: 2 x 50 > 60.
    let pm = env.pm.insecure_clone();
    expect_err(env.plan_as(&pm, 0, ENTITLEMENT, START, START + CYCLE), "VaultInsufficient");

    // With Bob deactivated the cycle can be planned; re-activating him does not
    // let a second voucher through, because every claim is checked again.
    env.set_active(&bob.pubkey(), false, None).unwrap();
    env.open_cycle(0);
    env.set_active(&bob.pubkey(), true, None).unwrap();
    env.claim(&alice, 0, None).unwrap();
    expect_err(env.claim(&bob, 0, None), "VaultInsufficient");
    assert_eq!(env.program().outstanding_vouchers, ENTITLEMENT);

    // Alice spends 40; 10 of her voucher is still reserved.
    env.redeem(&alice, 0, &pharmacy.pubkey(), &pharmacy_ata, 40 * USDC).unwrap();
    assert_eq!(env.program().outstanding_vouchers, 10 * USDC);

    // Deactivating Alice forfeits her leftover; the voucher's cycle must be supplied.
    expect_err(env.set_active(&alice.pubkey(), false, None), "MissingVoucherCycle");
    env.set_active(&alice.pubkey(), false, Some(0)).unwrap();
    assert_eq!(env.program().outstanding_vouchers, 0);
    assert_eq!(env.cycle(0).released, 10 * USDC);
}

// ---------------- v2: roles, cycles, two-person rules ----------------

#[test]
fn n1_planner_cannot_approve_own_cycle() {
    let mut env = setup(true, 1_000 * USDC);
    let pm = env.pm.insecure_clone();
    env.plan_as(&pm, 0, ENTITLEMENT, START, START + CYCLE).unwrap();
    expect_err(env.approve_cycle_as(&pm, 0), "PlannerCannotApprove");

    // Reassigning the planner to Finance does not let them approve their own plan.
    let pm_key = pm.pubkey();
    env.set_role(&pm_key, RoleKind::Finance).unwrap();
    expect_err(env.approve_cycle_as(&pm, 0), "PlannerCannotApprove");

    let fin = env.fin.insecure_clone();
    env.approve_cycle_as(&fin, 0).unwrap();
    let c = env.cycle(0);
    assert_eq!(c.status, CycleStatus::Approved);
    assert_eq!(c.planned_by, pm_key);
    assert_eq!(c.approved_by, fin.pubkey());
    expect_err(env.approve_cycle_as(&fin, 0), "CycleNotPlanned");
}

#[test]
fn n2_proposer_cannot_approve_own_vendor() {
    let mut env = setup(true, 1_000 * USDC);
    let (pharmacy, _) = env.new_wallet();
    let pm = env.pm.insecure_clone();
    env.propose_as(&pm, &pharmacy.pubkey()).unwrap();
    expect_err(env.approve_vendor_as(&pm, &pharmacy.pubkey()), "ProposerCannotApprove");

    let pm_key = pm.pubkey();
    env.set_role(&pm_key, RoleKind::Finance).unwrap();
    expect_err(env.approve_vendor_as(&pm, &pharmacy.pubkey()), "ProposerCannotApprove");

    let fin = env.fin.insecure_clone();
    env.approve_vendor_as(&fin, &pharmacy.pubkey()).unwrap();
    let v: Vendor = fetch(&env.svm, &vendor_pda(&env.aid_program, &pharmacy.pubkey()));
    assert_eq!(v.status, VendorStatus::Approved);
    assert_eq!(v.proposed_by, pm_key);
    assert_eq!(v.approved_by, fin.pubkey());
}

#[test]
fn n3_admin_cannot_hold_an_operational_role() {
    let mut env = setup(true, 1_000 * USDC);
    let admin_key = env.admin.pubkey();
    for kind in [RoleKind::ProgrammeManager, RoleKind::Finance, RoleKind::FieldOfficer] {
        expect_err(env.set_role(&admin_key, kind), "AdminCannotHoldRole");
    }
    // And with no role the admin cannot plan, approve or enrol.
    let admin = env.admin.insecure_clone();
    expect_err(env.plan_as(&admin, 0, ENTITLEMENT, START, START + CYCLE), "AccountNotInitialized");
    expect_err(env.enrol_as(&admin, &admin_key), "AccountNotInitialized");
    // Only the admin can assign roles.
    let pm = env.pm.insecure_clone();
    let i = ix(
        reliefvault::instruction::SetRole { key: pm.pubkey(), kind: RoleKind::Finance },
        reliefvault::accounts::SetRole {
            payer: env.sponsor.pubkey(),
            admin: pm.pubkey(),
            org: env.org,
            role: role_pda(&env.org, &pm.pubkey()),
            system_program: system_program::ID,
        },
    );
    expect_err(env.act(i, &pm), "Unauthorized");
}

#[test]
fn n4_roles_are_confined_to_their_duties() {
    let mut env = setup(true, 1_000 * USDC);
    let (alice, _) = env.new_wallet();
    let (officer, pm) = (env.officer.insecure_clone(), env.pm.insecure_clone());
    // Field officer cannot plan or approve.
    expect_err(env.plan_as(&officer, 0, ENTITLEMENT, START, START + CYCLE), "WrongRole");
    env.plan_as(&pm, 0, ENTITLEMENT, START, START + CYCLE).unwrap();
    expect_err(env.approve_cycle_as(&officer, 0), "WrongRole");
    expect_err(env.propose_as(&officer, &alice.pubkey()), "WrongRole");
    // PM cannot enrol.
    expect_err(env.enrol_as(&pm, &alice.pubkey()), "WrongRole");
    // Finance cannot plan or enrol.
    let fin = env.fin.insecure_clone();
    expect_err(env.plan_as(&fin, 1, ENTITLEMENT, START, START + CYCLE), "WrongRole");
    expect_err(env.enrol_as(&fin, &alice.pubkey()), "WrongRole");
}

#[test]
fn n5_claim_against_unapproved_cycle_rejected() {
    let mut env = setup(true, 1_000 * USDC);
    let (alice, _) = env.new_wallet();
    env.enrol(&alice.pubkey());
    let pm = env.pm.insecure_clone();
    env.plan_as(&pm, 0, ENTITLEMENT, START, START + CYCLE).unwrap();
    expect_err(env.claim(&alice, 0, None), "CycleNotApproved");
    let fin = env.fin.insecure_clone();
    env.approve_cycle_as(&fin, 0).unwrap();
    env.claim(&alice, 0, None).unwrap();
}

#[test]
fn n6_revoked_role_loses_permissions_immediately() {
    let mut env = setup(true, 1_000 * USDC);
    let (alice, _) = env.new_wallet();
    let (bob, _) = env.new_wallet();
    env.enrol(&alice.pubkey());
    let officer_key = env.officer.pubkey();
    env.revoke_role(&officer_key).unwrap();
    let officer = env.officer.insecure_clone();
    expect_err(env.enrol_as(&officer, &bob.pubkey()), "RoleRevoked");

    let fin_key = env.fin.pubkey();
    let pm = env.pm.insecure_clone();
    env.plan_as(&pm, 0, ENTITLEMENT, START, START + CYCLE).unwrap();
    env.revoke_role(&fin_key).unwrap();
    let fin = env.fin.insecure_clone();
    expect_err(env.approve_cycle_as(&fin, 0), "RoleRevoked");

    // Re-granting restores it.
    env.set_role(&fin_key, RoleKind::Finance).unwrap();
    env.approve_cycle_as(&fin, 0).unwrap();
}

/// Decode every `Program data:` event of type T from a transaction's logs.
fn events<T: AnchorDeserialize + Discriminator>(logs: &[String]) -> Vec<T> {
    logs.iter()
        .filter_map(|l| l.strip_prefix("Program data: "))
        .filter_map(|b| B64.decode(b).ok())
        .filter(|d| d.starts_with(T::DISCRIMINATOR))
        .map(|d| T::deserialize(&mut &d[T::DISCRIMINATOR.len()..]).unwrap())
        .collect()
}

#[test]
fn n7_cycle_totals_match_events() {
    let mut env = setup(true, 1_000 * USDC);
    let (pharmacy, pharmacy_ata) = env.new_wallet();
    env.add_vendor(&pharmacy.pubkey());
    let people: Vec<Keypair> = (0..3).map(|_| env.new_wallet().0).collect();
    for p in &people {
        env.enrol(&p.pubkey());
    }
    env.open_cycle(0);

    let sponsor = env.sponsor.insecure_clone();
    let mut logs = Vec::new();
    for p in &people {
        let i = env.claim_ix(p, 0, None);
        logs.extend(send_logs(&mut env.svm, &[i], &sponsor, &[p]).unwrap());
    }
    for (p, amt) in people.iter().zip([5 * USDC, 12 * USDC, 50 * USDC]) {
        let i = env.redeem_ix(p, 0, &pharmacy.pubkey(), &pharmacy_ata, amt);
        logs.extend(send_logs(&mut env.svm, &[i], &sponsor, &[p]).unwrap());
    }

    let claimed: Vec<reliefvault::Claimed> = events(&logs);
    let redeemed: Vec<reliefvault::Redeemed> = events(&logs);
    assert_eq!(claimed.len(), 3);
    assert_eq!(redeemed.len(), 3);
    let c = env.cycle(0);
    assert_eq!(c.total_issued, claimed.iter().map(|e| e.amount).sum::<u64>());
    assert_eq!(c.total_redeemed, redeemed.iter().map(|e| e.amount).sum::<u64>());
    assert_eq!(c.claim_count as usize, claimed.len());
    assert_eq!(c.redemption_count as usize, redeemed.len());
    assert!(redeemed.iter().all(|e| e.cycle == 0 && e.vendor == pharmacy.pubkey()));
}

#[test]
fn s1_claim_rejects_current_cycle_passed_as_voucher_cycle() {
    let mut env = setup(true, 1_000 * USDC);
    let (alice, _) = env.new_wallet();
    env.enrol(&alice.pubkey());
    env.open_cycle(0);
    let mut i = env.claim_ix(&alice, 0, None);
    // Slot 4 is voucher_cycle (wallet, aid_program, cycle, recipient, voucher_cycle).
    i.accounts[4].pubkey = cycle_pda(&env.aid_program, 0);
    i.accounts[4].is_writable = true;
    // Anchor rejects the same writable account twice, so counters cannot be clobbered.
    expect_err(env.act(i, &alice), "ConstraintDuplicateMutableAccount");
}
