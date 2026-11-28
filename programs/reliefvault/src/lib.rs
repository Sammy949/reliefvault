use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token_interface::{
    transfer_checked, Mint, TokenAccount, TokenInterface, TransferChecked,
};

declare_id!("GtFgZ4kroj12dYtPUvaZzYbWAfGFXdUXuG3C44iDxCT2");

pub const PROGRAM_SEED: &[u8] = b"program";
pub const RECIPIENT_SEED: &[u8] = b"recipient";
pub const VENDOR_SEED: &[u8] = b"vendor";

#[program]
pub mod reliefvault {
    use super::*;

    /// NGO creates an aid programme. `refund_to` (the donor) is fixed here and
    /// can never be changed: leftover funds can only go back to it.
    pub fn create_program(
        ctx: Context<CreateProgram>,
        program_seed: u64,
        entitlement_per_cycle: u64,
        cycle_length_secs: i64,
        end_ts: i64,
        grace_secs: i64,
        voucher_mode: bool,
        refund_to: Pubkey,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(entitlement_per_cycle > 0, ReliefError::InvalidParams);
        require!(cycle_length_secs > 0, ReliefError::InvalidParams);
        // Grace must be shorter than a cycle so only the previous cycle can be caught up.
        require!(
            grace_secs >= 0 && grace_secs < cycle_length_secs,
            ReliefError::InvalidParams
        );
        require!(end_ts > now, ReliefError::InvalidParams);

        let p = &mut ctx.accounts.aid_program;
        p.authority = ctx.accounts.authority.key();
        p.mint = ctx.accounts.mint.key();
        p.refund_to = refund_to;
        p.program_seed = program_seed;
        p.entitlement_per_cycle = entitlement_per_cycle;
        p.cycle_length_secs = cycle_length_secs;
        p.start_ts = now;
        p.end_ts = end_ts;
        p.grace_secs = grace_secs;
        p.voucher_mode = voucher_mode;
        p.closed = false;
        p.recipient_count = 0;
        p.total_funded = 0;
        p.total_claimed = 0;
        p.total_redeemed = 0;
        p.total_refunded = 0;
        p.outstanding_vouchers = 0;
        p.bump = ctx.bumps.aid_program;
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

    pub fn enrol_recipient(ctx: Context<EnrolRecipient>, wallet: Pubkey) -> Result<()> {
        require!(!ctx.accounts.aid_program.closed, ReliefError::ProgramClosed);
        let r = &mut ctx.accounts.recipient;
        r.aid_program = ctx.accounts.aid_program.key();
        r.wallet = wallet;
        r.active = true;
        r.last_claimed_cycle = -1;
        r.total_claimed = 0;
        r.voucher_balance = 0;
        r.voucher_cycle = -1;
        r.bump = ctx.bumps.recipient;
        let p = &mut ctx.accounts.aid_program;
        p.recipient_count = p.recipient_count.checked_add(1).ok_or(ReliefError::Overflow)?;
        emit!(Enrolled { aid_program: p.key(), wallet });
        Ok(())
    }

    pub fn set_recipient_active(ctx: Context<SetRecipientActive>, active: bool) -> Result<()> {
        let r = &mut ctx.accounts.recipient;
        r.active = active;
        if !active {
            // A deactivated recipient loses any unspent voucher; release its reservation.
            let p = &mut ctx.accounts.aid_program;
            p.outstanding_vouchers = p.outstanding_vouchers.saturating_sub(r.voucher_balance);
            r.voucher_balance = 0;
        }
        Ok(())
    }

    pub fn approve_vendor(ctx: Context<ApproveVendor>, wallet: Pubkey) -> Result<()> {
        require!(!ctx.accounts.aid_program.closed, ReliefError::ProgramClosed);
        let v = &mut ctx.accounts.vendor;
        v.aid_program = ctx.accounts.aid_program.key();
        v.wallet = wallet;
        v.approved = true;
        v.total_redeemed = 0;
        v.redemption_count = 0;
        v.bump = ctx.bumps.vendor;
        emit!(VendorApproved { aid_program: v.aid_program, wallet });
        Ok(())
    }

    pub fn set_vendor_approved(ctx: Context<SetVendorApproved>, approved: bool) -> Result<()> {
        ctx.accounts.vendor.approved = approved;
        Ok(())
    }

    /// Recipient claims their entitlement for `cycle`: the current cycle, or the
    /// previous one while still inside its grace window. Once per cycle.
    pub fn claim(ctx: Context<Claim>, cycle: i64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let p = &ctx.accounts.aid_program;
        require!(!p.closed, ReliefError::ProgramClosed);
        let r = &ctx.accounts.recipient;
        require!(r.active, ReliefError::NotEnrolled);
        require!(cycle > r.last_claimed_cycle, ReliefError::AlreadyClaimedThisCycle);
        require!(p.cycle_claimable(cycle, now)?, ReliefError::CycleNotClaimable);

        let amount = p.entitlement_per_cycle;
        let voucher_mode = p.voucher_mode;

        if voucher_mode {
            // Vouchers never leave the vault, so a lapsed voucher is clawed back automatically.
            // Any leftover from this recipient's previous voucher lapses now; then the vault
            // must cover every outstanding voucher plus this one.
            let leftover = ctx.accounts.recipient.voucher_balance;
            let p = &mut ctx.accounts.aid_program;
            let outstanding = p.outstanding_vouchers.saturating_sub(leftover);
            let needed = outstanding.checked_add(amount).ok_or(ReliefError::Overflow)?;
            require!(ctx.accounts.vault.amount >= needed, ReliefError::VaultInsufficient);
            p.outstanding_vouchers = needed;
            let r = &mut ctx.accounts.recipient;
            r.voucher_balance = amount;
            r.voucher_cycle = cycle;
        } else {
            let p = &ctx.accounts.aid_program;
            let free = ctx.accounts.vault.amount.saturating_sub(p.outstanding_vouchers);
            require!(free >= amount, ReliefError::VaultInsufficient);
            let dest = ctx
                .accounts
                .recipient_token
                .as_ref()
                .ok_or(ReliefError::MissingTokenAccount)?;
            ctx.accounts.aid_program.pay_from_vault(
                &ctx.accounts.vault,
                &ctx.accounts.mint,
                &dest.to_account_info(),
                &ctx.accounts.aid_program.to_account_info(),
                &ctx.accounts.token_program,
                amount,
            )?;
        }

        let r = &mut ctx.accounts.recipient;
        r.last_claimed_cycle = cycle;
        r.total_claimed = r.total_claimed.checked_add(amount).ok_or(ReliefError::Overflow)?;
        let p = &mut ctx.accounts.aid_program;
        p.total_claimed = p.total_claimed.checked_add(amount).ok_or(ReliefError::Overflow)?;
        emit!(Claimed {
            aid_program: p.key(),
            recipient: r.wallet,
            amount,
            cycle,
            voucher: voucher_mode,
        });
        Ok(())
    }

    /// Voucher mode: recipient pays an approved vendor from their voucher.
    /// The vendor is paid from the vault in the same transaction.
    pub fn redeem(ctx: Context<Redeem>, amount: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let p = &ctx.accounts.aid_program;
        require!(p.voucher_mode, ReliefError::NotVoucherMode);
        require!(!p.closed, ReliefError::ProgramClosed);
        require!(amount > 0, ReliefError::InvalidParams);
        require!(ctx.accounts.vendor.approved, ReliefError::VendorNotApproved);
        let r = &ctx.accounts.recipient;
        require!(r.active, ReliefError::NotEnrolled);
        require!(r.voucher_cycle >= 0, ReliefError::InsufficientVoucher);
        require!(now < p.window_end(r.voucher_cycle)?, ReliefError::VoucherExpired);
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

        let cycle = ctx.accounts.recipient.voucher_cycle;
        let r = &mut ctx.accounts.recipient;
        r.voucher_balance -= amount; // checked above: amount <= balance
        let v = &mut ctx.accounts.vendor;
        v.total_redeemed = v.total_redeemed.checked_add(amount).ok_or(ReliefError::Overflow)?;
        v.redemption_count = v.redemption_count.checked_add(1).ok_or(ReliefError::Overflow)?;
        let p = &mut ctx.accounts.aid_program;
        p.total_redeemed = p.total_redeemed.checked_add(amount).ok_or(ReliefError::Overflow)?;
        p.outstanding_vouchers = p.outstanding_vouchers.saturating_sub(amount);
        emit!(Redeemed {
            aid_program: p.key(),
            vendor: v.wallet,
            recipient: r.wallet,
            amount,
            cycle,
        });
        Ok(())
    }

    /// NGO ends the programme early. Leftover funds can then only go to refund_to.
    pub fn close_program(ctx: Context<CloseProgram>) -> Result<()> {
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
        p.total_refunded = p.total_refunded.checked_add(amount).ok_or(ReliefError::Overflow)?;
        emit!(Refunded { aid_program: p.key(), refund_to: p.refund_to, amount });
        Ok(())
    }
}

// ---------- state ----------

#[account]
#[derive(InitSpace)]
pub struct AidProgram {
    pub authority: Pubkey,
    pub mint: Pubkey,
    pub refund_to: Pubkey,
    pub program_seed: u64,
    pub entitlement_per_cycle: u64,
    pub cycle_length_secs: i64,
    pub start_ts: i64,
    pub end_ts: i64,
    pub grace_secs: i64,
    pub voucher_mode: bool,
    pub closed: bool,
    pub recipient_count: u64,
    pub total_funded: u64,
    pub total_claimed: u64,
    pub total_redeemed: u64,
    pub total_refunded: u64,
    /// Voucher value issued but not yet redeemed (voucher mode). Reserved in the vault.
    pub outstanding_vouchers: u64,
    pub bump: u8,
}

impl AidProgram {
    fn cycle_start(&self, cycle: i64) -> Result<i64> {
        let off = cycle
            .checked_mul(self.cycle_length_secs)
            .ok_or(ReliefError::Overflow)?;
        Ok(self.start_ts.checked_add(off).ok_or(ReliefError::Overflow)?)
    }

