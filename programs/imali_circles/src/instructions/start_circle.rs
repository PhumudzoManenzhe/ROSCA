use anchor_lang::prelude::*;
use anchor_lang::solana_program::hash;

use crate::errors::ImaliError;
use crate::events::CircleStarted;
use crate::state::{Circle, CircleStatus};

/// Reveal the order and salt, then start the clock.
///
/// The only way to change the payout order is to find a salt that hashes to the
/// published commitment — i.e. you cannot change it. Once active, the chain is the
/// clock: `next_payout_ts` is a timestamp, not a backend schedule.
#[derive(Accounts)]
pub struct StartCircle<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,

    #[account(mut, has_one = creator @ ImaliError::Unauthorized)]
    pub circle: Box<Account<'info, Circle>>,
}

pub fn handler(ctx: Context<StartCircle>, order: Vec<Pubkey>, salt: [u8; 32]) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let circle = &mut ctx.accounts.circle;

    require!(
        circle.status == CircleStatus::Forming,
        ImaliError::CircleNotForming
    );

    let n = circle.member_count as usize;
    require!(
        n >= 2 && n == circle.max_members as usize,
        ImaliError::CircleIncomplete
    );
    require!(order.len() == n, ImaliError::InvalidRotation);
    require!(
        circle.rotation_commitment != [0u8; 32],
        ImaliError::RotationNotCommitted
    );

    // `order` must be a permutation of the members that joined.
    for (i, key) in order.iter().enumerate() {
        require!(
            circle.rotation[..n].contains(key),
            ImaliError::InvalidRotation
        );
        for previous in order.iter().take(i) {
            require!(previous != key, ImaliError::InvalidRotation);
        }
    }

    // Verify the reveal against the commitment.
    let mut buffer: Vec<u8> = Vec::with_capacity(n * 32 + 32);
    for key in order.iter() {
        buffer.extend_from_slice(key.as_ref());
    }
    buffer.extend_from_slice(&salt);
    let digest = hash::hash(&buffer).to_bytes();
    require!(
        digest == circle.rotation_commitment,
        ImaliError::RotationCommitmentMismatch
    );

    for (i, key) in order.iter().enumerate() {
        circle.rotation[i] = *key;
    }
    circle.rotation_salt = salt;
    circle.status = CircleStatus::Active;
    circle.current_round = 0;
    // Round 0 is already funded: every member staked it at join.
    circle.round_paid = circle.member_count;
    circle.next_payout_ts = now
        .checked_add(circle.period_secs)
        .ok_or(ImaliError::MathOverflow)?;

    emit!(CircleStarted {
        circle: circle.key(),
        rotation: order,
        next_payout_ts: circle.next_payout_ts,
    });

    Ok(())
}
