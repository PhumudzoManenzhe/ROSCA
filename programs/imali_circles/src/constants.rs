//! Seed namespaces, size constants and protocol limits.
//!
//! Every account in this program is a PDA, so each namespace below is a
//! derivation path that the runtime enforces — there is no account an attacker
//! can substitute for another.

/// `["circle", creator, circle_id_le]` — one per circle.
pub const CIRCLE_SEED: &[u8] = b"circle";
/// `["member", circle, owner]` — one per (circle, wallet) pair.
pub const MEMBER_SEED: &[u8] = b"member";
/// `["credit", owner]` — soulbound, survives across circles.
pub const CREDIT_SEED: &[u8] = b"credit";
/// `["policy", circle]` — on-chain caps for the treasurer agent.
pub const POLICY_SEED: &[u8] = b"policy";
/// `["vault", circle]` — the PDA that signs every outflow from the SPL token vault.
pub const VAULT_SEED: &[u8] = b"vault";

/// Hard cap on members. Bounded so `Member.paid_mask` (u16) can never overflow
/// and so a payout never needs more than a handful of accounts.
pub const MAX_MEMBERS: usize = 10;

/// Maximum circle name length in bytes (keeps the account at a fixed size).
pub const MAX_NAME_LEN: usize = 32;

/// Floor on the round length.
///
/// 5s is deliberately short: it lets the demo run a full three-member circle in
/// under a minute and lets the test suite cover a complete lifecycle without
/// long sleeps. A real deployment would sit at 604_800 (one week).
pub const MIN_PERIOD_SECS: i64 = 5;
/// Ceiling on the round length (one year).
pub const MAX_PERIOD_SECS: i64 = 365 * 24 * 60 * 60;

/// A late fee can never exceed 20% of a contribution. Above that the mechanism
/// stops being an incentive and starts being a penalty trap.
pub const MAX_LATE_FEE_BPS: u16 = 2_000;

/// Basis-point denominator.
pub const BPS_DENOMINATOR: u64 = 10_000;

/// `last_marked_round` sentinel meaning "never marked".
pub const SENTINEL_ROUND: u16 = u16::MAX;

// ─────────────────────────────────────────────────────────────────────────────
// Exact account sizes. Computed by hand and asserted in `state.rs` so a field
// addition can never silently under-allocate an account.
// ─────────────────────────────────────────────────────────────────────────────

/// 8 discriminator
/// + 32 creator + 32 mint + 8 circle_id + (4 + 32) name
/// + 8 contribution + 8 period_secs + 8 grace_secs
/// + 1 max_members + 1 member_count + 2 late_fee_bps
/// + 1 current_round + 1 round_paid
/// + 320 rotation + 32 commitment + 32 salt
/// + 8 next_payout_ts + 8 penalty_pool
/// + 8 total_contributed + 8 total_paid_out + 8 created_at
/// + 1 bump + 1 vault_bump + 1 status
pub const CIRCLE_SIZE: usize = 573;

/// 8 + 32 circle + 32 owner + 1 index + 2 paid_mask
/// + 1 rounds_missed + 1 rounds_on_time
/// + 8 penalty_owed + 8 debt
/// + 1 has_received + 2 last_marked_round + 8 joined_at + 1 bump
pub const MEMBER_SIZE: usize = 105;

/// 8 + 32 owner + 8 rounds_paid + 8 rounds_missed + 8 circles_completed
/// + 4 on_time_streak + 4 best_streak + 8 volume + 2 score + 8 last_activity + 1 bump
pub const CREDIT_SIZE: usize = 91;

/// 8 + 32 circle + 32 agent + 2 max_actions + 2 actions_used
/// + 8 epoch_start + 8 epoch_len + 8 expires_at
/// + 1 allow_payout + 1 allow_mark_late + 1 bump
pub const POLICY_SIZE: usize = 103;
