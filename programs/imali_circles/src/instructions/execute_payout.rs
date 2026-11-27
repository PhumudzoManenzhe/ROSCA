use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::constants::*;
use crate::credit;
use crate::errors::ImaliError;
use crate::events::{AgentActionRecorded, PayoutExecuted};
use crate::state::{AgentPolicy, Circle, CircleStatus, CreditRecord, Member, PolicyAction};

/// Pay the member whose turn it is.
///
/// **Permissionless.** Anyone can crank it — a member, a keeper, or the agent. That
/// is safe because of one property, and it is the most important property in this
/// program: **there is no destination argument**. The recipient is
/// `circle.rotation[circle.current_round]`, derived from state. No caller — and no
/// agent — can name an address here.
///
/// The late fee is deducted from the recipient's own payout and held back as a
/// dividend for whoever closes the circle.
#[derive(Accounts)]
pub struct ExecutePayout<'info> {
    /// Anyone may crank. Pays the rent for the recipient's token account.
    #[account(mut)]
    pub cranker: Signer<'info>,

    #[account(mut)]
    pub circle: Box<Account<'info, Circle>>,

    /// CHECK: must equal `circle.rotation[current_round]`; enforced in the handler
    /// below. Deliberately a separate account so the `member` PDA can be derived
    /// from it.
    pub recipient: UncheckedAccount<'info>,

    #[account(
        mut,
        seeds = [MEMBER_SEED, circle.key().as_ref(), recipient.key().as_ref()],
        bump = member.bump,
    )]
    pub member: Box<Account<'info, Member>>,

    /// The recipient's token account, which must already exist.
    ///
    /// Anchor can only initialise an associated token account against a mint that
    /// is itself an account field, and `circle.mint` is a field of another account.
    /// The cranker therefore creates the ATA idempotently in the same transaction,
    /// which costs the recipient nothing.
    #[account(
        mut,
        token::mint = circle.mint,
        token::authority = recipient,
    )]
    pub recipient_token: Box<Account<'info, TokenAccount>>,

    /// CHECK: vault authority PDA — the only signer of vault outflows.
    #[account(seeds = [VAULT_SEED, circle.key().as_ref()], bump = circle.vault_bump)]
    pub vault_authority: UncheckedAccount<'info>,

    #[account(
        mut,
        token::mint = circle.mint,
        token::authority = vault_authority,
    )]
    pub vault: Box<Account<'info, TokenAccount>>,

    #[account(
        init_if_needed,
        payer = cranker,
        space = CREDIT_SIZE,
        seeds = [CREDIT_SEED, recipient.key().as_ref()],
        bump
    )]
    pub credit: Box<Account<'info, CreditRecord>>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,

    /// Present only when the treasurer agent is the caller. Absent means a human
    /// cranked the round, which needs no authorisation at all.
    ///
    /// It must be the **last** account in the struct: Anchor resolves an absent
    /// optional account by running out of keys, so anything declared after it would
    /// be silently skipped instead.
    ///
    /// `mut` is load-bearing, and its absence is invisible. Without it the IDL marks
    /// the account read-only, the runtime lets the transaction succeed, and the
    /// increment `consume()` makes is discarded on write-back: the cap would never
    /// engage and the agent would hold unlimited authority while every test that
    /// only checked for a rejection still passed.
    #[account(mut)]
    pub policy: Option<Box<Account<'info, AgentPolicy>>>,
}

