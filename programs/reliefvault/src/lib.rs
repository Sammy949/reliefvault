use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token_interface::{
    transfer_checked, Mint, TokenAccount, TokenInterface, TransferChecked,
};

declare_id!("GtFgZ4kroj12dYtPUvaZzYbWAfGFXdUXuG3C44iDxCT2");

pub const ORG_SEED: &[u8] = b"org";
pub const ROLE_SEED: &[u8] = b"role";
pub const PROGRAM_SEED: &[u8] = b"program";
pub const CYCLE_SEED: &[u8] = b"cycle";
pub const RECIPIENT_SEED: &[u8] = b"recipient";
pub const VENDOR_SEED: &[u8] = b"vendor";

/// Segregation of duties, enforced here rather than by policy:
/// - the org admin assigns roles and can hold none itself;
/// - a key holds exactly one role (one Role PDA per org and key);
/// - whoever planned a cycle can never approve it, and whoever proposed a
///   vendor can never approve it, even after being reassigned to Finance.
/// Distinct keys, not distinct humans: the program cannot see who holds a key.
#[program]
pub mod reliefvault {
    use super::*;

    // ---------- organisation and roles ----------

    pub fn init_org(ctx: Context<InitOrg>, name_hash: [u8; 32]) -> Result<()> {
        let o = &mut ctx.accounts.org;
        o.admin = ctx.accounts.admin.key();
        o.name_hash = name_hash;
        o.created_ts = Clock::get()?.unix_timestamp;
        o.bump = ctx.bumps.org;
        Ok(())
    }

    /// Admin grants `kind` to `key`. Re-granting a revoked key reuses its Role account.
    pub fn set_role(ctx: Context<SetRole>, key: Pubkey, kind: RoleKind) -> Result<()> {
        require_keys_neq!(key, ctx.accounts.org.admin, ReliefError::AdminCannotHoldRole);
        // A key holds one role at a time. Reassigning it (say PM -> Finance) overwrites
        // the role, but cycles and vendors remember who planned or proposed them.
        let r = &mut ctx.accounts.role;
        r.org = ctx.accounts.org.key();
        r.key = key;
        r.kind = kind;
        r.active = true;
        r.granted_by = ctx.accounts.admin.key();
        r.granted_ts = Clock::get()?.unix_timestamp;
        r.bump = ctx.bumps.role;
        emit!(RoleSet { org: r.org, key, kind });
        Ok(())
    }

    pub fn revoke_role(ctx: Context<RevokeRole>, key: Pubkey) -> Result<()> {
        let _ = key; // bound by the Role PDA seeds
        let r = &mut ctx.accounts.role;
        r.active = false;
        emit!(RoleRevoked { org: r.org, key: r.key, kind: r.kind });
        Ok(())
    }

    // ---------- programme ----------

    /// A programme manager creates an aid programme. `refund_to` (the donor) is
    /// fixed here forever: leftover funds can only go back to it.
    pub fn create_program(
        ctx: Context<CreateProgram>,
        program_seed: u64,
        end_ts: i64,
        grace_secs: i64,
        voucher_mode: bool,
        refund_to: Pubkey,
    ) -> Result<()> {
        ctx.accounts.role.require(RoleKind::ProgrammeManager)?;
        let now = Clock::get()?.unix_timestamp;
        require!(grace_secs >= 0, ReliefError::InvalidParams);
        require!(end_ts > now, ReliefError::InvalidParams);

        let p = &mut ctx.accounts.aid_program;
        p.org = ctx.accounts.org.key();
        p.created_by = ctx.accounts.manager.key();
        p.mint = ctx.accounts.mint.key();
        p.refund_to = refund_to;
        p.program_seed = program_seed;
        p.created_ts = now;
        p.end_ts = end_ts;
        p.grace_secs = grace_secs;
        p.voucher_mode = voucher_mode;
        p.closed = false;
        p.cycle_count = 0;
        p.recipient_count = 0;
        p.active_recipients = 0;
        p.total_funded = 0;
        p.total_claimed = 0;
        p.total_redeemed = 0;
        p.total_refunded = 0;
        p.outstanding_vouchers = 0;
        p.bump = ctx.bumps.aid_program;
        emit!(ProgramCreated {
            org: p.org,
            aid_program: p.key(),
            created_by: p.created_by,
            refund_to,
            voucher_mode,
        });
        Ok(())
    }

