use anchor_lang::prelude::*;

use crate::constants::*;
use crate::credit;
use crate::errors::ImaliError;
use crate::events::{AgentActionRecorded, MemberMarkedLate};
use crate::state::{AgentPolicy, Circle, CircleStatus, CreditRecord, Member, PolicyAction};

/// Mark a member as late for the current round.
///
/// Two properties make this safe:
/// 1. It can only run **after** the round deadline, and only one member at a time.
/// 2. It is idempotent per round (`last_marked_round`) and only callable by the
///    circle creator or by an agent whose `AgentPolicy` permits it and still has
///    actions left in this epoch.
///
/// The penalty is not taken now. It is accrued against the member's **own future
/// payout**, which is what makes collateral unnecessary: defaulting always costs
/// more than paying.
#[derive(Accounts)]
pub struct MarkLate<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(mut)]
    pub circle: Box<Account<'info, Circle>>,

    /// CHECK: the member being marked. Constrained implicitly: the `member` PDA is
    /// derived from this key, so a non-member cannot be marked.
    pub target: UncheckedAccount<'info>,

    #[account(
        mut,
        seeds = [MEMBER_SEED, circle.key().as_ref(), target.key().as_ref()],
        bump = member.bump,
    )]
    pub member: Box<Account<'info, Member>>,

    #[account(
        init_if_needed,
        payer = authority,
        space = CREDIT_SIZE,
        seeds = [CREDIT_SEED, target.key().as_ref()],
        bump
    )]
    pub credit: Box<Account<'info, CreditRecord>>,

    pub system_program: Program<'info, System>,

    /// Present only when the agent is the caller.
    ///
    /// Declared last so an absent account is resolved by exhausting the key list
    /// rather than by shifting every account that follows it.
    ///
    /// `mut` is load-bearing: without it the IDL marks the account read-only and the
    /// epoch budget `consume()` increments is silently discarded (see the same note
    /// in `execute_payout`).
    #[account(mut)]
    pub policy: Option<Box<Account<'info, AgentPolicy>>>,
}

pub fn handler(ctx: Context<MarkLate>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let circle = &mut ctx.accounts.circle;

    require!(
        circle.status == CircleStatus::Active,
        ImaliError::CircleNotActive
    );

    let round = circle.current_round;
    require!(
        !ctx.accounts.member.has_paid_round(round),
        ImaliError::MemberAlreadyPaid
    );
    require!(now > circle.next_payout_ts, ImaliError::NotDueForPenalty);
    require!(
        !ctx.accounts.member.was_marked_late_this_round(round),
        ImaliError::AlreadyMarkedThisRound
    );

    // ── who is allowed ──────────────────────────────────────────────────────
    let is_creator = ctx.accounts.authority.key() == circle.creator;
    let mut by_agent = false;

    if let Some(policy) = ctx.accounts.policy.as_mut() {
        policy.authorize(
            &circle.key(),
            &ctx.accounts.authority.key(),
            now,
            PolicyAction::MarkLate,
        )?;
        policy.consume(now)?;
        by_agent = true;
        emit!(AgentActionRecorded {
            circle: circle.key(),
            agent: policy.agent,
            actions_used: policy.actions_used,
            max_actions_per_epoch: policy.max_actions_per_epoch,
            recorded_at: now,
        });
    }

    require!(is_creator || by_agent, ImaliError::Unauthorized);

    // ── the penalty ─────────────────────────────────────────────────────────
    let penalty = circle.late_fee_for(circle.contribution)?;
    let member = &mut ctx.accounts.member;

    member.last_marked_round = round as u16;
    member.rounds_missed = member.rounds_missed.saturating_add(1);

    if member.has_received {
        // No payout left to deduct from: this becomes cash debt, and the member
        // must settle it before the circle closes.
        member.debt = member
            .debt
            .checked_add(penalty)
            .ok_or(ImaliError::MathOverflow)?;
    } else {
        member.penalty_owed = member
            .penalty_owed
            .checked_add(penalty)
            .ok_or(ImaliError::MathOverflow)?;
    }

    let credit_record: &mut CreditRecord = &mut ctx.accounts.credit;
    let target_key = ctx.accounts.target.key();
    if credit_record.owner != target_key {
        credit::initialise(credit_record, target_key, ctx.bumps.credit, now);
    }
    credit::record_miss(credit_record, now);
    credit::emit_snapshot(credit_record, now);

    emit!(MemberMarkedLate {
        circle: circle.key(),
        member: target_key,
        round,
        penalty,
        penalty_owed: member.penalty_owed,
        debt: member.debt,
        marked_at: now,
        by_agent,
    });

    Ok(())
}
