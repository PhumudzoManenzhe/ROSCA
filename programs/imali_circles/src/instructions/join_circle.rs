use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::constants::*;
use crate::credit;
use crate::errors::ImaliError;
use crate::events::MemberJoined;
use crate::state::{Circle, CircleStatus, CreditRecord, Member};

/// Join a circle.
///
/// **The stake is the mechanism.** Joining transfers the round-0 contribution into
/// the vault immediately, so no member is ever inside a circle with nothing at
/// risk. Everything downstream — the late fee, the credit record — depends on that
/// first deposit existing.
#[derive(Accounts)]
pub struct JoinCircle<'info> {
    #[account(mut)]
    pub member_wallet: Signer<'info>,

    #[account(mut)]
    pub circle: Box<Account<'info, Circle>>,

    #[account(
        init,
        payer = member_wallet,
        space = MEMBER_SIZE,
        seeds = [MEMBER_SEED, circle.key().as_ref(), member_wallet.key().as_ref()],
        bump
    )]
    pub member: Box<Account<'info, Member>>,

    /// Soulbound, shared across every circle this wallet joins.
    #[account(
        init_if_needed,
        payer = member_wallet,
        space = CREDIT_SIZE,
        seeds = [CREDIT_SEED, member_wallet.key().as_ref()],
        bump
    )]
    pub credit: Box<Account<'info, CreditRecord>>,

    /// The member's token account, which must already exist.
    ///
    /// Anchor can only initialise an associated token account against a mint that
    /// is itself an account field; `circle.mint` is a field of another account, so
    /// `init_if_needed` cannot be used here. The caller therefore creates the ATA
    /// idempotently in the same transaction - `signAndSend` does this in the app,
    /// and the test setup does it with `getOrCreateAssociatedTokenAccount`.
    #[account(
        mut,
        token::mint = circle.mint,
        token::authority = member_wallet,
    )]
    pub member_token: Box<Account<'info, TokenAccount>>,

    /// CHECK: vault authority PDA; signs nothing here, only identifies the vault.
    #[account(seeds = [VAULT_SEED, circle.key().as_ref()], bump = circle.vault_bump)]
    pub vault_authority: UncheckedAccount<'info>,

    #[account(
        mut,
        token::mint = circle.mint,
        token::authority = vault_authority,
    )]
    pub vault: Box<Account<'info, TokenAccount>>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<JoinCircle>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let wallet = ctx.accounts.member_wallet.key();

    let circle_key = ctx.accounts.circle.key();
    let stake = ctx.accounts.circle.contribution;
    let index = ctx.accounts.circle.member_count;

    require!(
        ctx.accounts.circle.status == CircleStatus::Forming,
        ImaliError::CircleNotForming
    );
    require!(
        (index as usize) < ctx.accounts.circle.max_members as usize,
        ImaliError::CircleFull
    );

    // Stake: pay round 0 at join.
    token::transfer(
        CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.member_token.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.member_wallet.to_account_info(),
            },
        ),
        stake,
    )?;

    let member = &mut ctx.accounts.member;
    member.circle = circle_key;
    member.owner = wallet;
    member.index = index;
    member.paid_mask = 1; // round 0 is paid by this transfer
    member.rounds_missed = 0;
    member.rounds_on_time = 0;
    member.penalty_owed = 0;
    member.debt = 0;
    member.has_received = false;
    member.last_marked_round = SENTINEL_ROUND;
    member.joined_at = now;
    member.bump = ctx.bumps.member;

    let circle = &mut ctx.accounts.circle;
    circle.rotation[index as usize] = wallet;
    circle.member_count = index.checked_add(1).ok_or(ImaliError::MathOverflow)?;
    circle.round_paid = circle
        .round_paid
        .checked_add(1)
        .ok_or(ImaliError::MathOverflow)?;
    circle.total_contributed = circle
        .total_contributed
        .checked_add(stake)
        .ok_or(ImaliError::MathOverflow)?;

    let credit: &mut CreditRecord = &mut ctx.accounts.credit;
    if credit.owner != wallet {
        credit::initialise(credit, wallet, ctx.bumps.credit, now);
    }
    credit::record_payment(credit, stake, now);
    credit::emit_snapshot(credit, now);

    emit!(MemberJoined {
        circle: circle_key,
        member: wallet,
        index,
        stake,
        joined_at: now,
    });

    Ok(())
}