    /// Anyone can fund the vault.
    pub fn fund(ctx: Context<Fund>, amount: u64) -> Result<()> {
        require!(amount > 0, ReliefError::InvalidParams);
        require!(!ctx.accounts.aid_program.closed, ReliefError::ProgramClosed);
        let decimals = ctx.accounts.mint.decimals;
        transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.funder_token.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.funder.to_account_info(),
                },
            ),
            amount,
            decimals,
        )?;
        let p = &mut ctx.accounts.aid_program;
        p.total_funded = p.total_funded.checked_add(amount).ok_or(ReliefError::Overflow)?;
        emit!(Funded { aid_program: p.key(), funder: ctx.accounts.funder.key(), amount });
        Ok(())
    }

    // ---------- cycles ----------

    /// Programme manager plans the next cycle. The vault must already hold enough
    /// free funds to pay every active recipient this cycle's entitlement.
    pub fn plan_cycle(
        ctx: Context<PlanCycle>,
        index: u32,
        entitlement: u64,
        opens_ts: i64,
        closes_ts: i64,
    ) -> Result<()> {
        ctx.accounts.role.require(RoleKind::ProgrammeManager)?;
        let now = Clock::get()?.unix_timestamp;
        let p = &ctx.accounts.aid_program;
        require!(!p.closed, ReliefError::ProgramClosed);
        require!(index == p.cycle_count, ReliefError::InvalidParams);
        require!(entitlement > 0, ReliefError::InvalidParams);
        require!(opens_ts < closes_ts, ReliefError::InvalidParams);
        require!(closes_ts > now && closes_ts <= p.end_ts, ReliefError::InvalidParams);

        let free = ctx.accounts.vault.amount.saturating_sub(p.outstanding_vouchers);
        let needed = entitlement
            .checked_mul(p.active_recipients)
            .ok_or(ReliefError::Overflow)?;
        require!(free >= needed, ReliefError::VaultInsufficient);

        let c = &mut ctx.accounts.cycle;
        c.aid_program = p.key();
        c.index = index;
        c.entitlement = entitlement;
        c.opens_ts = opens_ts;
        c.closes_ts = closes_ts;
        c.status = CycleStatus::Planned;
        c.planned_by = ctx.accounts.manager.key();
        c.approved_by = Pubkey::default();
        c.total_issued = 0;
        c.total_redeemed = 0;
        c.released = 0;
        c.claim_count = 0;
        c.redemption_count = 0;
        c.bump = ctx.bumps.cycle;

        let p = &mut ctx.accounts.aid_program;
        p.cycle_count = p.cycle_count.checked_add(1).ok_or(ReliefError::Overflow)?;
        emit!(CyclePlanned {
            aid_program: p.key(),
            index,
            entitlement,
            opens_ts,
            closes_ts,
            planned_by: c.planned_by,
        });
        Ok(())
    }

    /// Finance approves a planned cycle. The planner can never approve it.
    pub fn approve_cycle(ctx: Context<ApproveCycle>, index: u32) -> Result<()> {
        let signer = ctx.accounts.approver.key();
        let c = &mut ctx.accounts.cycle;
        debug_assert_eq!(c.index, index); // the PDA seeds already bind the index
        // Checked before the role so the person who planned it hears exactly why.
        require_keys_neq!(signer, c.planned_by, ReliefError::PlannerCannotApprove);
        ctx.accounts.role.require(RoleKind::Finance)?;
        require!(!ctx.accounts.aid_program.closed, ReliefError::ProgramClosed);
        require!(c.status == CycleStatus::Planned, ReliefError::CycleNotPlanned);
        c.status = CycleStatus::Approved;
        c.approved_by = signer;
        emit!(CycleApproved { aid_program: c.aid_program, index: c.index, approved_by: signer });
        Ok(())
    }

    /// Anyone can close a cycle once its window and grace have passed. Unspent
    /// vouchers from it lapse and their reservation in the vault is released.
    pub fn close_cycle(ctx: Context<CloseCycle>, index: u32) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let grace = ctx.accounts.aid_program.grace_secs;
        let c = &mut ctx.accounts.cycle;
        debug_assert_eq!(c.index, index); // the PDA seeds already bind the index
        require!(c.status != CycleStatus::Closed, ReliefError::CycleClosed);
        require!(now >= c.window_end(grace)?, ReliefError::CycleStillOpen);
        let unspent = c
            .total_issued
            .saturating_sub(c.total_redeemed)
            .saturating_sub(c.released);
        c.released = c.released.checked_add(unspent).ok_or(ReliefError::Overflow)?;
        c.status = CycleStatus::Closed;
        let p = &mut ctx.accounts.aid_program;
        if p.voucher_mode {
            p.outstanding_vouchers = p.outstanding_vouchers.saturating_sub(unspent);
        }
        emit!(CycleClosed { aid_program: c.aid_program, index: c.index, lapsed: unspent });
        Ok(())
    }

    // ---------- vendors ----------

    pub fn propose_vendor(ctx: Context<ProposeVendor>, wallet: Pubkey) -> Result<()> {
        ctx.accounts.role.require(RoleKind::ProgrammeManager)?;
        require!(!ctx.accounts.aid_program.closed, ReliefError::ProgramClosed);
        let v = &mut ctx.accounts.vendor;
        v.aid_program = ctx.accounts.aid_program.key();
        v.wallet = wallet;
        v.status = VendorStatus::Proposed;
        v.proposed_by = ctx.accounts.manager.key();
        v.approved_by = Pubkey::default();
        v.total_redeemed = 0;
        v.redemption_count = 0;
        v.bump = ctx.bumps.vendor;
        emit!(VendorProposed { aid_program: v.aid_program, wallet, proposed_by: v.proposed_by });
        Ok(())
    }

    /// Finance approves a proposed vendor. The proposer can never approve it.
    pub fn approve_vendor(ctx: Context<ApproveVendor>) -> Result<()> {
        let signer = ctx.accounts.approver.key();
        let v = &mut ctx.accounts.vendor;
        require_keys_neq!(signer, v.proposed_by, ReliefError::ProposerCannotApprove);
        ctx.accounts.role.require(RoleKind::Finance)?;
        require!(!ctx.accounts.aid_program.closed, ReliefError::ProgramClosed);
        require!(v.status == VendorStatus::Proposed, ReliefError::VendorNotProposed);
        v.status = VendorStatus::Approved;
        v.approved_by = signer;
        emit!(VendorApproved { aid_program: v.aid_program, wallet: v.wallet, approved_by: signer });
        Ok(())
    }

    /// Programme manager or Finance can revoke a vendor at any time. Revocation is final.
    pub fn revoke_vendor(ctx: Context<RevokeVendor>) -> Result<()> {
        ctx.accounts
            .role
            .require_any(&[RoleKind::ProgrammeManager, RoleKind::Finance])?;
        let v = &mut ctx.accounts.vendor;
        v.status = VendorStatus::Revoked;
        emit!(VendorRevoked {
            aid_program: v.aid_program,
            wallet: v.wallet,
            revoked_by: ctx.accounts.signer.key(),
        });
        Ok(())
    }

    // ---------- recipients ----------

    pub fn enrol_recipient(ctx: Context<EnrolRecipient>, wallet: Pubkey) -> Result<()> {
        ctx.accounts.role.require(RoleKind::FieldOfficer)?;
        require!(!ctx.accounts.aid_program.closed, ReliefError::ProgramClosed);
        let r = &mut ctx.accounts.recipient;
        r.aid_program = ctx.accounts.aid_program.key();
        r.wallet = wallet;
        r.active = true;
        r.enrolled_by = ctx.accounts.officer.key();
        r.last_claimed_cycle = -1;
        r.total_claimed = 0;
        r.voucher_balance = 0;
        r.voucher_cycle = -1;
        r.bump = ctx.bumps.recipient;
        let p = &mut ctx.accounts.aid_program;
        p.recipient_count = p.recipient_count.checked_add(1).ok_or(ReliefError::Overflow)?;
        p.active_recipients = p.active_recipients.checked_add(1).ok_or(ReliefError::Overflow)?;
        emit!(Enrolled { aid_program: p.key(), wallet, enrolled_by: r.enrolled_by });
        Ok(())
    }

    /// Field officer deactivates or reactivates a recipient. Deactivation forfeits
    /// any unspent voucher; pass that voucher's cycle so its reservation is released.
    pub fn set_recipient_active(ctx: Context<SetRecipientActive>, active: bool) -> Result<()> {
        ctx.accounts.role.require(RoleKind::FieldOfficer)?;
        let was = ctx.accounts.recipient.active;
        if was == active {
            return Ok(());
        }
        if !active {
            release_leftover(
                &mut ctx.accounts.aid_program,
                &mut ctx.accounts.recipient,
                ctx.accounts.voucher_cycle.as_mut(),
            )?;
        }
        let p = &mut ctx.accounts.aid_program;
        p.active_recipients = if active {
            p.active_recipients.checked_add(1).ok_or(ReliefError::Overflow)?
        } else {
            p.active_recipients.saturating_sub(1)
        };
        ctx.accounts.recipient.active = active;
        Ok(())
    }

    /// Recipient claims their entitlement for an approved cycle, inside its window
    /// (or its grace period). Once per cycle, and never an older cycle than the last.
    pub fn claim(ctx: Context<Claim>, cycle_index: u32) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let p = &ctx.accounts.aid_program;
        require!(!p.closed, ReliefError::ProgramClosed);
        let r = &ctx.accounts.recipient;
        require!(r.active, ReliefError::NotEnrolled);
        require!(
            i64::from(cycle_index) > r.last_claimed_cycle,
            ReliefError::AlreadyClaimedThisCycle
        );
        let c = &ctx.accounts.cycle;
        require!(c.status == CycleStatus::Approved, ReliefError::CycleNotApproved);
        require!(now >= c.opens_ts && now < c.window_end(p.grace_secs)?, ReliefError::CycleNotClaimable);

        let amount = c.entitlement;
        let voucher_mode = p.voucher_mode;

        if voucher_mode {
            // A previous voucher's leftover lapses now and its reservation is released.
            release_leftover(
                &mut ctx.accounts.aid_program,
                &mut ctx.accounts.recipient,
                ctx.accounts.voucher_cycle.as_mut(),
            )?;
            // Every issued voucher stays fully backed by the vault.
            let p = &mut ctx.accounts.aid_program;
            let needed = p.outstanding_vouchers.checked_add(amount).ok_or(ReliefError::Overflow)?;
            require!(ctx.accounts.vault.amount >= needed, ReliefError::VaultInsufficient);
            p.outstanding_vouchers = needed;
            let r = &mut ctx.accounts.recipient;
            r.voucher_balance = amount;
            r.voucher_cycle = i64::from(cycle_index);
        } else {
            let p = &ctx.accounts.aid_program;
            let free = ctx.accounts.vault.amount.saturating_sub(p.outstanding_vouchers);
            require!(free >= amount, ReliefError::VaultInsufficient);
            let dest = ctx
                .accounts
                .recipient_token
                .as_ref()
                .ok_or(ReliefError::MissingTokenAccount)?;
            p.pay_from_vault(
                &ctx.accounts.vault,
                &ctx.accounts.mint,
                &dest.to_account_info(),
                &ctx.accounts.aid_program.to_account_info(),
                &ctx.accounts.token_program,
                amount,
            )?;
        }

        let r = &mut ctx.accounts.recipient;
        r.last_claimed_cycle = i64::from(cycle_index);
        r.total_claimed = r.total_claimed.checked_add(amount).ok_or(ReliefError::Overflow)?;
        let c = &mut ctx.accounts.cycle;
        c.total_issued = c.total_issued.checked_add(amount).ok_or(ReliefError::Overflow)?;
        c.claim_count = c.claim_count.checked_add(1).ok_or(ReliefError::Overflow)?;
        let p = &mut ctx.accounts.aid_program;
        p.total_claimed = p.total_claimed.checked_add(amount).ok_or(ReliefError::Overflow)?;
        emit!(Claimed {
            aid_program: p.key(),
            recipient: r.wallet,
            cycle: cycle_index,
            amount,
            voucher: voucher_mode,
        });
        Ok(())
    }

    /// Voucher mode: the recipient signs to pay an approved vendor from their
    /// voucher for `cycle_index`. The vendor is paid from the vault in the same transaction.
    pub fn redeem(ctx: Context<Redeem>, cycle_index: u32, amount: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let p = &ctx.accounts.aid_program;
        require!(p.voucher_mode, ReliefError::NotVoucherMode);
        require!(!p.closed, ReliefError::ProgramClosed);
        require!(amount > 0, ReliefError::InvalidParams);
        require!(
            ctx.accounts.vendor.status == VendorStatus::Approved,
            ReliefError::VendorNotApproved
        );
        let r = &ctx.accounts.recipient;
        require!(r.active, ReliefError::NotEnrolled);
        require!(r.voucher_cycle == i64::from(cycle_index), ReliefError::InsufficientVoucher);
        let c = &ctx.accounts.cycle;
        require!(
            c.status == CycleStatus::Approved && now < c.window_end(p.grace_secs)?,
            ReliefError::VoucherExpired
        );
        require!(amount <= r.voucher_balance, ReliefError::InsufficientVoucher);
        require!(ctx.accounts.vault.amount >= amount, ReliefError::VaultInsufficient);

        p.pay_from_vault(
            &ctx.accounts.vault,
            &ctx.accounts.mint,
            &ctx.accounts.vendor_token.to_account_info(),
            &ctx.accounts.aid_program.to_account_info(),
            &ctx.accounts.token_program,
            amount,
        )?;

        let r = &mut ctx.accounts.recipient;
        r.voucher_balance -= amount; // checked above: amount <= balance
        let v = &mut ctx.accounts.vendor;
        v.total_redeemed = v.total_redeemed.checked_add(amount).ok_or(ReliefError::Overflow)?;
        v.redemption_count = v.redemption_count.checked_add(1).ok_or(ReliefError::Overflow)?;
        let c = &mut ctx.accounts.cycle;
        c.total_redeemed = c.total_redeemed.checked_add(amount).ok_or(ReliefError::Overflow)?;
        c.redemption_count = c.redemption_count.checked_add(1).ok_or(ReliefError::Overflow)?;
        let p = &mut ctx.accounts.aid_program;
        p.total_redeemed = p.total_redeemed.checked_add(amount).ok_or(ReliefError::Overflow)?;
        p.outstanding_vouchers = p.outstanding_vouchers.saturating_sub(amount);
        emit!(Redeemed {
            aid_program: p.key(),
            vendor: v.wallet,
            recipient: r.wallet,
            cycle: cycle_index,
            amount,
        });
        Ok(())
    }

    // ---------- ending ----------

    /// Finance ends the programme early. Leftover funds can then only go to refund_to.
    pub fn close_program(ctx: Context<CloseProgram>) -> Result<()> {
        ctx.accounts.role.require(RoleKind::Finance)?;
        ctx.accounts.aid_program.closed = true;
        Ok(())
    }

    /// Anyone can trigger this once the programme is over (end + grace) or closed.
    /// Funds go only to the donor's refund_to account, never to the NGO.
    pub fn withdraw_remaining(ctx: Context<WithdrawRemaining>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let p = &ctx.accounts.aid_program;
        let over = now >= p.end_ts.checked_add(p.grace_secs).ok_or(ReliefError::Overflow)?;
        require!(p.closed || over, ReliefError::ProgramStillActive);
        let amount = ctx.accounts.vault.amount;
        require!(amount > 0, ReliefError::VaultInsufficient);
        p.pay_from_vault(
            &ctx.accounts.vault,
            &ctx.accounts.mint,
            &ctx.accounts.refund_token.to_account_info(),
            &ctx.accounts.aid_program.to_account_info(),
            &ctx.accounts.token_program,
            amount,
        )?;
        let p = &mut ctx.accounts.aid_program;
        p.closed = true;
        p.outstanding_vouchers = 0;
        p.total_refunded = p.total_refunded.checked_add(amount).ok_or(ReliefError::Overflow)?;
        emit!(Refunded { aid_program: p.key(), refund_to: p.refund_to, amount });
        Ok(())
    }
}

