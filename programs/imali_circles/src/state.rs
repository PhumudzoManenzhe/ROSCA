use anchor_lang::prelude::*;

use crate::constants::{BPS_DENOMINATOR, MAX_MEMBERS, SENTINEL_ROUND};
use crate::errors::ImaliError;

/// Lifecycle of a circle.
///
/// `Forming`  — accepting members, rotation not yet fixed.
/// `Active`   — rotation revealed, rounds running.
/// `Completed`— every member has been paid exactly once.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum CircleStatus {
    Forming,
    Active,
    Completed,
}

impl Default for CircleStatus {
    fn default() -> Self {
        CircleStatus::Forming
    }
}

/// What a `AgentPolicy` is allowed to authorise.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum PolicyAction {
    Payout,
    MarkLate,
}

/// A rotating savings circle.
///
/// The account holds the *rules*; it never holds funds. Contributions live in a
/// separate SPL token vault owned by the `["vault", circle]` PDA, and the only
/// instruction that can move them out is `execute_payout`, which derives its
/// recipient from `rotation[current_round]` — never from an argument.
#[account]
pub struct Circle {
    /// Wallet that created the circle. May commit the rotation and close the circle.
    pub creator: Pubkey,
    /// SPL mint every contribution and payout uses.
    pub mint: Pubkey,
    /// Client-supplied id, part of the PDA seed so one creator can run many circles.
    pub circle_id: u64,
    /// Human-readable name (max 32 bytes).
    pub name: String,
    /// Fixed contribution per member per round, in mint base units.
    pub contribution: u64,
    /// Length of one round, in seconds. The chain is the clock.
    pub period_secs: i64,
    /// Extra time after the deadline before an under-funded round may pay out anyway.
    pub grace_secs: i64,
    /// Number of members required to start.
    pub max_members: u8,
    /// Members that have joined.
    pub member_count: u8,
    /// Late fee in basis points of `contribution`.
    pub late_fee_bps: u16,
    /// Index into `rotation` of the member currently due to be paid.
    pub current_round: u8,
    /// How many members have paid `current_round`. Comparing this to
    /// `member_count` is how `execute_payout` knows the round is funded.
    pub round_paid: u8,
    /// Payout order. Commit-revealed so the creator cannot re-order the queue
    /// after seeing who is reliable.
    pub rotation: [Pubkey; MAX_MEMBERS],
    /// `sha256(order || salt)`, published while forming.
    pub rotation_commitment: [u8; 32],
    /// Revealed at `start_circle` and verified against the commitment.
    pub rotation_salt: [u8; 32],
    /// Unix timestamp at which the current round may be paid out.
    pub next_payout_ts: i64,
    /// Penalties already deducted from payouts, held back for the final recipient
    /// as a dividend. Never withdrawn by the creator.
    pub penalty_pool: u64,
    /// Lifetime contributions through this circle.
    pub total_contributed: u64,
    /// Lifetime payouts from this circle.
    pub total_paid_out: u64,
    /// Creation timestamp.
    pub created_at: i64,
    pub bump: u8,
    /// Bump of the `["vault", circle]` authority PDA.
    pub vault_bump: u8,
    pub status: CircleStatus,
}

impl Circle {
    pub fn is_forming(&self) -> bool {
        self.status == CircleStatus::Forming
    }

    pub fn is_active(&self) -> bool {
        self.status == CircleStatus::Active
    }

    pub fn is_completed(&self) -> bool {
        self.status == CircleStatus::Completed
    }

    /// Members that have joined, in join order.
    pub fn members(&self) -> &[Pubkey] {
        &self.rotation[..self.member_count as usize]
    }

    /// The member due to be paid this round, if any.
    pub fn recipient(&self) -> Option<Pubkey> {
        let round = self.current_round as usize;
        if round < self.member_count as usize {
            Some(self.rotation[round])
        } else {
            None
        }
    }

    pub fn is_member(&self, key: &Pubkey) -> bool {
        self.members().iter().any(|member| member == key)
    }

    /// Late fee in base units, rounded down.
    pub fn late_fee_for(&self, contribution: u64) -> Result<u64> {
        let product = (contribution as u128)
            .checked_mul(self.late_fee_bps as u128)
            .ok_or(ImaliError::MathOverflow)?;
        let fee = product
            .checked_div(BPS_DENOMINATOR as u128)
            .ok_or(ImaliError::MathOverflow)?;
        u64::try_from(fee).map_err(|_| ImaliError::MathOverflow.into())
    }

    /// True once the final round has been paid.
    pub fn is_final_round(&self) -> bool {
        (self.current_round as usize) + 1 >= self.member_count as usize
    }
}

