/**
 * The agent's judgement, kept separate from its ability to act.
 *
 * The endpoint used to take an order: a button said "pay", the server paid. That
 * demonstrates a *bound* — the agent cannot choose a payee — but not autonomy. A
 * bound with nothing inside it is a switch.
 *
 * So the decision lives here, as a pure function of what the chain says. It reads
 * a round and answers one question: of the things my mandate permits, which single
 * action moves this circle furthest toward being settled, and why?
 *
 * Three properties matter, and none of them is "the model is clever":
 *
 *   1. It is a *function of state*, so it is testable without a validator
 *      (scripts/check-agent-decisions.mjs), and two people reading the same round
 *      get the same answer.
 *   2. Every decision is re-verified on chain. Nothing here is a security
 *      boundary — it is an argument. The program still refuses a payee it did not
 *      derive, a member who already paid, and an action past the epoch cap.
 *   3. It declines things the program would allow. That is where judgement shows:
 *      `execute_payout` will release an under-funded round once grace expires, and
 *      paying then is legal — but it forfeits every unpaid share for that round and
 *      the recipient cannot get them back, because the round advances.
 *
 * Deliberately dependency-free: no imports, no `enum`, nothing Node cannot strip,
 * so the test harness can load this file directly.
 */

export type DecisionAction = "pay" | "mark_late";

/** The caps the agent is bounded by, as read from its `AgentPolicy` account. */
export type AgentMandate = {
  actionsUsed: number;
  maxActionsPerEpoch: number;
  epochStart: number;
  epochLen: number;
  expiresAt: number;
  allowPayout: boolean;
  allowMarkLate: boolean;
};

export type DecisionMember = {
  owner: string;
  paidThisRound: boolean;
  markedLateThisRound: boolean;
  hasReceived: boolean;
};

export type DecisionInput = {
  now: number;
  status: "forming" | "active" | "completed";
  currentRound: number;
  memberCount: number;
  roundPaid: number;
  nextPayoutTs: number;
  graceSecs: number;
  rotation: string[];
  members: DecisionMember[];
  policy: AgentMandate | null;
};

/**
 * `act` means sign and send. `wait` means the situation will change on its own —
 * the deadline is in the future, or the members still owe a round. `refuse` means
 * the mandate does not permit anything, which is the cap working rather than an
 * error.
 */
export type AgentDecision =
  | { kind: "act"; action: DecisionAction; target: string; reason: string; evidence: string[] }
  | { kind: "wait"; reason: string; evidence: string[] }
  | { kind: "refuse"; reason: string; evidence: string[] };

/** `4h 12m`, `38s`, `1d 3h` — enough to read at a glance, never milliseconds. */
export function humanise(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return `${s}s`;
  const minutes = Math.floor(s / 60);
  if (minutes < 60) return `${minutes}m ${s % 60}s`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}

function short(address: string): string {
  return address.length <= 10 ? address : `${address.slice(0, 4)}…${address.slice(-4)}`;
}

/**
 * Actions left in the current epoch.
 *
 * The window rolls on its own: `refresh_epoch` on chain resets the counter once
 * `epoch_len` has elapsed since `epoch_start`, so the budget is restored with no
 * instruction to grant it. This mirrors that rule rather than tracking a separate
 * timer, because a second timer would drift from the one that matters.
 */
export function remainingActions(policy: AgentMandate, now: number): number {
  const rolled = now - policy.epochStart >= policy.epochLen;
  return rolled ? policy.maxActionsPerEpoch : Math.max(0, policy.maxActionsPerEpoch - policy.actionsUsed);
}

/** When the current budget comes back, or 0 if it already has. */
export function refreshAt(policy: AgentMandate, now: number): number {
  const elapsed = now - policy.epochStart;
  return elapsed >= policy.epochLen ? 0 : policy.epochStart + policy.epochLen + 1;
}

/**
 * Decide. First match wins, and the order is the policy.
 *
 * Mandate checks come before anything else: an agent without authority should not
 * spend a moment reasoning about a round it cannot touch.
 */