/// Zero a recipient's unspent voucher and release its reservation, unless its
/// cycle already closed (closing released it). The voucher's Cycle account is
/// required whenever there is a leftover, so the per-cycle tally stays exact.
fn release_leftover(
    p: &mut Account<AidProgram>,
    r: &mut Account<Recipient>,
    voucher_cycle: Option<&mut Account<Cycle>>,
) -> Result<()> {
    let leftover = r.voucher_balance;
    if leftover == 0 {
        return Ok(());
    }
    let c = voucher_cycle.ok_or(ReliefError::MissingVoucherCycle)?;
    require!(
        c.aid_program == p.key() && i64::from(c.index) == r.voucher_cycle,
        ReliefError::MissingVoucherCycle
    );
    if c.status != CycleStatus::Closed {
        c.released = c.released.checked_add(leftover).ok_or(ReliefError::Overflow)?;
        p.outstanding_vouchers = p.outstanding_vouchers.saturating_sub(leftover);
    }
    r.voucher_balance = 0;
    Ok(())
}

// ---------- state ----------

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum RoleKind {
    ProgrammeManager,
    Finance,
    FieldOfficer,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum CycleStatus {
    Planned,
    Approved,
    Closed,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum VendorStatus {
    Proposed,
    Approved,
    Revoked,
}

#[account]
#[derive(InitSpace)]
pub struct Org {
    pub admin: Pubkey,
    pub name_hash: [u8; 32],
    pub created_ts: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Role {
    pub org: Pubkey,
    pub key: Pubkey,
    pub kind: RoleKind,
    pub active: bool,
    pub granted_by: Pubkey,
    pub granted_ts: i64,
    pub bump: u8,
}

impl Role {
    pub fn require(&self, kind: RoleKind) -> Result<()> {
        require!(self.active, ReliefError::RoleRevoked);
        require!(self.kind == kind, ReliefError::WrongRole);
        Ok(())
    }

    pub fn require_any(&self, kinds: &[RoleKind]) -> Result<()> {
        require!(self.active, ReliefError::RoleRevoked);
        require!(kinds.contains(&self.kind), ReliefError::WrongRole);
        Ok(())
    }
}

#[account]
#[derive(InitSpace)]
pub struct AidProgram {
    pub org: Pubkey,
    pub created_by: Pubkey,
    pub mint: Pubkey,
    pub refund_to: Pubkey,
    pub program_seed: u64,
    pub created_ts: i64,
    pub end_ts: i64,
    pub grace_secs: i64,
    pub voucher_mode: bool,
    pub closed: bool,
    pub cycle_count: u32,
    pub recipient_count: u64,
    pub active_recipients: u64,
    pub total_funded: u64,
    pub total_claimed: u64,
    pub total_redeemed: u64,
    pub total_refunded: u64,
    /// Voucher value issued but not yet redeemed or lapsed. Reserved in the vault.
    pub outstanding_vouchers: u64,
    pub bump: u8,
}

impl AidProgram {
    fn pay_from_vault<'info>(
        &self,
        vault: &InterfaceAccount<'info, TokenAccount>,
        mint: &InterfaceAccount<'info, Mint>,
        to: &AccountInfo<'info>,
        authority: &AccountInfo<'info>,
        token_program: &Interface<'info, TokenInterface>,
        amount: u64,
    ) -> Result<()> {
        let seed_bytes = self.program_seed.to_le_bytes();
        let seeds: &[&[u8]] = &[PROGRAM_SEED, self.org.as_ref(), &seed_bytes, &[self.bump]];
        let signer = &[seeds];
        transfer_checked(
            CpiContext::new_with_signer(
                token_program.key(),
                TransferChecked {
                    from: vault.to_account_info(),
                    mint: mint.to_account_info(),
                    to: to.clone(),
                    authority: authority.clone(),
                },
                signer,
            ),
            amount,
            mint.decimals,
        )
    }
}

#[account]
#[derive(InitSpace)]
pub struct Cycle {
    pub aid_program: Pubkey,
    pub index: u32,
    pub entitlement: u64,
    pub opens_ts: i64,
    pub closes_ts: i64,
    pub status: CycleStatus,
    pub planned_by: Pubkey,
    pub approved_by: Pubkey,
    pub total_issued: u64,
    pub total_redeemed: u64,
    /// Unspent voucher value that lapsed (on a later claim, deactivation or close).
    pub released: u64,
    pub claim_count: u32,
    pub redemption_count: u32,
    pub bump: u8,
}

impl Cycle {
    /// Claims and redemptions are allowed until closes_ts + grace.
    pub fn window_end(&self, grace: i64) -> Result<i64> {
        Ok(self.closes_ts.checked_add(grace).ok_or(ReliefError::Overflow)?)
    }
}

#[account]
#[derive(InitSpace)]
pub struct Recipient {
    pub aid_program: Pubkey,
    pub wallet: Pubkey,
    pub active: bool,
    pub enrolled_by: Pubkey,
    pub last_claimed_cycle: i64,
    pub total_claimed: u64,
    pub voucher_balance: u64,
    pub voucher_cycle: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Vendor {
    pub aid_program: Pubkey,
    pub wallet: Pubkey,
    pub status: VendorStatus,
    pub proposed_by: Pubkey,
    pub approved_by: Pubkey,
    pub total_redeemed: u64,
    pub redemption_count: u64,
    pub bump: u8,
}

// ---------- accounts ----------

#[derive(Accounts)]
pub struct InitOrg<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub admin: Signer<'info>,
    #[account(
        init,
        payer = payer,
        space = 8 + Org::INIT_SPACE,
        seeds = [ORG_SEED, admin.key().as_ref()],
        bump
    )]
    pub org: Account<'info, Org>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(key: Pubkey)]
pub struct SetRole<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub admin: Signer<'info>,
    #[account(has_one = admin @ ReliefError::Unauthorized)]
    pub org: Account<'info, Org>,
    #[account(
        init_if_needed,
        payer = payer,
        space = 8 + Role::INIT_SPACE,
        seeds = [ROLE_SEED, org.key().as_ref(), key.as_ref()],
        bump
    )]
    pub role: Account<'info, Role>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(key: Pubkey)]
