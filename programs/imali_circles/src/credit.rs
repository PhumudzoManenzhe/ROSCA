//! Credit-record bookkeeping.
//!
//! The score is deliberately simple and defensible: it rewards rounds paid and
//! circles completed, and it punishes misses. It is not a credit model — it is an
//! honest summary of behaviour that any lending protocol can read and price.

use anchor_lang::prelude::*;

use crate::events::CreditUpdated;
use crate::state::CreditRecord;

/// Upper bound on the score, so consumers can normalise without guessing.
pub const MAX_SCORE: u16 = 1_000;

/// Weight of a single on-time round.
const STREAK_WEIGHT: i64 = 40;
/// Weight of a fully completed circle.
const COMPLETION_WEIGHT: i64 = 100;
/// Weight of one contribution.
const ROUND_WEIGHT: i64 = 5;
/// Cost of a missed round.
const MISS_PENALTY: i64 = 25;

/// Derive the score from the record. Clamped to `0..=MAX_SCORE`.
pub fn compute_score(record: &CreditRecord) -> u16 {
    let positive = (record.on_time_streak as i64) * STREAK_WEIGHT
        + (record.circles_completed as i64) * COMPLETION_WEIGHT
        + (record.rounds_paid as i64) * ROUND_WEIGHT;
    let negative = (record.rounds_missed as i64) * MISS_PENALTY;
    let raw = positive - negative;
    if raw <= 0 {
        0
    } else if raw >= MAX_SCORE as i64 {
        MAX_SCORE
    } else {
        raw as u16
    }
}

/// Initialise a freshly created record. Called when `init_if_needed` fires.
pub fn initialise(record: &mut CreditRecord, owner: Pubkey, bump: u8, now: i64) {
    record.owner = owner;
    record.bump = bump;
    record.last_activity = now;
}

/// A contribution landed on time.
pub fn record_payment(record: &mut CreditRecord, amount: u64, now: i64) {
    record.rounds_paid = record.rounds_paid.saturating_add(1);
    record.on_time_streak = record.on_time_streak.saturating_add(1);
    if record.on_time_streak > record.best_streak {
        record.best_streak = record.on_time_streak;
    }
    record.volume = record.volume.saturating_add(amount);
    record.last_activity = now;
    record.score = compute_score(record);
}

/// A member was marked late. The streak resets — that is the whole cost.
pub fn record_miss(record: &mut CreditRecord, now: i64) {
    record.rounds_missed = record.rounds_missed.saturating_add(1);
    record.on_time_streak = 0;
    record.last_activity = now;
    record.score = compute_score(record);
}

/// Every member has been paid exactly once.
pub fn record_completion(record: &mut CreditRecord, now: i64) {
    record.circles_completed = record.circles_completed.saturating_add(1);
    record.last_activity = now;
    record.score = compute_score(record);
}

/// Emit the standard snapshot event for a record.
pub fn emit_snapshot(record: &CreditRecord, now: i64) {
    emit!(CreditUpdated {
        owner: record.owner,
        rounds_paid: record.rounds_paid,
        rounds_missed: record.rounds_missed,
        circles_completed: record.circles_completed,
        on_time_streak: record.on_time_streak,
        score: record.score,
        updated_at: now,
    });
}

// ─────────────────────────────────────────────────────────────────────────────
// The score is the only number a lender ever sees, so it is worth pinning down.
// ─────────────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_wallet_with_no_history_scores_zero() {
        assert_eq!(compute_score(&CreditRecord::default()), 0);
    }

    /// 40 for the streak, 5 for the round: being reliable is worth more than the
    /// payment itself, which is the behaviour the circle is trying to buy.
    #[test]
    fn an_on_time_round_is_worth_the_streak_plus_the_round() {
        let mut record = CreditRecord::default();
        record_payment(&mut record, 100, 1);
        assert_eq!(record.score, 45);

        record_payment(&mut record, 100, 2);
        assert_eq!(record.score, 90);
        assert_eq!(record.best_streak, 2);
        assert_eq!(record.volume, 200);
    }

    #[test]
    fn a_miss_costs_more_than_an_on_time_round_earns() {
        let mut record = CreditRecord::default();
        for _ in 0..4 {
            record_payment(&mut record, 100, 0);
        }
        let earned = record.score;
        assert_eq!(earned, 180);

        record_miss(&mut record, 0);
        assert_eq!(record.rounds_missed, 1);
        assert_eq!(record.on_time_streak, 0, "the streak is what a miss costs");
        assert!(
            record.score < earned,
            "missing must lower the score, not just fail to raise it"
        );
    }

    #[test]
    fn a_circle_completed_is_worth_a_hundred() {
        let mut record = CreditRecord::default();
        record_completion(&mut record, 0);
        assert_eq!(record.circles_completed, 1);
        assert_eq!(record.score, COMPLETION_WEIGHT as u16);
    }

    /// Both ends are clamped: a spotless record cannot promise more than 1000, and a
    /// bad one cannot go negative - a lender reading 0 knows it is a floor, not a
    /// measured value.
    #[test]
    fn the_score_is_clamped_at_both_ends() {
        let mut excellent = CreditRecord::default();
        for _ in 0..40 {
            record_payment(&mut excellent, 0, 0);
        }
        assert_eq!(excellent.score, MAX_SCORE);

        let mut poor = CreditRecord::default();
        for _ in 0..10 {
            record_miss(&mut poor, 0);
        }
        assert_eq!(poor.score, 0);
    }
}
