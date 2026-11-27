use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::constants::*;
use crate::errors::ImaliError;
use crate::events::CircleCreated;
use crate::state::{Circle, CircleStatus};

/// Creates a circle and its vault.
///
/// The vault is a plain SPL token account whose authority is the
/// `["vault", circle]` PDA. Nobody — not the creator, not the team, not the agent —
/// holds a key to it. The program signs outflows.
#[derive(Accounts)]
#[instruction(circle_id: u64)]
pub struct CreateCircle<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,

    /// The stablecoin this circle runs on.
    pub mint: Box<Account<'info, Mint>>,

    #[account(
        init,
        payer = creator,
        space = CIRCLE_SIZE,
        seeds = [CIRCLE_SEED, creator.key().as_ref(), &circle_id.to_le_bytes()],
        bump
    )]
    pub circle: Box<Account<'info, Circle>>,

    /// CHECK: PDA that owns the vault. Holds no data and is never deserialised;
    /// its only role is to sign SPL transfers.
    #[account(seeds = [VAULT_SEED, circle.key().as_ref()], bump)]
    pub vault_authority: UncheckedAccount<'info>,

    /// The vault is the associated token account of the `vault_authority` PDA. That
    /// makes its address derivable by anyone, which is what lets the client find it
    /// without a lookup table and stops a creator from pointing the circle at a
    /// vault they control.
    #[account(
        init,
        payer = creator,
        associated_token::mint = mint,
        associated_token::authority = vault_authority,
    )]
    pub vault: Box<Account<'info, TokenAccount>>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
}

pub fn handler(
    ctx: Context<CreateCircle>,
    circle_id: u64,
    name: String,
    contribution: u64,
    period_secs: i64,
    grace_secs: i64,
    max_members: u8,
    late_fee_bps: u16,
) -> Result<()> {
    let name_len = name.len();
    require!(
        name_len > 0 && name_len <= MAX_NAME_LEN,
        ImaliError::NameTooLong
    );
    require!(contribution > 0, ImaliError::InvalidContribution);
    require!(
        (MIN_PERIOD_SECS..=MAX_PERIOD_SECS).contains(&period_secs),
        ImaliError::InvalidPeriod
    );
    require!(
        (0..=MAX_PERIOD_SECS).contains(&grace_secs),
        ImaliError::InvalidPeriod
    );
    require!(
        max_members >= 2 && (max_members as usize) <= MAX_MEMBERS,
        ImaliError::InvalidMaxMembers
    );
    require!(late_fee_bps <= MAX_LATE_FEE_BPS, ImaliError::InvalidLateFee);

    let now = Clock::get()?.unix_timestamp;
    let creator = ctx.accounts.creator.key();
    let mint = ctx.accounts.mint.key();

    let circle = &mut ctx.accounts.circle;

    circle.creator = creator;
    circle.mint = mint;
    circle.circle_id = circle_id;
    circle.name = name;
    circle.contribution = contribution;
    circle.period_secs = period_secs;
    circle.grace_secs = grace_secs;
    circle.max_members = max_members;
    circle.member_count = 0;
    circle.late_fee_bps = late_fee_bps;
    circle.current_round = 0;
    circle.round_paid = 0;
    circle.rotation = [Pubkey::default(); MAX_MEMBERS];
    circle.rotation_commitment = [0u8; 32];
    circle.rotation_salt = [0u8; 32];
    circle.next_payout_ts = 0;
    circle.penalty_pool = 0;
    circle.total_contributed = 0;
    circle.total_paid_out = 0;
    circle.created_at = now;
    circle.bump = ctx.bumps.circle;
    circle.vault_bump = ctx.bumps.vault_authority;
    circle.status = CircleStatus::Forming;

    emit!(CircleCreated {
        circle: circle.key(),
        creator,
        mint,
        contribution,
        period_secs,
        grace_secs,
        max_members,
        late_fee_bps,
        created_at: now,
    });

    Ok(())
}