pub struct RevokeRole<'info> {
    pub admin: Signer<'info>,
    #[account(has_one = admin @ ReliefError::Unauthorized)]
    pub org: Account<'info, Org>,
    #[account(
        mut,
        seeds = [ROLE_SEED, org.key().as_ref(), key.as_ref()],
        bump = role.bump,
    )]
    pub role: Account<'info, Role>,
}

#[derive(Accounts)]
#[instruction(program_seed: u64)]
pub struct CreateProgram<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub manager: Signer<'info>,
    pub org: Account<'info, Org>,
    #[account(seeds = [ROLE_SEED, org.key().as_ref(), manager.key().as_ref()], bump = role.bump)]
    pub role: Account<'info, Role>,
    #[account(
        init,
        payer = payer,
        space = 8 + AidProgram::INIT_SPACE,
        seeds = [PROGRAM_SEED, org.key().as_ref(), &program_seed.to_le_bytes()],
        bump
    )]
    pub aid_program: Account<'info, AidProgram>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        init,
        payer = payer,
        associated_token::mint = mint,
        associated_token::authority = aid_program,
        associated_token::token_program = token_program,
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    /// Classic SPL Token only (USDC). Token-2022 mints could carry a permanent delegate
    /// or transfer fee that would let someone drain or skew the vault.
    #[account(address = anchor_spl::token::ID @ ReliefError::UnsupportedTokenProgram)]
    pub token_program: Interface<'info, TokenInterface>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Fund<'info> {
    pub funder: Signer<'info>,
    #[account(mut, has_one = mint @ ReliefError::WrongMint)]
    pub aid_program: Account<'info, AidProgram>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = funder,
        token::token_program = token_program,
    )]
    pub funder_token: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = aid_program,
        associated_token::token_program = token_program,
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
#[instruction(index: u32)]
pub struct PlanCycle<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub manager: Signer<'info>,
    #[account(seeds = [ROLE_SEED, aid_program.org.as_ref(), manager.key().as_ref()], bump = role.bump)]
    pub role: Account<'info, Role>,
    #[account(mut, has_one = mint @ ReliefError::WrongMint)]
    pub aid_program: Account<'info, AidProgram>,
    #[account(
        init,
        payer = payer,
        space = 8 + Cycle::INIT_SPACE,
        seeds = [CYCLE_SEED, aid_program.key().as_ref(), &index.to_le_bytes()],
        bump
    )]
    pub cycle: Account<'info, Cycle>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        associated_token::mint = mint,
        associated_token::authority = aid_program,
        associated_token::token_program = token_program,
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(index: u32)]
pub struct ApproveCycle<'info> {
    pub approver: Signer<'info>,
    #[account(seeds = [ROLE_SEED, aid_program.org.as_ref(), approver.key().as_ref()], bump = role.bump)]
    pub role: Account<'info, Role>,
    pub aid_program: Account<'info, AidProgram>,
    #[account(
        mut,
        seeds = [CYCLE_SEED, aid_program.key().as_ref(), &index.to_le_bytes()],
        bump = cycle.bump,
    )]
    pub cycle: Account<'info, Cycle>,
}

