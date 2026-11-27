use anchor_lang::prelude::*;
use anchor_spl::token::{self, CloseAccount, Token, TokenAccount};

use crate::constants::*;
use crate::errors::ImaliError;
use crate::events::CircleClosed;
use crate::state::{Circle, CircleStatus};

/// Close a completed circle and reclaim rent.
///
/// Deliberately refuses to run while the vault is non-empty: there is no admin
/// withdrawal path in this program, and this instruction is not allowed to become
/// one. Any residual must have been paid out by `execute_payout`.
#[derive(Accounts)]
pub struct CloseCircle<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,

    #[account(
        mut,
        close = creator,
        has_one = creator @ ImaliError::Unauthorized,
    )]
    pub circle: Box<Account<'info, Circle>>,

    /// CHECK: vault authority PDA — signs the token account close.
    #[account(seeds = [VAULT_SEED, circle.key().as_ref()], bump = circle.vault_bump)]
    pub vault_authority: UncheckedAccount<'info>,

    #[account(
        mut,
        token::mint = circle.mint,
        token::authority = vault_authority,
    )]
    pub vault: Box<Account<'info, TokenAccount>>,

    pub token_program: Program<'info, Token>,
}

pub fn handler(ctx: Context<CloseCircle>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let circle = &ctx.accounts.circle;

    require!(
        circle.status == CircleStatus::Completed,
        ImaliError::CircleNotActive
    );
    require!(ctx.accounts.vault.amount == 0, ImaliError::VaultNotEmpty);

    let circle_key = circle.key();
    let creator = circle.creator;
    let total_contributed = circle.total_contributed;
    let total_paid_out = circle.total_paid_out;
    let vault_bump = circle.vault_bump;
    let signer_seeds: &[&[u8]] = &[VAULT_SEED, circle_key.as_ref(), &[vault_bump]];

    token::close_account(CpiContext::new_with_signer(
        ctx.accounts.token_program.to_account_info(),
        CloseAccount {
            account: ctx.accounts.vault.to_account_info(),
            destination: ctx.accounts.creator.to_account_info(),
            authority: ctx.accounts.vault_authority.to_account_info(),
        },
        &[signer_seeds],
    ))?;

    emit!(CircleClosed {
        circle: circle_key,
        creator,
        total_contributed,
        total_paid_out,
        closed_at: now,
    });

    Ok(())
}