/// A wallet's membership of one circle.
#[account]
pub struct Member {
    pub circle: Pubkey,
    pub owner: Pubkey,
    /// Position in `Circle.rotation` at join time.
    pub index: u8,
    /// Bitmap: bit `n` set means round `n` has been paid. Rounds are capped at
    /// `MAX_MEMBERS` (10), so a u16 can never overflow.
    pub paid_mask: u16,
    pub rounds_missed: u8,
    pub rounds_on_time: u8,
    /// Penalty accrued but not yet deducted, because this member's payout is
    /// still ahead of them.
    pub penalty_owed: u64,
    /// Penalty accrued *after* this member was paid, so there is no future payout
    /// to deduct from. Must be settled in cash.
    pub debt: u64,
    pub has_received: bool,
    /// Round index this member was last marked late for (`SENTINEL_ROUND` = never).
    pub last_marked_round: u16,
    pub joined_at: i64,
    pub bump: u8,
}

impl Member {
    pub fn has_paid_round(&self, round: u8) -> bool {
        self.paid_mask & (1u16 << round) != 0
    }

    pub fn mark_paid_round(&mut self, round: u8) {
        self.paid_mask |= 1u16 << round;
    }

    pub fn was_marked_late_this_round(&self, round: u8) -> bool {
        self.last_marked_round == round as u16
    }

    pub fn reset_for_new_circle(&mut self) {
        self.paid_mask = 0;
        self.last_marked_round = SENTINEL_ROUND;
    }
}

impl Default for Member {
    fn default() -> Self {
        Self {
            circle: Pubkey::default(),
            owner: Pubkey::default(),
            index: 0,
            paid_mask: 0,
            rounds_missed: 0,
            rounds_on_time: 0,
            penalty_owed: 0,
            debt: 0,
            has_received: false,
            last_marked_round: SENTINEL_ROUND,
            joined_at: 0,
            bump: 0,
        }
    }
}

/// Portable, soulbound savings history.
///
/// One per wallet, across every circle, and it is a PDA — so there is no transfer
/// instruction to forget to disable. This is the account a lending protocol reads.
#[account]
pub struct CreditRecord {
    pub owner: Pubkey,
    pub rounds_paid: u64,
    pub rounds_missed: u64,
    pub circles_completed: u64,
    pub on_time_streak: u32,
    pub best_streak: u32,
    /// Total value moved in base units.
    pub volume: u64,
    /// 0–1000, derived from the fields above (see `credit::compute_score`).
    pub score: u16,
    pub last_activity: i64,
    pub bump: u8,
}

impl Default for CreditRecord {
    fn default() -> Self {
        Self {
            owner: Pubkey::default(),
            rounds_paid: 0,
            rounds_missed: 0,
            circles_completed: 0,
            on_time_streak: 0,
            best_streak: 0,
            volume: 0,
            score: 0,
            last_activity: 0,
            bump: 0,
        }
    }
}

/// On-chain caps for the treasurer agent.
///
/// The agent holds its own keypair. This account — not a backend promise — is what
/// bounds it: which actions it may trigger, how many per epoch, and when the
/// authorisation expires. Because `execute_payout` derives the recipient from the
/// rotation, no amount of agent authority can redirect a vault payment.
#[account]
pub struct AgentPolicy {
    pub circle: Pubkey,
    pub agent: Pubkey,
    pub max_actions_per_epoch: u16,
    pub actions_used: u16,
    pub epoch_start: i64,
    pub epoch_len: i64,
    pub expires_at: i64,
    pub allow_payout: bool,
    pub allow_mark_late: bool,
    pub bump: u8,
}

impl AgentPolicy {
    /// Rolls the epoch window forward if it has elapsed.
    pub fn refresh_epoch(&mut self, now: i64) {
        if now.saturating_sub(self.epoch_start) >= self.epoch_len {
            self.epoch_start = now;
            self.actions_used = 0;
        }
    }

    /// Stateless checks: right circle, right signer, still valid, action allowed.
    pub fn authorize(
        &self,
        circle: &Pubkey,
        signer: &Pubkey,
        now: i64,
        action: PolicyAction,
    ) -> Result<()> {
        require_keys_eq!(self.circle, *circle, ImaliError::Unauthorized);
        require_keys_eq!(self.agent, *signer, ImaliError::Unauthorized);
        require!(now <= self.expires_at, ImaliError::AgentExpired);
        match action {
            PolicyAction::Payout => {
                require!(self.allow_payout, ImaliError::AgentActionNotAllowed)
            }
            PolicyAction::MarkLate => {
                require!(self.allow_mark_late, ImaliError::AgentActionNotAllowed)
            }
        }
        Ok(())
    }

    /// Consumes one action from the current epoch's budget.
    pub fn consume(&mut self, now: i64) -> Result<()> {
        self.refresh_epoch(now);
        require!(
            self.actions_used < self.max_actions_per_epoch,
            ImaliError::AgentActionCapReached
        );
        self.actions_used = self
            .actions_used
            .checked_add(1)
            .ok_or(ImaliError::MathOverflow)?;
        Ok(())
    }
}
