/**
 * Proves the agent's judgement before any of it reaches a cluster.
 *
 * The decision function has no imports and no runtime calls — it is a pure map
 * from a round's state to a choice — so it can be loaded and interrogated here,
 * with nothing but Node. That is the point of keeping it separate from the route:
 * a claim about autonomy that can only be checked by watching a wallet is not a
 * claim you can put in front of a judge.
 *
 * Run: node scripts/check-agent-decisions.mjs
 */

const { decide, remainingActions, humanise } = await import("../app/src/lib/agent/decide.ts");

const NOW = 1_800_000_000;
const A = "A".repeat(44).slice(0, 32) + "1111";
const B = "B".repeat(32);
const C = "C".repeat(32);

const policy = (over = {}) => ({
  actionsUsed: 0,
  maxActionsPerEpoch: 4,
  epochStart: NOW,
  epochLen: 3_600,
  expiresAt: NOW + 604_800,
  allowPayout: true,
  allowMarkLate: true,
  ...over,
});

const base = (over = {}) => ({
  now: NOW,
  status: "active",
  currentRound: 0,
  memberCount: 3,
  roundPaid: 3,
  nextPayoutTs: NOW - 120,
  graceSecs: 0,
  rotation: [A, B, C],
  members: [
    { owner: A, paidThisRound: true, markedLateThisRound: false, hasReceived: false },
    { owner: B, paidThisRound: true, markedLateThisRound: false, hasReceived: false },
    { owner: C, paidThisRound: true, markedLateThisRound: false, hasReceived: false },
  ],
  policy: policy(),
  ...over,
});

const cases = [];
const check = (name, fn) => cases.push({ name, fn });
const eq = (actual, expected, what) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
};

// ── the mandate comes first ─────────────────────────────────────────────────
check("a forming circle is not the agent's business", () => {
  eq(decide(base({ status: "forming" })).kind, "refuse", "kind");
});

check("a completed circle leaves nothing to do", () => {
  eq(decide(base({ status: "completed" })).kind, "refuse", "kind");
});

check("no policy means no mandate, not a guess", () => {
  eq(decide(base({ policy: null })).kind, "refuse", "kind");
});

check("an expired mandate authorises nothing", () => {
  eq(decide(base({ policy: policy({ expiresAt: NOW - 1 }) })).kind, "refuse", "kind");
});

check("the epoch cap is spent, not exceeded", () => {
  const spent = policy({ actionsUsed: 4 });
  eq(decide(base({ policy: spent })).kind, "refuse", "kind");
  eq(remainingActions(spent, NOW), 0, "remaining");
});

check("the budget returns on its own when the epoch rolls", () => {
  const spent = policy({ actionsUsed: 4 });
  const rolled = { ...spent, epochStart: NOW - 3_600 };
  eq(remainingActions(rolled, NOW), 4, "remaining after rollover");
  eq(decide(base({ policy: rolled })).action, "pay", "action after rollover");
});

// ── the chain is the clock ──────────────────────────────────────────────────
check("before the deadline it waits, because the program would refuse", () => {
  const early = decide(base({ nextPayoutTs: NOW + 300 }));
  eq(early.kind, "wait", "kind");
  if (!early.reason.includes("5m")) throw new Error(`reason should name the wait: ${early.reason}`);
});

check("a fully funded round past its deadline is paid to the rotation", () => {
  const paid = decide(base());
  eq(paid.kind, "act", "kind");
  eq(paid.action, "pay", "action");
  eq(paid.target, A, "target comes from rotation[0]");
  if (!paid.reason.includes("fully funded")) throw new Error(`reason should say why: ${paid.reason}`);
});

// ── the mechanism: mark late while a payout is still ahead ──────────────────
check("an unpaid member is marked late before anything is paid", () => {
  const short = base({
    roundPaid: 2,
    members: [
      { owner: A, paidThisRound: true, markedLateThisRound: false, hasReceived: false },
      { owner: B, paidThisRound: false, markedLateThisRound: false, hasReceived: false },
      { owner: C, paidThisRound: true, markedLateThisRound: false, hasReceived: false },
    ],
  });
  const decision = decide(short);
  eq(decision.kind, "act", "kind");
  eq(decision.action, "mark_late", "action");
  eq(decision.target, B, "target is the member who did not pay");
  if (!decision.reason.includes("own payout")) {
    throw new Error(`a fee ahead of a payout should say so: ${decision.reason}`);
  }
});