    /// End of cycle `c`'s window, including grace.
    pub fn window_end(&self, cycle: i64) -> Result<i64> {
        let next = cycle.checked_add(1).ok_or(ReliefError::Overflow)?;
        Ok(self
            .cycle_start(next)?
            .checked_add(self.grace_secs)
            .ok_or(ReliefError::Overflow)?)
    }

    /// A cycle is claimable if it started before the programme ended, has begun,
    /// and we're still inside its window (cycle length + grace). Because grace is
    /// shorter than a cycle, this allows only the current cycle or a catch-up on
    /// the previous one.
    pub fn cycle_claimable(&self, cycle: i64, now: i64) -> Result<bool> {
        if cycle < 0 {
            return Ok(false);
        }
        let start = self.cycle_start(cycle)?;
        if start >= self.end_ts || now < start {
            return Ok(false);
        }
        Ok(now < self.window_end(cycle)?)
    }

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
        let seeds: &[&[u8]] = &[
            PROGRAM_SEED,
            self.authority.as_ref(),
            &seed_bytes,
            &[self.bump],
        ];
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
pub struct Recipient {
    pub aid_program: Pubkey,
    pub wallet: Pubkey,
    pub active: bool,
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
    pub approved: bool,
    pub total_redeemed: u64,
    pub redemption_count: u64,
    pub bump: u8,
}

// ---------- accounts ----------

#[derive(Accounts)]
#[instruction(program_seed: u64)]
pub struct CreateProgram<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + AidProgram::INIT_SPACE,
        seeds = [PROGRAM_SEED, authority.key().as_ref(), &program_seed.to_le_bytes()],
        bump
    )]
    pub aid_program: Account<'info, AidProgram>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        init,
        payer = authority,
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
#[instruction(wallet: Pubkey)]
pub struct EnrolRecipient<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(mut, has_one = authority @ ReliefError::Unauthorized)]
    pub aid_program: Account<'info, AidProgram>,
    #[account(
        init,
        payer = authority,
        space = 8 + Recipient::INIT_SPACE,
        seeds = [RECIPIENT_SEED, aid_program.key().as_ref(), wallet.as_ref()],
        bump
    )]
    pub recipient: Account<'info, Recipient>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SetRecipientActive<'info> {
    pub authority: Signer<'info>,
    #[account(mut, has_one = authority @ ReliefError::Unauthorized)]
    pub aid_program: Account<'info, AidProgram>,
    #[account(
        mut,
        seeds = [RECIPIENT_SEED, aid_program.key().as_ref(), recipient.wallet.as_ref()],
        bump = recipient.bump,
    )]
    pub recipient: Account<'info, Recipient>,
}