#[derive(Accounts)]
#[instruction(index: u32)]
pub struct CloseCycle<'info> {
    #[account(mut)]
    pub aid_program: Account<'info, AidProgram>,
    #[account(
        mut,
        seeds = [CYCLE_SEED, aid_program.key().as_ref(), &index.to_le_bytes()],
        bump = cycle.bump,
    )]
    pub cycle: Account<'info, Cycle>,
}

#[derive(Accounts)]
#[instruction(wallet: Pubkey)]
pub struct ProposeVendor<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub manager: Signer<'info>,
    #[account(seeds = [ROLE_SEED, aid_program.org.as_ref(), manager.key().as_ref()], bump = role.bump)]
    pub role: Account<'info, Role>,
    pub aid_program: Account<'info, AidProgram>,
    #[account(
        init,
        payer = payer,
        space = 8 + Vendor::INIT_SPACE,
        seeds = [VENDOR_SEED, aid_program.key().as_ref(), wallet.as_ref()],
        bump
    )]
    pub vendor: Account<'info, Vendor>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ApproveVendor<'info> {
    pub approver: Signer<'info>,
    #[account(seeds = [ROLE_SEED, aid_program.org.as_ref(), approver.key().as_ref()], bump = role.bump)]
    pub role: Account<'info, Role>,
    pub aid_program: Account<'info, AidProgram>,
    #[account(
        mut,
        seeds = [VENDOR_SEED, aid_program.key().as_ref(), vendor.wallet.as_ref()],
        bump = vendor.bump,
    )]
    pub vendor: Account<'info, Vendor>,
}

