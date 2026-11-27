use anchor_lang::prelude::*;

use crate::errors::ImaliError;
use crate::events::RotationCommitted;
use crate::state::{Circle, CircleStatus};

/// Publish `sha256(order || salt)` before the circle starts.
///
/// This is the trust fix for the single biggest dispute in a real stokvel: who gets
/// paid first. The creator chooses the order *before* anyone has demonstrated
/// reliability, then cannot change it.
#[derive(Accounts)]
pub struct CommitRotation<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,

    #[account(mut, has_one = creator @ ImaliError::Unauthorized)]
    pub circle: Box<Account<'info, Circle>>,
}

pub fn handler(ctx: Context<CommitRotation>, commitment: [u8; 32]) -> Result<()> {
    require!(
        ctx.accounts.circle.status == CircleStatus::Forming,
        ImaliError::CircleNotForming
    );
    require!(
        ctx.accounts.circle.member_count == ctx.accounts.circle.max_members,
        ImaliError::CircleIncomplete
    );
    require!(
        commitment != [0u8; 32],
        ImaliError::RotationNotCommitted
    );

    let circle = &mut ctx.accounts.circle;
    circle.rotation_commitment = commitment;

    emit!(RotationCommitted {
        circle: circle.key(),
        commitment,
    });

    Ok(())
}