#[derive(Accounts)]
#[instruction(wallet: Pubkey)]
pub struct ApproveVendor<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(has_one = authority @ ReliefError::Unauthorized)]
    pub aid_program: Account<'info, AidProgram>,
    #[account(
        init,
        payer = authority,
        space = 8 + Vendor::INIT_SPACE,
        seeds = [VENDOR_SEED, aid_program.key().as_ref(), wallet.as_ref()],
        bump
    )]
    pub vendor: Account<'info, Vendor>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SetVendorApproved<'info> {
    pub authority: Signer<'info>,
    #[account(has_one = authority @ ReliefError::Unauthorized)]
    pub aid_program: Account<'info, AidProgram>,
    #[account(
        mut,
        seeds = [VENDOR_SEED, aid_program.key().as_ref(), vendor.wallet.as_ref()],
        bump = vendor.bump,
    )]
    pub vendor: Account<'info, Vendor>,
}

#[derive(Accounts)]
pub struct Claim<'info> {
    /// The enrolled recipient. Fees can be paid by a separate sponsor.
    pub wallet: Signer<'info>,
    #[account(mut, has_one = mint @ ReliefError::WrongMint)]
    pub aid_program: Account<'info, AidProgram>,
    #[account(
        mut,
        seeds = [RECIPIENT_SEED, aid_program.key().as_ref(), wallet.key().as_ref()],
        bump = recipient.bump,
    )]
    pub recipient: Account<'info, Recipient>,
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
pub struct Redeem<'info> {
    pub wallet: Signer<'info>,
    #[account(mut, has_one = mint @ ReliefError::WrongMint)]
    pub aid_program: Account<'info, AidProgram>,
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
    pub authority: Signer<'info>,
    #[account(mut, has_one = authority @ ReliefError::Unauthorized)]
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
pub struct Funded { pub aid_program: Pubkey, pub funder: Pubkey, pub amount: u64 }
#[event]
pub struct Enrolled { pub aid_program: Pubkey, pub wallet: Pubkey }
#[event]
pub struct VendorApproved { pub aid_program: Pubkey, pub wallet: Pubkey }
#[event]
pub struct Claimed { pub aid_program: Pubkey, pub recipient: Pubkey, pub amount: u64, pub cycle: i64, pub voucher: bool }
#[event]
pub struct Redeemed { pub aid_program: Pubkey, pub vendor: Pubkey, pub recipient: Pubkey, pub amount: u64, pub cycle: i64 }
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
    #[msg("Only the programme authority can do this")]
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
}