#[derive(Accounts)]
pub struct RevokeVendor<'info> {
    pub signer: Signer<'info>,
    #[account(seeds = [ROLE_SEED, aid_program.org.as_ref(), signer.key().as_ref()], bump = role.bump)]
    pub role: Account<'info, Role>,
    pub aid_program: Account<'info, AidProgram>,
    #[account(
        mut,
        seeds = [VENDOR_SEED, aid_program.key().as_ref(), vendor.wallet.as_ref()],
        bump = vendor.bump,
    )]
    pub vendor: Account<'info, Vendor>,
}

#[derive(Accounts)]
#[instruction(wallet: Pubkey)]
pub struct EnrolRecipient<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub officer: Signer<'info>,
    #[account(seeds = [ROLE_SEED, aid_program.org.as_ref(), officer.key().as_ref()], bump = role.bump)]
    pub role: Account<'info, Role>,
    #[account(mut)]
    pub aid_program: Account<'info, AidProgram>,
    #[account(
        init,
        payer = payer,
        space = 8 + Recipient::INIT_SPACE,
        seeds = [RECIPIENT_SEED, aid_program.key().as_ref(), wallet.as_ref()],
        bump
    )]
    pub recipient: Account<'info, Recipient>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SetRecipientActive<'info> {
    pub officer: Signer<'info>,
    #[account(seeds = [ROLE_SEED, aid_program.org.as_ref(), officer.key().as_ref()], bump = role.bump)]
    pub role: Account<'info, Role>,
    #[account(mut)]
    pub aid_program: Account<'info, AidProgram>,
    #[account(
        mut,
        seeds = [RECIPIENT_SEED, aid_program.key().as_ref(), recipient.wallet.as_ref()],
        bump = recipient.bump,
    )]
    pub recipient: Account<'info, Recipient>,
    /// The cycle of the recipient's unspent voucher, if any.
    #[account(mut)]
    pub voucher_cycle: Option<Account<'info, Cycle>>,
}

