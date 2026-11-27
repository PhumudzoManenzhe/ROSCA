use anchor_lang::prelude::*;

use crate::constants::{BPS_DENOMINATOR, MAX_MEMBERS, SENTINEL_ROUND};
use crate::errors::ImaliError;

/// Lifecycle of a circle.
///
/// `Forming`  — accepting members, rotation not yet fixed.
/// `Active`   — rotation revealed, rounds running.
/// `Completed`— every member has been paid exactly once.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum CircleStatus {
    #[default]
    Forming,
    Active,
    Completed,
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
#[derive(Default)]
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

// ─────────────────────────────────────────────────────────────────────────────
// The arithmetic the mechanism rests on.
//
// Everything below decides who pays what, without touching the runtime - which is
// what makes it testable here with nothing but rustc. `tests/imali_circles.ts`
// covers the same behaviour end to end against a validator; this is the layer
// underneath it, and it runs in a second.
// ─────────────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use crate::constants::{
        CIRCLE_SIZE, CREDIT_SIZE, MAX_LATE_FEE_BPS, MAX_NAME_LEN, MEMBER_SIZE, POLICY_SIZE,
    };
    use anchor_lang::AnchorSerialize;

    fn key(byte: u8) -> Pubkey {
        Pubkey::new_from_array([byte; 32])
    }

    fn circle() -> Circle {
        Circle {
            creator: key(1),
            mint: key(2),
            circle_id: 7,
            name: "Ubuntu Circle".to_string(),
            contribution: 100_000_000,
            period_secs: 604_800,
            grace_secs: 86_400,
            max_members: 4,
            member_count: 4,
            late_fee_bps: 500,
            current_round: 0,
            round_paid: 4,
            rotation: [key(3); MAX_MEMBERS],
            rotation_commitment: [3u8; 32],
            rotation_salt: [4u8; 32],
            next_payout_ts: 1_800_000_000,
            penalty_pool: 0,
            total_contributed: 400_000_000,
            total_paid_out: 0,
            created_at: 1_799_000_000,
            bump: 255,
            vault_bump: 254,
            status: CircleStatus::Active,
        }
    }

    /// What an `#[account]` costs on the ledger: the 8-byte discriminator plus the
    /// borsh encoding, read back through the same serialiser Anchor writes with.
    ///
    /// `constants.rs` computes these sizes by hand; this is what keeps the hand
    /// honest. Add a field without updating the constant and this fails, instead of
    /// the account being allocated too small to deserialise.
    #[test]
    fn account_sizes_are_what_anchor_actually_writes() {
        fn allocated<T: AnchorSerialize>(value: &T) -> usize {
            8 + value.try_to_vec().unwrap().len()
        }

        // `name` is the only variable-width field, and the account is sized for the
        // longest name `create_circle` accepts - so this is the real worst case.
        let mut widest = circle();
        widest.name = "x".repeat(MAX_NAME_LEN);
        assert_eq!(allocated(&widest), CIRCLE_SIZE, "Circle vs CIRCLE_SIZE");

        assert_eq!(
            allocated(&Member::default()),
            MEMBER_SIZE,
            "Member vs MEMBER_SIZE"
        );
        assert_eq!(
            allocated(&CreditRecord::default()),
            CREDIT_SIZE,
            "CreditRecord vs CREDIT_SIZE"
        );
        assert_eq!(
            allocated(&AgentPolicy {
                circle: key(1),
                agent: key(2),
                max_actions_per_epoch: 2,
                actions_used: 1,
                epoch_start: 1_800_000_000,
                epoch_len: 3_600,
                expires_at: 1_800_086_400,
                allow_payout: true,
                allow_mark_late: false,
                bump: 255,
            }),
            POLICY_SIZE,
            "AgentPolicy vs POLICY_SIZE"
        );
    }

    /// One bit per round, and a second payment for a round is the same bit twice -
    /// which is why `contribute` can refuse a duplicate without trusting the caller.
    #[test]
    fn the_paid_mask_answers_for_every_round_exactly_once() {
        let mut member = Member::default();
        for round in 0..MAX_MEMBERS as u8 {
            assert!(!member.has_paid_round(round));
        }

        member.mark_paid_round(3);
        assert!(member.has_paid_round(3));
        assert!(!member.has_paid_round(2), "rounds are not ranges");
        assert!(!member.has_paid_round(4));

        member.mark_paid_round(3);
        assert_eq!(
            member.paid_mask,
            1 << 3,
            "paying twice is the same bit twice"
        );

        // `MAX_MEMBERS` is 10 precisely so every round fits in this u16.
        let mut full = Member::default();
        for round in 0..MAX_MEMBERS as u8 {
            full.mark_paid_round(round);
        }
        assert_eq!(full.paid_mask, 0b11_1111_1111);
    }

    #[test]
    fn the_late_fee_is_a_basis_point_share_rounded_down() {
        let mut circle = circle();
        circle.contribution = 100_000_000;

        circle.late_fee_bps = 500;
        assert_eq!(circle.late_fee_for(circle.contribution).unwrap(), 5_000_000);

        circle.late_fee_bps = MAX_LATE_FEE_BPS;
        assert_eq!(
            circle.late_fee_for(circle.contribution).unwrap(),
            20_000_000
        );

        // Rounded down, so the fee is never larger than the share it claims to be.
        circle.contribution = 199;
        circle.late_fee_bps = 500;
        assert_eq!(circle.late_fee_for(circle.contribution).unwrap(), 9);
    }

    /// The recipient is a position in the rotation, never an address a caller chose.
    #[test]
    fn the_recipient_is_whoever_the_round_points_at_and_nobody_after() {
        let mut circle = circle();
        circle.member_count = 3;
        circle.rotation = [Pubkey::default(); MAX_MEMBERS];
        for (position, byte) in [11u8, 22, 33].into_iter().enumerate() {
            circle.rotation[position] = key(byte);
        }

        circle.current_round = 0;
        assert_eq!(circle.recipient(), Some(key(11)));
        circle.current_round = 2;
        assert_eq!(circle.recipient(), Some(key(33)));
        circle.current_round = 3;
        assert_eq!(circle.recipient(), None, "a finished circle owes nobody");

        // The final round is the last member's, not the empty one after it.
        circle.current_round = 1;
        assert!(!circle.is_final_round());
        circle.current_round = 2;
        assert!(circle.is_final_round());

        assert!(circle.is_member(&key(22)));
        assert!(!circle.is_member(&key(44)));
    }

    /// The agent is bounded by state, not by a backend that promises to behave.
    #[test]
    fn an_agent_is_bounded_by_its_policy() {
        let circle_key = key(7);
        let agent = key(9);
        let now = 1_800_000_000i64;
        let mut policy = AgentPolicy {
            circle: circle_key,
            agent,
            max_actions_per_epoch: 2,
            actions_used: 0,
            epoch_start: now,
            epoch_len: 3_600,
            expires_at: now + 86_400,
            allow_payout: true,
            allow_mark_late: false,
            bump: 255,
        };

        // The right agent, on the right circle, taking a permitted action.
        let permitted = policy.authorize(&circle_key, &agent, now, PolicyAction::Payout);
        assert!(permitted.is_ok(), "payout was granted");

        // An action it was not granted.
        let denied = policy.authorize(&circle_key, &agent, now, PolicyAction::MarkLate);
        assert!(denied.is_err(), "mark_late was never granted");

        // A signer it does not name.
        let foreign_signer = policy.authorize(&circle_key, &key(10), now, PolicyAction::Payout);
        assert!(foreign_signer.is_err(), "only the named agent may act");

        // A circle it does not belong to.
        let foreign_circle = policy.authorize(&key(8), &agent, now, PolicyAction::Payout);
        assert!(foreign_circle.is_err(), "a policy belongs to one circle");

        // And nothing at all once it expires.
        let expired = policy.authorize(&circle_key, &agent, now + 86_401, PolicyAction::Payout);
        assert!(expired.is_err(), "an expired policy authorises nothing");

        // Two actions in the epoch, then the third is refused.
        policy.consume(now).unwrap();
        policy.consume(now).unwrap();
        assert!(policy.consume(now).is_err(), "the cap is the cap");

        // The budget is per window, not per life: when the window elapses the
        // allowance comes back on its own, with no instruction to reset it.
        policy.consume(now + 3_600).unwrap();
        assert_eq!(policy.actions_used, 1);
        assert_eq!(policy.epoch_start, now + 3_600);
    }
}
