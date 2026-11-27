use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::constants::*;
use crate::errors::ImaliError;
use crate::events::DebtSettled;
use crate::state::{Circle, CircleStatus, Member};

/// Settle a penalty that could not be deducted from a payout.
///
/// This case only exists when a member is marked late *after* they have already
/// received the pot — there is no future payout to take it from. Rather than let
/// the group absorb the loss, the penalty becomes a debt that must be repaid
/// before the circle closes.
///
/// Only callable while the circle is `Active`. That restriction is what keeps the
/// vault reachable at zero: a settled debt lands in `penalty_pool`, which the final
/// `execute_payout` sweeps to the last recipient. If we allowed settlement after
/// completion the cash would arrive with no round left to disburse it, and
/// `close_circle` would be blocked forever. Any debt still outstanding at
/// completion is therefore written off — and the miss is already on the debtor's
/// `CreditRecord`, which is the durable consequence.
#[derive(Accounts)]
pub struct SettleDebt<'info> {
    #[account(mut)]
    pub member_wallet: Signer<'info>,

    #[account(mut)]
    pub circle: Box<Account<'info, Circle>>,

    /// Bound to `member_wallet` by derivation; see `contribute` for why there is no
    /// `has_one` here.
    #[account(
        mut,
        seeds = [MEMBER_SEED, circle.key().as_ref(), member_wallet.key().as_ref()],
        bump = member.bump,
    )]
    pub member: Box<Account<'info, Member>>,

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

pub fn handler(ctx: Context<SettleDebt>, amount: u64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let outstanding = ctx.accounts.member.debt;

    require!(
        ctx.accounts.circle.status == CircleStatus::Active,
        ImaliError::CircleNotActive
    );
    require!(outstanding > 0, ImaliError::NoDebt);
    require!(
        amount > 0 && amount <= outstanding,
        ImaliError::DebtOverpayment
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
    member.debt = member
        .debt
        .checked_sub(amount)
        .ok_or(ImaliError::MathOverflow)?;

    let circle = &mut ctx.accounts.circle;
    circle.penalty_pool = circle
        .penalty_pool
        .checked_add(amount)
        .ok_or(ImaliError::MathOverflow)?;

    emit!(DebtSettled {
        circle: circle.key(),
        member: member.owner,
        amount,
        remaining: member.debt,
        settled_at: now,
    });

    Ok(())
}
