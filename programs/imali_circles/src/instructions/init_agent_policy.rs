use anchor_lang::prelude::*;

use crate::constants::POLICY_SIZE;
use crate::errors::ImaliError;
use crate::events::AgentPolicyInitialised;
use crate::state::{AgentPolicy, Circle};

/// Register the treasurer agent and its on-chain limits.
///
/// The agent is a separate keypair. This account is what makes it safe to let that
/// key act autonomously: it names the agent, restricts which actions it may take,
/// caps how many per epoch, and sets an expiry. The enforcement lives here, in the
/// program — not in a backend that promises to behave.
#[derive(Accounts)]
pub struct InitAgentPolicy<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,

    #[account(has_one = creator @ ImaliError::Unauthorized)]
    pub circle: Box<Account<'info, Circle>>,

    /// CHECK: the agent's public key. Only its identity is stored; the program
    /// never needs to deserialise it.
    pub agent: UncheckedAccount<'info>,

    #[account(
        init,
        payer = creator,
        space = POLICY_SIZE,
        seeds = [crate::constants::POLICY_SEED, circle.key().as_ref()],
        bump
    )]
    pub policy: Box<Account<'info, AgentPolicy>>,

    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<InitAgentPolicy>,
    max_actions_per_epoch: u16,
    epoch_secs: i64,
    ttl_secs: i64,
    allow_payout: bool,
    allow_mark_late: bool,
) -> Result<()> {
    require!(max_actions_per_epoch > 0, ImaliError::AgentActionNotAllowed);
    require!(epoch_secs >= 1, ImaliError::InvalidPeriod);
    require!(ttl_secs >= 60, ImaliError::InvalidPeriod);
    require!(
        allow_payout || allow_mark_late,
        ImaliError::AgentActionNotAllowed
    );

    let now = Clock::get()?.unix_timestamp;
    let circle_key = ctx.accounts.circle.key();
    let agent = ctx.accounts.agent.key();

    let policy = &mut ctx.accounts.policy;
    policy.circle = circle_key;
    policy.agent = agent;
    policy.max_actions_per_epoch = max_actions_per_epoch;
    policy.actions_used = 0;
    policy.epoch_start = now;
    policy.epoch_len = epoch_secs;
    policy.expires_at = now
        .checked_add(ttl_secs)
        .ok_or(ImaliError::MathOverflow)?;
    policy.allow_payout = allow_payout;
    policy.allow_mark_late = allow_mark_late;
    policy.bump = ctx.bumps.policy;

    emit!(AgentPolicyInitialised {
        circle: circle_key,
        agent,
        max_actions_per_epoch,
        epoch_len: epoch_secs,
        expires_at: policy.expires_at,
        allow_payout,
        allow_mark_late,
    });

    Ok(())
}
