use anchor_lang::prelude::*;

#[error_code]
pub enum ImaliError {
    // ── circle configuration ────────────────────────────────────────────────
    #[msg("Circle name is longer than 32 bytes.")]
    NameTooLong,
    #[msg("Contribution must be greater than zero.")]
    InvalidContribution,
    #[msg("Round period is outside the allowed range.")]
    InvalidPeriod,
    #[msg("A circle needs between 2 and 10 members.")]
    InvalidMaxMembers,
    #[msg("Late fee cannot exceed 2000 bps (20%).")]
    InvalidLateFee,

    // ── lifecycle ───────────────────────────────────────────────────────────
    #[msg("Circle is not accepting members.")]
    CircleNotForming,
    #[msg("Circle is not active.")]
    CircleNotActive,
    #[msg("Circle has already completed.")]
    CircleCompleted,
    #[msg("Circle is full.")]
    CircleFull,
    #[msg("Circle does not have all of its members yet.")]
    CircleIncomplete,
    #[msg("Vault still holds funds; run the final payout before closing.")]
    VaultNotEmpty,

    // ── membership ──────────────────────────────────────────────────────────
    #[msg("Signer is not a member of this circle.")]
    NotMember,
    #[msg("Signer is not authorised for this action.")]
    Unauthorized,

    // ── contributions ───────────────────────────────────────────────────────
    #[msg("This member has already paid for the current round.")]
    AlreadyPaidThisRound,
    #[msg("This member has already paid; there is nothing to mark.")]
    MemberAlreadyPaid,
    #[msg("The round deadline has not passed yet.")]
    NotDueForPenalty,
    #[msg("This member was already marked late for the current round.")]
    AlreadyMarkedThisRound,

    // ── payouts ─────────────────────────────────────────────────────────────
    #[msg("Payout is too early: the round is still open.")]
    PayoutTooEarly,
    #[msg("The round is not fully funded and the grace window is still open.")]
    RoundIncomplete,
    #[msg("The supplied recipient is not the next member in the rotation.")]
    NotRecipient,
    #[msg("This member has already received a payout.")]
    AlreadyReceived,

    // ── commit-reveal rotation ──────────────────────────────────────────────
    #[msg("Rotation commitment is missing.")]
    RotationNotCommitted,
    #[msg("Revealed rotation does not match the on-chain commitment.")]
    RotationCommitmentMismatch,
    #[msg("Rotation must be a permutation of the circle's members.")]
    InvalidRotation,

    // ── agent policy ────────────────────────────────────────────────────────
    #[msg("Agent authorisation has expired.")]
    AgentExpired,
    #[msg("Agent has used all of its actions for this epoch.")]
    AgentActionCapReached,
    #[msg("This action is not permitted by the agent policy.")]
    AgentActionNotAllowed,

    // ── debts ───────────────────────────────────────────────────────────────
    #[msg("This member has no outstanding debt.")]
    NoDebt,
    #[msg("Repayment exceeds the outstanding debt.")]
    DebtOverpayment,

    // ── arithmetic ──────────────────────────────────────────────────────────
    #[msg("Arithmetic overflow.")]
    MathOverflow,
}