pub fn handler(ctx: Context<ExecutePayout>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let circle = &mut ctx.accounts.circle;

    require!(
        circle.status == CircleStatus::Active,
        ImaliError::CircleNotActive
    );

    let round = circle.current_round;
    let member_count = circle.member_count;
    require!(
        (round as usize) < member_count as usize,
        ImaliError::CircleCompleted
    );

    // ── the destination is derived, never supplied ──────────────────────────
    let expected_recipient = circle.rotation[round as usize];
    let recipient_key = ctx.accounts.recipient.key();
    require_keys_eq!(expected_recipient, recipient_key, ImaliError::NotRecipient);
    require!(
        !ctx.accounts.member.has_received,
        ImaliError::AlreadyReceived
    );

    // ── the chain is the clock ──────────────────────────────────────────────
    let deadline = circle.next_payout_ts;
    require!(now >= deadline, ImaliError::PayoutTooEarly);
    let grace_over = now >= deadline.saturating_add(circle.grace_secs);
    require!(
        circle.round_paid >= member_count || grace_over,
        ImaliError::RoundIncomplete
    );

    // ── agent path: capped on-chain ─────────────────────────────────────────
    let mut by_agent = false;
    if let Some(policy) = ctx.accounts.policy.as_mut() {
        policy.authorize(
            &circle.key(),
            &ctx.accounts.cranker.key(),
            now,
            PolicyAction::Payout,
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

    // ── money ───────────────────────────────────────────────────────────────
    let vault_balance = ctx.accounts.vault.amount;
    let is_final = circle.is_final_round();

    // The dividend pool is set aside so an early round cannot spend penalties that
    // belong to whoever finishes the circle. On the final round it is swept out.
    let distributable = if is_final {
        vault_balance
    } else {
        vault_balance.saturating_sub(circle.penalty_pool)
    };

    let penalty_due = ctx.accounts.member.penalty_owed.min(distributable);
    let payout = distributable.saturating_sub(penalty_due);
    let dividend = if is_final { penalty_due } else { 0 };

    let circle_key = circle.key();
    let vault_bump = circle.vault_bump;
    let signer_seeds: &[&[u8]] = &[VAULT_SEED, circle_key.as_ref(), &[vault_bump]];

    if payout > 0 {
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.recipient_token.to_account_info(),
                    authority: ctx.accounts.vault_authority.to_account_info(),
                },
                &[signer_seeds],
            ),
            payout,
        )?;
    }

    if dividend > 0 {
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.recipient_token.to_account_info(),
                    authority: ctx.accounts.vault_authority.to_account_info(),
                },
                &[signer_seeds],
            ),
            dividend,
        )?;
    }

    // ── state ───────────────────────────────────────────────────────────────
    let member = &mut ctx.accounts.member;
    member.has_received = true;
    member.penalty_owed = member.penalty_owed.saturating_sub(penalty_due);

    circle.total_paid_out = circle
        .total_paid_out
        .checked_add(payout)
        .and_then(|v| v.checked_add(dividend))
        .ok_or(ImaliError::MathOverflow)?;
    circle.current_round = round.checked_add(1).ok_or(ImaliError::MathOverflow)?;
    circle.round_paid = 0;
    circle.next_payout_ts = now
        .checked_add(circle.period_secs)
        .ok_or(ImaliError::MathOverflow)?;

    let completed = circle.current_round as usize >= member_count as usize;
    if is_final {
        circle.status = CircleStatus::Completed;
        circle.penalty_pool = 0;
    } else {
        circle.penalty_pool = circle
            .penalty_pool
            .checked_add(penalty_due)
            .ok_or(ImaliError::MathOverflow)?;
    }

    let credit_record: &mut CreditRecord = &mut ctx.accounts.credit;
    if credit_record.owner != recipient_key {
        credit::initialise(credit_record, recipient_key, ctx.bumps.credit, now);
    }
    credit::record_payment(credit_record, payout, now);
    if completed {
        credit::record_completion(credit_record, now);
    }
    credit::emit_snapshot(credit_record, now);

    emit!(PayoutExecuted {
        circle: circle_key,
        recipient: recipient_key,
        round,
        payout,
        penalty_withheld: penalty_due,
        dividend,
        next_payout_ts: circle.next_payout_ts,
        completed,
        by_agent,
        paid_at: now,
    });

    Ok(())
}
