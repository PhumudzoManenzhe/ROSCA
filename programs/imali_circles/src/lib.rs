//! # Imali — rotating savings circles on Solana
//!
//! A stokvel / chit fund / tanda / arisan, expressed as a state machine.
//!
//! ## The mechanism, in one sentence
//!
//! Your first contribution is your stake, and a late fee is deducted from your own
//! future payout — so defaulting always costs more than paying.
//!
//! ## The invariant that makes the agent safe
//!
//! There is **no instruction in this program that accepts a destination address**.
//! `execute_payout` derives its recipient from `circle.rotation[circle.current_round]`.
//! An autonomous treasurer therefore cannot redirect a vault payment, no matter how
//! much authority it is given.

#![allow(clippy::too_many_arguments)]
// Anchor 0.31 expands each `init_if_needed` account (the credit records) into a call
// to `AccountInfo::realloc`, which Anchor itself now deprecates in favour of
// `resize`. The call is emitted by the macro at the crate root, not inside
// `#[program]`, so the allow has to be crate-wide - and it is only stating that
// there is no deprecated call of ours to remove.
#![allow(deprecated)]

use anchor_lang::prelude::*;

pub mod constants;
pub mod credit;
pub mod errors;
pub mod events;
pub mod instructions;
pub mod state;

pub use constants::*;
pub use errors::ImaliError;
pub use events::*;
// Re-exported at the crate root because `#[program]` resolves each
// `Context<T>` by looking for `crate::__client_accounts_<T>`; a path-qualified
// argument such as `Context<instructions::join_circle::JoinCircle>` makes it look
// for `crate::__client_accounts_instructions` instead, which does not exist.
pub use instructions::*;
pub use state::*;

declare_id!("3aFMxPUNZbC4HoZNrMWYJoae3VSxaYtKHGMew6VyZmvd");

#[program]
pub mod imali_circles {
    use super::*;

    /// Create a circle, its SPL vault and the vault authority PDA.
    pub fn create_circle(
        ctx: Context<CreateCircle>,
        circle_id: u64,
        name: String,
        contribution: u64,
        period_secs: i64,
        grace_secs: i64,
        max_members: u8,
        late_fee_bps: u16,
    ) -> Result<()> {
        instructions::create_circle::handler(
            ctx,
            circle_id,
            name,
            contribution,
            period_secs,
            grace_secs,
            max_members,
            late_fee_bps,
        )
    }

    /// Join a circle. Transfers the round-0 contribution as stake.
    pub fn join_circle(ctx: Context<JoinCircle>) -> Result<()> {
        instructions::join_circle::handler(ctx)
    }

    /// Publish `sha256(order || salt)` while the circle is still forming.
    pub fn commit_rotation(ctx: Context<CommitRotation>, commitment: [u8; 32]) -> Result<()> {
        instructions::commit_rotation::handler(ctx, commitment)
    }

    /// Reveal the order and salt, verify the commitment, and start the clock.
    pub fn start_circle(
        ctx: Context<StartCircle>,
        order: Vec<Pubkey>,
        salt: [u8; 32],
    ) -> Result<()> {
        instructions::start_circle::handler(ctx, order, salt)
    }

    /// Pay one round's contribution. Rejected if this member already paid it.
    pub fn contribute(ctx: Context<Contribute>) -> Result<()> {
        instructions::contribute::handler(ctx)
    }

    /// Accrue a late fee against a member's own future payout.
    /// Callable by the circle creator, or by an agent holding a valid `AgentPolicy`.
    pub fn mark_late(ctx: Context<MarkLate>) -> Result<()> {
        instructions::mark_late::handler(ctx)
    }

    /// Pay the member whose turn it is. Permissionless: the destination is derived
    /// from the rotation, never supplied by the caller.
    pub fn execute_payout(ctx: Context<ExecutePayout>) -> Result<()> {
        instructions::execute_payout::handler(ctx)
    }

    /// Repay a penalty that accrued after this member was already paid.
    pub fn settle_debt(ctx: Context<SettleDebt>, amount: u64) -> Result<()> {
        instructions::settle_debt::handler(ctx, amount)
    }

    /// Register the treasurer agent and the caps that bound it.
    pub fn init_agent_policy(
        ctx: Context<InitAgentPolicy>,
        max_actions_per_epoch: u16,
        epoch_secs: i64,
        ttl_secs: i64,
        allow_payout: bool,
        allow_mark_late: bool,
    ) -> Result<()> {
        instructions::init_agent_policy::handler(
            ctx,
            max_actions_per_epoch,
            epoch_secs,
            ttl_secs,
            allow_payout,
            allow_mark_late,
        )
    }

    /// Close a completed circle and reclaim the vault's rent.
    pub fn close_circle(ctx: Context<CloseCircle>) -> Result<()> {
        instructions::close_circle::handler(ctx)
    }
}