export function decide(input: DecisionInput): AgentDecision {
  const { now, policy } = input;
  const round = input.currentRound;
  const evidence = [
    `round ${round}`,
    `${input.roundPaid}/${input.memberCount} paid`,
  ];

  if (input.status !== "active") {
    return {
      kind: "refuse",
      reason:
        input.status === "forming"
          ? "This circle has not started, so there is no round to settle."
          : "Every member of this circle has been paid. The agent has nothing left to do here.",
      evidence,
    };
  }

  if (!policy) {
    return {
      kind: "refuse",
      reason:
        "This circle has no AgentPolicy account, so there is no mandate to act under. Any member can still crank a payout permissionlessly.",
      evidence,
    };
  }

  // The expiry is absolute: a lapsed mandate authorises nothing, and saying so is
  // more useful than letting the program reject an unknown instruction later.
  if (now > policy.expiresAt) {
    return {
      kind: "refuse",
      reason: `My mandate expired ${humanise(now - policy.expiresAt)} ago. The creator has to register a new policy before I can act again.`,
      evidence: [...evidence, `expired ${policy.expiresAt}`],
    };
  }

  const left = remainingActions(policy, now);
  if (left <= 0) {
    const reset = refreshAt(policy, now);
    return {
      kind: "refuse",
      reason: `I have used all ${policy.maxActionsPerEpoch} actions in this epoch. The budget returns in ${humanise(reset - now)}, with nothing to renew it.`,
      evidence: [...evidence, `${policy.actionsUsed}/${policy.maxActionsPerEpoch} used`],
    };
  }

  // The chain is the clock. Before the deadline nothing is late, and the program
  // refuses an early payout anyway — so waiting is not politeness, it is the only
  // lawful option.
  const untilDeadline = input.nextPayoutTs - now;
  if (untilDeadline > 0) {
    return {
      kind: "wait",
      reason: `Round ${round} is open for another ${humanise(untilDeadline)}. Nothing is late yet, and the program rejects a payout before the deadline.`,
      evidence,
    };
  }

  const unpaid = input.members.filter((member) => !member.paidThisRound);
  const late = humanise(now - input.nextPayoutTs);
  const funded = input.roundPaid >= input.memberCount;

  /*
   * Mark late before paying, and only once per member per round.
   *
   * Ordering is the whole mechanism: a fee marked before a member has collected
   * comes out of a payout that is still ahead of them. Marked after, it becomes
   * cash debt they must chase the member for. Same fee, very different chance of
   * ever being paid — so a member who has not yet collected is always first.
   */
  if (policy.allowMarkLate && unpaid.length > 0) {
    const markable = unpaid
      .filter((member) => !member.markedLateThisRound)
      .sort((a, b) => {
        if (a.hasReceived !== b.hasReceived) return a.hasReceived ? 1 : -1;
        return input.rotation.indexOf(a.owner) - input.rotation.indexOf(b.owner);
      });

    if (markable.length > 0) {
      const chosen = markable[0];
      const fee = chosen.hasReceived
        ? "a cash debt they have to settle"
        : "a deduction from their own payout, which is still ahead of them";
      return {
        kind: "act",
        action: "mark_late",
        target: chosen.owner,
        reason:
          `Round ${round} closed ${late} ago and ${unpaid.length} of ${input.memberCount} members have not paid. ` +
          `${short(chosen.owner)} is one of them and has not been marked this round, so I will mark them now: ` +
          `the fee becomes ${fee}.`,
        evidence: [...evidence, `${unpaid.length} unpaid`, `deadline passed ${late}`],
      };
    }
  }

  if (funded) {
    if (!policy.allowPayout) {
      return {
        kind: "refuse",
        reason: `Round ${round} is fully funded, but my mandate does not allow payouts. A member can still crank it.`,
        evidence,
      };
    }
    return {
      kind: "act",
      action: "pay",
      target: input.rotation[round] ?? "",
      reason:
        `Round ${round} is fully funded — every one of the ${input.memberCount} members has contributed and the deadline passed ${late} ago. ` +
        `I will release it to ${short(input.rotation[round] ?? "")}, who the program resolves from the rotation rather than from me.`,
      evidence: [...evidence, "fully funded"],
    };
  }

  /*
   * The interesting refusal.
   *
   * The program allows this payout: grace has expired, so `RoundIncomplete` no
   * longer applies. The agent declines anyway, because a payout advances the round
   * and every unpaid share for it is forfeited the moment it lands — the recipient
   * cannot go back and collect them. Waiting costs the recipient time; paying costs
   * them money. Time is the cheaper loss.
   */
  if (policy.allowPayout) {
    const graceLeft = input.nextPayoutTs + Math.max(0, input.graceSecs) - now;
    const owing = unpaid.map((member) => short(member.owner)).join(", ");
    return {
      kind: "wait",
      reason:
        `Round ${round} is short: ${input.roundPaid}/${input.memberCount} paid${owing ? `, with ${owing} owing` : ""}. ` +
        `The program would let me release it once grace expires${graceLeft > 0 ? ` (${humanise(graceLeft)} from now)` : " — it already has"} ` +
        `and giving the money away is one instruction. I am not going to: paying advances the round, and those shares are forfeited for good. ` +
        `The contributions can still arrive after the deadline, so I will wait for them.`,
      evidence: [...evidence, `${input.memberCount - input.roundPaid} outstanding`],
    };
  }

  return {
    kind: "refuse",
    reason: `Round ${round} is not funded and my mandate does not permit the actions that would help.`,
    evidence,
  };
}