check("a member who already collected is marked last, and it becomes debt", () => {
  const short = base({
    roundPaid: 1,
    members: [
      { owner: A, paidThisRound: false, markedLateThisRound: false, hasReceived: true },
      { owner: B, paidThisRound: false, markedLateThisRound: false, hasReceived: false },
      { owner: C, paidThisRound: true, markedLateThisRound: false, hasReceived: false },
    ],
  });
  const decision = decide(short);
  eq(decision.target, B, "prefers the member whose payout is still ahead");
  if (!decision.reason.includes("own payout")) throw new Error("reason should say the fee comes from a payout");
});

check("a member already marked this round is not marked twice", () => {
  const short = base({
    roundPaid: 2,
    members: [
      { owner: A, paidThisRound: true, markedLateThisRound: false, hasReceived: false },
      { owner: B, paidThisRound: false, markedLateThisRound: true, hasReceived: false },
      { owner: C, paidThisRound: true, markedLateThisRound: false, hasReceived: false },
    ],
  });
  eq(decide(short).kind, "wait", "nothing left to mark and the round cannot pay");
});

// ── the judgement that is not in the program ────────────────────────────────
check("it declines a payout the program would allow, and says why", () => {
  const short = base({
    roundPaid: 1,
    graceSecs: 0,
    members: [
      { owner: A, paidThisRound: true, markedLateThisRound: false, hasReceived: false },
      { owner: B, paidThisRound: false, markedLateThisRound: true, hasReceived: false },
      { owner: C, paidThisRound: false, markedLateThisRound: true, hasReceived: false },
    ],
  });
  const decision = decide(short);
  eq(decision.kind, "wait", "kind");
  eq(decision.action, undefined, "must not pay an under-funded round");
  if (!decision.reason.includes("forfeited")) throw new Error(`reason should name the forfeit: ${decision.reason}`);
});

check("a payout-only mandate pays a funded round", () => {
  const decision = decide(base({ policy: policy({ allowMarkLate: false }) }));
  eq(decision.action, "pay", "action");
});

check("a mark-late-only mandate does not pay a funded round", () => {
  const decision = decide(base({ policy: policy({ allowPayout: false }) }));
  eq(decision.kind, "refuse", "kind");
});

// ── the invariant, over every combination of the things that can vary ────────
check("it never proposes an action its mandate forbids", () => {
  for (const allowPayout of [true, false]) {
    for (const allowMarkLate of [true, false]) {
      for (const roundPaid of [0, 1, 2, 3]) {
        for (const expiresAt of [NOW - 1, NOW + 1_000]) {
          for (const actionsUsed of [0, 4]) {
            const input = base({
              roundPaid,
              policy: policy({ allowPayout, allowMarkLate, expiresAt, actionsUsed }),
            });
            const decision = decide(input);
            if (decision.kind !== "act") continue;
            if (decision.action === "pay" && !allowPayout) throw new Error("proposed a forbidden payout");
            if (decision.action === "mark_late" && !allowMarkLate) throw new Error("proposed a forbidden mark_late");
            if (expiresAt < NOW) throw new Error("acted under an expired mandate");
            if (actionsUsed >= 4 && NOW - input.policy.epochStart < 3_600) {
              throw new Error("acted with no budget left");
            }
            if (decision.action === "pay" && roundPaid < 3) throw new Error("proposed paying an under-funded round");
          }
        }
      }
    }
  }
});

check("humanise reads like a person wrote it", () => {
  eq(humanise(38), "38s", "seconds");
  eq(humanise(252), "4m 12s", "minutes");
  eq(humanise(15_120), "4h 12m", "hours");
});

// ── run ─────────────────────────────────────────────────────────────────────
let failed = 0;
for (const { name, fn } of cases) {
  try {
    fn();
    console.log(`  ok   ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`  FAIL ${name}\n       ${error.message}`);
  }
}

console.log(
  failed === 0
    ? `\nThe agent's decisions hold across ${cases.length} cases, including one it declines that the program would allow.`
    : `\n${failed} of ${cases.length} decision cases failed.`
);
// Deliberately not process.exit(): loading a .ts file spins up a type-stripping
// worker, and tearing the process down underneath it trips a libuv assertion on
// Windows. Setting the code lets Node drain its own handles and exit cleanly.
process.exitCode = failed === 0 ? 0 : 1;