#[derive(Accounts)]
#[instruction(cycle_index: u32)]
pub struct Claim<'info> {
    /// The enrolled recipient. Fees can be paid by a separate sponsor.
    pub wallet: Signer<'info>,
    #[account(mut, has_one = mint @ ReliefError::WrongMint)]
    pub aid_program: Account<'info, AidProgram>,
    #[account(
        mut,
        seeds = [CYCLE_SEED, aid_program.key().as_ref(), &cycle_index.to_le_bytes()],
        bump = cycle.bump,
    )]
    pub cycle: Account<'info, Cycle>,
    #[account(
        mut,
        seeds = [RECIPIENT_SEED, aid_program.key().as_ref(), wallet.key().as_ref()],
        bump = recipient.bump,
    )]
    pub recipient: Account<'info, Recipient>,
    /// The cycle of the recipient's previous unspent voucher, if any.
    #[account(mut)]
    pub voucher_cycle: Option<Account<'info, Cycle>>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = aid_program,
        associated_token::token_program = token_program,
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    /// Required in cash mode only.
    #[account(
        mut,
        token::mint = mint,
        token::authority = wallet,
        token::token_program = token_program,
    )]
    pub recipient_token: Option<InterfaceAccount<'info, TokenAccount>>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
#[instruction(cycle_index: u32)]
pub struct Redeem<'info> {
    pub wallet: Signer<'info>,
    #[account(mut, has_one = mint @ ReliefError::WrongMint)]
    pub aid_program: Account<'info, AidProgram>,
    #[account(
        mut,
        seeds = [CYCLE_SEED, aid_program.key().as_ref(), &cycle_index.to_le_bytes()],
        bump = cycle.bump,
    )]
    pub cycle: Account<'info, Cycle>,
    #[account(
        mut,
        seeds = [RECIPIENT_SEED, aid_program.key().as_ref(), wallet.key().as_ref()],
        bump = recipient.bump,
    )]
    pub recipient: Account<'info, Recipient>,
    #[account(
        mut,
        seeds = [VENDOR_SEED, aid_program.key().as_ref(), vendor.wallet.as_ref()],
        bump = vendor.bump,
    )]
    pub vendor: Account<'info, Vendor>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = aid_program,
        associated_token::token_program = token_program,
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        constraint = vendor_token.owner == vendor.wallet @ ReliefError::WrongVendorAccount,
        token::token_program = token_program,
    )]
    pub vendor_token: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct CloseProgram<'info> {
    pub approver: Signer<'info>,
    #[account(seeds = [ROLE_SEED, aid_program.org.as_ref(), approver.key().as_ref()], bump = role.bump)]
    pub role: Account<'info, Role>,
    #[account(mut)]
    pub aid_program: Account<'info, AidProgram>,
}

