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

/// `sha256(order || salt)` - the exact digest `commit_rotation` published.
///
/// Kept as a function rather than inlined into the handler so the property the
/// whole rotation depends on can be tested without a runtime: reordering the queue
/// changes this value, and a creator cannot reorder the queue without being able to
/// find a second salt that hashes to the same 32 bytes.
pub fn commitment_for(order: &[Pubkey], salt: &[u8; 32]) -> [u8; 32] {
    let mut buffer: Vec<u8> = Vec::with_capacity(order.len() * 32 + 32);
    for key in order {
        buffer.extend_from_slice(key.as_ref());
    }
    buffer.extend_from_slice(salt);
    hash::hash(&buffer).to_bytes()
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
    let digest = commitment_for(&order, &salt);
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

#[cfg(test)]
mod tests {
    use super::*;

    fn four_members() -> Vec<Pubkey> {
        let mut members = Vec::new();
        for byte in [1u8, 2, 3, 4] {
            members.push(Pubkey::new_from_array([byte; 32]));
        }
        members
    }

    /// The one property the rotation depends on: the order that runs is the order
    /// that was published, because changing it changes the digest.
    #[test]
    fn reordering_the_queue_changes_the_commitment() {
        let salt = [5u8; 32];
        let committed = commitment_for(&four_members(), &salt);

        assert_eq!(
            committed,
            commitment_for(&four_members(), &salt),
            "the honest reveal must reproduce the commitment exactly"
        );

        let mut swapped = four_members();
        swapped.swap(0, 3);
        assert_ne!(
            committed,
            commitment_for(&swapped, &salt),
            "a reordered queue must not hash to the same commitment"
        );

        assert_ne!(
            committed,
            commitment_for(&four_members(), &[6u8; 32]),
            "a different salt must not hash to the same commitment"
        );
    }

    /// The wire format matters: the client hashes the concatenated keys followed by
    /// the salt, and a change to that layout would silently invalidate every
    /// commitment already published by `tests/imali_circles.ts`.
    #[test]
    fn the_digest_is_sha256_over_the_keys_then_the_salt() {
        let salt = [5u8; 32];
        let keys = four_members();
        let concatenated: Vec<u8> = keys.iter().flat_map(|key| key.to_bytes()).collect();

        assert_eq!(
            commitment_for(&keys, &salt),
            hash::hashv(&[concatenated.as_slice(), salt.as_slice()]).to_bytes(),
            "sha256(keys || salt), the same bytes the TypeScript suite hashes"
        );
    }
}
