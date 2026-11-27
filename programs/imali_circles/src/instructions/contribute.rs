use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::constants::*;
use crate::credit;
use crate::errors::ImaliError;
use crate::events::ContributionMade;
use crate::state::{Circle, CircleStatus, CreditRecord, Member};

/// Pay one round's contribution.
///
/// Idempotent per (member, round): the round is recorded as a bit in
/// `Member.paid_mask`, so a second payment for the same round is rejected by a
/// bitwise test rather than by trusting the caller.
#[derive(Accounts)]
pub struct Contribute<'info> {
    #[account(mut)]
    pub member_wallet: Signer<'info>,

    #[account(mut)]
    pub circle: Box<Account<'info, Circle>>,

    /// The seeds already prove this member account belongs to `member_wallet` and
    /// this circle: the PDA is derived from both. A `has_one` on top of that would
    /// be checking the same fact twice.
    #[account(
        mut,
        seeds = [MEMBER_SEED, circle.key().as_ref(), member_wallet.key().as_ref()],
        bump = member.bump,
    )]
    pub member: Box<Account<'info, Member>>,

    #[account(
        init_if_needed,
        payer = member_wallet,
        space = CREDIT_SIZE,
        seeds = [CREDIT_SEED, member_wallet.key().as_ref()],
        bump
    )]
    pub credit: Box<Account<'info, CreditRecord>>,

    /// The member's token account, which must already exist - see `join_circle`
    /// for why `init_if_needed` cannot be used against `circle.mint`.
    #[account(
        mut,
        token::mint = circle.mint,
        token::authority = member_wallet,
    )]
    pub member_token: Box<Account<'info, TokenAccount>>,

    /// CHECK: vault authority PDA.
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

pub fn handler(ctx: Context<Contribute>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;

    require!(
        ctx.accounts.circle.status == CircleStatus::Active,
        ImaliError::CircleNotActive
    );
    require!(
        ctx.accounts.member.circle == ctx.accounts.circle.key(),
        ImaliError::NotMember
    );

    let round = ctx.accounts.circle.current_round;
    let amount = ctx.accounts.circle.contribution;

    require!(
        !ctx.accounts.member.has_paid_round(round),
        ImaliError::AlreadyPaidThisRound
    );

    token::transfer(
        CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.member_token.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.member_wallet.to_account_info(),
            },
        ),
        amount,
    )?;

    let member = &mut ctx.accounts.member;
    member.mark_paid_round(round);
    member.rounds_on_time = member.rounds_on_time.saturating_add(1);

    let circle = &mut ctx.accounts.circle;
    circle.round_paid = circle
        .round_paid
        .checked_add(1)
        .ok_or(ImaliError::MathOverflow)?;
    circle.total_contributed = circle
        .total_contributed
        .checked_add(amount)
        .ok_or(ImaliError::MathOverflow)?;

    let credit_record: &mut CreditRecord = &mut ctx.accounts.credit;
    credit::record_payment(credit_record, amount, now);
    credit::emit_snapshot(credit_record, now);

    emit!(ContributionMade {
        circle: circle.key(),
        member: member.owner,
        round,
        amount,
        round_paid: circle.round_paid,
        member_count: circle.member_count,
        paid_at: now,
    });

    Ok(())
}
