//! Emitted on every state transition.
//!
//! The off-chain indexer (`services/indexer`) reads these to build the read model.
//! Nothing in the app depends on the indexer being alive — it is a cache.

use anchor_lang::prelude::*;

#[event]
pub struct CircleCreated {
    pub circle: Pubkey,
    pub creator: Pubkey,
    pub mint: Pubkey,
    pub contribution: u64,
    pub period_secs: i64,
    pub grace_secs: i64,
    pub max_members: u8,
    pub late_fee_bps: u16,
    pub created_at: i64,
}

#[event]
pub struct MemberJoined {
    pub circle: Pubkey,
    pub member: Pubkey,
    pub index: u8,
    pub stake: u64,
    pub joined_at: i64,
}

#[event]
pub struct RotationCommitted {
    pub circle: Pubkey,
    pub commitment: [u8; 32],
}

#[event]
pub struct CircleStarted {
    pub circle: Pubkey,
    pub rotation: Vec<Pubkey>,
    pub next_payout_ts: i64,
}

#[event]
pub struct ContributionMade {
    pub circle: Pubkey,
    pub member: Pubkey,
    pub round: u8,
    pub amount: u64,
    pub round_paid: u8,
    pub member_count: u8,
    pub paid_at: i64,
}

#[event]
pub struct MemberMarkedLate {
    pub circle: Pubkey,
    pub member: Pubkey,
    pub round: u8,
    /// Penalty applied, in base units.
    pub penalty: u64,
    /// Total still to be deducted from this member's future payout.
    pub penalty_owed: u64,
    /// Set when the member had already been paid and must settle in cash.
    pub debt: u64,
    pub marked_at: i64,
    /// True when the caller was the bounded agent rather than the creator.
    pub by_agent: bool,
}

#[event]
pub struct PayoutExecuted {
    pub circle: Pubkey,
    pub recipient: Pubkey,
    pub round: u8,
    /// Amount transferred to the recipient.
    pub payout: u64,
    /// Late fee held back from this payout.
    pub penalty_withheld: u64,
    /// Dividend swept to the final recipient (final round only).
    pub dividend: u64,
    pub next_payout_ts: i64,
    pub completed: bool,
    pub by_agent: bool,
    pub paid_at: i64,
}

#[event]
pub struct DebtSettled {
    pub circle: Pubkey,
    pub member: Pubkey,
    pub amount: u64,
    pub remaining: u64,
    pub settled_at: i64,
}

#[event]
pub struct CreditUpdated {
    pub owner: Pubkey,
    pub rounds_paid: u64,
    pub rounds_missed: u64,
    pub circles_completed: u64,
    pub on_time_streak: u32,
    pub score: u16,
    pub updated_at: i64,
}

#[event]
pub struct AgentPolicyInitialised {
    pub circle: Pubkey,
    pub agent: Pubkey,
    pub max_actions_per_epoch: u16,
    pub epoch_len: i64,
    pub expires_at: i64,
    pub allow_payout: bool,
    pub allow_mark_late: bool,
}

#[event]
pub struct AgentActionRecorded {
    pub circle: Pubkey,
    pub agent: Pubkey,
    pub actions_used: u16,
    pub max_actions_per_epoch: u16,
    pub recorded_at: i64,
}

#[event]
pub struct CircleClosed {
    pub circle: Pubkey,
    pub creator: Pubkey,
    pub total_contributed: u64,
    pub total_paid_out: u64,
    pub closed_at: i64,
}