#[derive(Accounts)]
pub struct WithdrawRemaining<'info> {
    #[account(mut, has_one = mint @ ReliefError::WrongMint)]
    pub aid_program: Account<'info, AidProgram>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = aid_program,
        associated_token::token_program = token_program,
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        constraint = refund_token.owner == aid_program.refund_to @ ReliefError::WrongRefundAccount,
        token::token_program = token_program,
    )]
    pub refund_token: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

// ---------- events ----------

#[event]
pub struct RoleSet { pub org: Pubkey, pub key: Pubkey, pub kind: RoleKind }
#[event]
pub struct RoleRevoked { pub org: Pubkey, pub key: Pubkey, pub kind: RoleKind }
#[event]
pub struct ProgramCreated { pub org: Pubkey, pub aid_program: Pubkey, pub created_by: Pubkey, pub refund_to: Pubkey, pub voucher_mode: bool }
#[event]
pub struct Funded { pub aid_program: Pubkey, pub funder: Pubkey, pub amount: u64 }
#[event]
pub struct CyclePlanned { pub aid_program: Pubkey, pub index: u32, pub entitlement: u64, pub opens_ts: i64, pub closes_ts: i64, pub planned_by: Pubkey }
#[event]
pub struct CycleApproved { pub aid_program: Pubkey, pub index: u32, pub approved_by: Pubkey }
#[event]
pub struct CycleClosed { pub aid_program: Pubkey, pub index: u32, pub lapsed: u64 }
#[event]
pub struct VendorProposed { pub aid_program: Pubkey, pub wallet: Pubkey, pub proposed_by: Pubkey }
#[event]
pub struct VendorApproved { pub aid_program: Pubkey, pub wallet: Pubkey, pub approved_by: Pubkey }
#[event]
pub struct VendorRevoked { pub aid_program: Pubkey, pub wallet: Pubkey, pub revoked_by: Pubkey }
#[event]
pub struct Enrolled { pub aid_program: Pubkey, pub wallet: Pubkey, pub enrolled_by: Pubkey }
#[event]
pub struct Claimed { pub aid_program: Pubkey, pub recipient: Pubkey, pub cycle: u32, pub amount: u64, pub voucher: bool }
#[event]
pub struct Redeemed { pub aid_program: Pubkey, pub vendor: Pubkey, pub recipient: Pubkey, pub cycle: u32, pub amount: u64 }
#[event]
pub struct Refunded { pub aid_program: Pubkey, pub refund_to: Pubkey, pub amount: u64 }

// ---------- errors ----------

#[error_code]
pub enum ReliefError {
    #[msg("Recipient is not enrolled or is inactive")]
    NotEnrolled,
    #[msg("Already claimed for this cycle")]
    AlreadyClaimedThisCycle,
    #[msg("This cycle cannot be claimed now")]
    CycleNotClaimable,
    #[msg("Vendor is not approved for this programme")]
    VendorNotApproved,
    #[msg("Not enough voucher balance")]
    InsufficientVoucher,
    #[msg("Voucher has expired")]
    VoucherExpired,
    #[msg("Programme is closed")]
    ProgramClosed,
    #[msg("Programme is still active")]
    ProgramStillActive,
    #[msg("Vault does not hold enough funds")]
    VaultInsufficient,
    #[msg("Signer is not allowed to do this")]
    Unauthorized,
    #[msg("Token account uses the wrong mint")]
    WrongMint,
    #[msg("Invalid parameters")]
    InvalidParams,
    #[msg("Arithmetic overflow")]
    Overflow,
    #[msg("Programme is not in voucher mode")]
    NotVoucherMode,
    #[msg("Recipient token account is required in cash mode")]
    MissingTokenAccount,
    #[msg("Vendor token account is not owned by the vendor")]
    WrongVendorAccount,
    #[msg("Refund token account is not owned by refund_to")]
    WrongRefundAccount,
    #[msg("Only the classic SPL Token program is supported")]
    UnsupportedTokenProgram,
    #[msg("The org admin cannot hold an operational role")]
    AdminCannotHoldRole,
    #[msg("This key's role has been revoked")]
    RoleRevoked,
    #[msg("This key does not hold the role this action needs")]
    WrongRole,
    #[msg("The person who planned a cycle cannot approve it")]
    PlannerCannotApprove,
    #[msg("The person who proposed a vendor cannot approve it")]
    ProposerCannotApprove,
    #[msg("Cycle is not awaiting approval")]
    CycleNotPlanned,
    #[msg("Cycle has not been approved")]
    CycleNotApproved,
    #[msg("Cycle is already closed")]
    CycleClosed,
    #[msg("Cycle window and grace have not ended")]
    CycleStillOpen,
    #[msg("Vendor is not awaiting approval")]
    VendorNotProposed,
    #[msg("The cycle of the unspent voucher must be supplied")]
    MissingVoucherCycle,
}
