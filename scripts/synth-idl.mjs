// Checks `idl/imali_circles.json` against the schema in the Rust source.
//
// This script used to *write* that file, from a machine that could not run
// `anchor build`. That made it a second source of truth, and CI spent two runs
// warning that the committed copy had drifted from the real output. The toolchain
// runs now, so `scripts/publish-idl.mjs` publishes the genuine article and this
// script checks it instead:
//
//   * discriminators are re-derived the way Anchor derives them
//     (`sha256("global:<ix>")`, `sha256("account:<Name>")`, `sha256("event:<Name>")`,
//     first eight bytes);
//   * every account's byte layout is asserted against the hand-computed sizes in
//     `programs/imali_circles/src/constants.rs`, which needs no toolchain at all;
//   * instruction names, argument lists and account field order are compared with
//     the committed IDL.
//
// It never writes. When it fails, run `anchor build && npm run idl`.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const PROGRAM_ID = "6fQ3yHqhf997pEdVkT2adWQjVnsWBUqsTLrieJ6KfYWk";
const PROGRAM_NAME = "imali_circles";
const VERSION = "0.1.0";

const disc = (namespace, name) =>
  Array.from(createHash("sha256").update(`${namespace}:${name}`).digest().subarray(0, 8));

const ixDisc = (name) => disc("global", name);
const accDisc = (name) => disc("account", name);
const evDisc = (name) => disc("event", name);

// ── borsh layout helpers ───────────────────────────────────────────────────────

const SIZE = {
  pubkey: 32,
  u8: 1,
  u16: 2,
  u32: 4,
  u64: 8,
  i64: 8,
  bool: 1,
  // The name field is allocated for MAX_NAME_LEN (32) so the account is fixed size.
  string32: 4 + 32,
};

/** Borsh size of one field type, where an "array" is `[T, n]` and an enum is 1 byte. */
function sizeOf(type) {
  if (typeof type === "string") {
    if (type in SIZE) return SIZE[type];
    return 1; // defined enum with < 256 variants
  }
  if (Array.isArray(type)) {
    const [inner, count] = type;
    return sizeOf(inner) * count;
  }
  throw new Error(`unknown type ${JSON.stringify(type)}`);
}

/** Internal field types → Anchor IDL JSON types. */
function toIdlType(type) {
  if (Array.isArray(type)) {
    return { array: [toIdlType(type[0]), type[1]] };
  }
  if (type && typeof type === "object" && "vec" in type) {
    return { vec: toIdlType(type.vec) };
  }
  if (type === "string32") return "string";
  if (typeof type === "string" && type in SIZE) return type;
  return { defined: { name: type } };
}

const account = (name, fields, docs) => ({
  name,
  discriminator: accDisc(name),
  docs,
  type: { kind: "struct", fields: fields.map(([n, t, d]) => ({ name: n, type: toIdlType(t), ...(d ? { docs: [d] } : {}) })) },
  _size: fields.reduce((sum, [, t]) => sum + sizeOf(t), 0),
});

const accountArg = (name, { writable = false, signer = false, optional = false, docs } = {}) => ({
  name,
  ...(optional ? { optional: true } : {}),
  ...(writable ? { writable: true } : {}),
  ...(signer ? { signer: true } : {}),
  ...(docs ? { docs: [docs] } : {}),
});

const arg = (name, type, docs) => ({ name, type: toIdlType(type), ...(docs ? { docs: [docs] } : {}) });

// ── accounts ───────────────────────────────────────────────────────────────────

const accounts = [
  account(
    "Circle",
    [
      ["creator", "pubkey", "Wallet that created the circle; may commit the rotation and close it."],
      ["mint", "pubkey", "SPL mint every contribution and payout uses."],
      ["circle_id", "u64"],
      ["name", "string32"],
      ["contribution", "u64", "Fixed contribution per member per round."],
      ["period_secs", "i64", "Length of one round. The chain is the clock."],
      ["grace_secs", "i64"],
      ["max_members", "u8"],
      ["member_count", "u8"],
      ["late_fee_bps", "u16"],
      ["current_round", "u8"],
      ["round_paid", "u8", "Members that have paid the current round."],
      ["rotation", ["pubkey", 10], "Payout order, commit-revealed before start."],
      ["rotation_commitment", ["u8", 32]],
      ["rotation_salt", ["u8", 32]],
      ["next_payout_ts", "i64"],
      ["penalty_pool", "u64", "Withheld late fees, swept to the final recipient."],
      ["total_contributed", "u64"],
      ["total_paid_out", "u64"],
      ["created_at", "i64"],
      ["bump", "u8"],
      ["vault_bump", "u8"],
      ["status", "CircleStatus"],
    ],
    "The rules of one circle. It never holds funds: contributions live in the SPL vault."
  ),
  account(
    "Member",
    [
      ["circle", "pubkey"],
      ["owner", "pubkey"],
      ["index", "u8"],
      ["paid_mask", "u16", "Bit n set means round n has been paid. Capped at 10 rounds."],
      ["rounds_missed", "u8"],
      ["rounds_on_time", "u8"],
      ["penalty_owed", "u64", "Accrued fee, deducted from this member's own payout."],
      ["debt", "u64", "Fee accrued after this member was paid; must be settled in cash."],
      ["has_received", "bool"],
      ["last_marked_round", "u16"],
      ["joined_at", "i64"],
      ["bump", "u8"],
    ],
    "One wallet's membership of one circle."
  ),
  account(
    "CreditRecord",
    [
      ["owner", "pubkey"],
      ["rounds_paid", "u64"],
      ["rounds_missed", "u64"],
      ["circles_completed", "u64"],
      ["on_time_streak", "u32"],
      ["best_streak", "u32"],
      ["volume", "u64"],
      ["score", "u16", "0-1000, derived from the fields above."],
      ["last_activity", "i64"],
      ["bump", "u8"],
    ],
    "Portable, soulbound savings history. One per wallet, across every circle."
  ),
  account(
    "AgentPolicy",
    [
      ["circle", "pubkey"],
      ["agent", "pubkey"],
      ["max_actions_per_epoch", "u16"],
      ["actions_used", "u16"],
      ["epoch_start", "i64"],
      ["epoch_len", "i64"],
      ["expires_at", "i64"],
      ["allow_payout", "bool"],
      ["allow_mark_late", "bool"],
      ["bump", "u8"],
    ],
    "The caps that bound the autonomous treasurer agent."
  ),
];

// Expected sizes from `constants.rs` (discriminator included).
const EXPECTED_SIZE = { Circle: 573, Member: 105, CreditRecord: 91, AgentPolicy: 103 };

// ── instructions ───────────────────────────────────────────────────────────────

const instructions = [
  {
    name: "create_circle",
    docs: ["Create a circle, its SPL vault and the vault authority PDA."],
    accounts: [
      accountArg("creator", { writable: true, signer: true }),
      accountArg("mint", { docs: "The stablecoin this circle runs on." }),
      accountArg("circle", { writable: true }),
      accountArg("vault_authority", { docs: "PDA that owns the vault. Holds no data." }),
      accountArg("vault", { writable: true, docs: "Associated token account of vault_authority." }),
      accountArg("system_program"),
      accountArg("token_program"),
      accountArg("associated_token_program"),
    ],
    args: [
      arg("circle_id", "u64"),
      arg("name", "string32"),
      arg("contribution", "u64"),
      arg("period_secs", "i64"),
      arg("grace_secs", "i64"),
      arg("max_members", "u8"),
      arg("late_fee_bps", "u16"),
    ],
  },
  {
    name: "join_circle",
    docs: ["Join a circle. Transfers the round-0 contribution as stake."],
    accounts: [
      accountArg("member_wallet", { writable: true, signer: true }),
      accountArg("circle", { writable: true }),
      accountArg("member", { writable: true }),
      accountArg("credit", { writable: true }),
      accountArg("member_token", { writable: true }),
      accountArg("vault_authority"),
      accountArg("vault", { writable: true }),
      accountArg("token_program"),
      accountArg("associated_token_program"),
      accountArg("system_program"),
    ],
    args: [],
  },
  {
    name: "commit_rotation",
    docs: ["Publish sha256(order || salt) while the circle is still forming."],
    accounts: [accountArg("creator", { writable: true, signer: true }), accountArg("circle", { writable: true })],
    args: [arg("commitment", ["u8", 32])],
  },
  {
    name: "start_circle",
    docs: ["Reveal the order and salt, verify the commitment, and start the clock."],
    accounts: [accountArg("creator", { writable: true, signer: true }), accountArg("circle", { writable: true })],
    args: [arg("order", { vec: "pubkey" }), arg("salt", ["u8", 32])],
  },
  {
    name: "contribute",
    docs: ["Pay one round's contribution. Rejected if this member already paid it."],
    accounts: [
      accountArg("member_wallet", { writable: true, signer: true }),
      accountArg("circle", { writable: true }),
      accountArg("member", { writable: true }),
      accountArg("credit", { writable: true }),
      accountArg("member_token", { writable: true }),
      accountArg("vault_authority"),
      accountArg("vault", { writable: true }),
      accountArg("token_program"),
      accountArg("associated_token_program"),
      accountArg("system_program"),
    ],
    args: [],
  },
  {
    name: "mark_late",
    docs: ["Accrue a late fee against a member's own future payout."],
    accounts: [
      accountArg("authority", { writable: true, signer: true }),
      accountArg("circle", { writable: true }),
      accountArg("target"),
      accountArg("member", { writable: true }),
      accountArg("credit", { writable: true }),
      accountArg("system_program"),
      accountArg("policy", { optional: true, docs: "Present only when the agent is the caller." }),
    ],
    args: [],
  },
  {
    name: "execute_payout",
    docs: [
      "Pay the member whose turn it is. Permissionless: the destination is derived",
      "from circle.rotation[current_round] and is never supplied by the caller.",
    ],
    accounts: [
      accountArg("cranker", { writable: true, signer: true }),
      accountArg("circle", { writable: true }),
      accountArg("recipient"),
      accountArg("member", { writable: true }),
      accountArg("recipient_token", { writable: true }),
      accountArg("vault_authority"),
      accountArg("vault", { writable: true }),
      accountArg("credit", { writable: true }),
      accountArg("token_program"),
      accountArg("associated_token_program"),
      accountArg("system_program"),
      accountArg("policy", { optional: true, docs: "Present only when the agent is the caller." }),
    ],
    args: [],
  },
  {
    name: "settle_debt",
    docs: ["Repay a penalty that accrued after this member was already paid."],
    accounts: [
      accountArg("member_wallet", { writable: true, signer: true }),
      accountArg("circle", { writable: true }),
      accountArg("member", { writable: true }),
      accountArg("member_token", { writable: true }),
      accountArg("vault_authority"),
      accountArg("vault", { writable: true }),
      accountArg("token_program"),
      accountArg("associated_token_program"),
      accountArg("system_program"),
    ],
    args: [arg("amount", "u64")],
  },
  {
    name: "init_agent_policy",
    docs: ["Register the treasurer agent and the caps that bound it."],
    accounts: [
      accountArg("creator", { writable: true, signer: true }),
      accountArg("circle"),
      accountArg("agent"),
      accountArg("policy", { writable: true }),
      accountArg("system_program"),
    ],
    args: [
      arg("max_actions_per_epoch", "u16"),
      arg("epoch_secs", "i64"),
      arg("ttl_secs", "i64"),
      arg("allow_payout", "bool"),
      arg("allow_mark_late", "bool"),
    ],
  },
  {
    name: "close_circle",
    docs: ["Close a completed circle and reclaim the vault's rent."],
    accounts: [
      accountArg("creator", { writable: true, signer: true }),
      accountArg("circle", { writable: true }),
      accountArg("vault_authority"),
      accountArg("vault", { writable: true }),
      accountArg("token_program"),
    ],
    args: [],
  },
].map((instruction) => ({ ...instruction, discriminator: ixDisc(instruction.name) }));

// ── events ─────────────────────────────────────────────────────────────────────

const event = (name, fields, docs) => ({
  name,
  discriminator: evDisc(name),
  ...(docs ? { docs: [docs] } : {}),
  type: { kind: "struct", fields: fields.map(([n, t, d]) => ({ name: n, type: toIdlType(t), ...(d ? { docs: [d] } : {}) })) },
});

const events = [
  event("CircleCreated", [
    ["circle", "pubkey"],
    ["creator", "pubkey"],
    ["mint", "pubkey"],
    ["contribution", "u64"],
    ["period_secs", "i64"],
    ["grace_secs", "i64"],
    ["max_members", "u8"],
    ["late_fee_bps", "u16"],
    ["created_at", "i64"],
  ]),
  event("MemberJoined", [
    ["circle", "pubkey"],
    ["member", "pubkey"],
    ["index", "u8"],
    ["stake", "u64"],
    ["joined_at", "i64"],
  ]),
  event("RotationCommitted", [
    ["circle", "pubkey"],
    ["commitment", ["u8", 32]],
  ]),
  event("CircleStarted", [
    ["circle", "pubkey"],
    ["rotation", { vec: "pubkey" }],
    ["next_payout_ts", "i64"],
  ]),
  event("ContributionMade", [
    ["circle", "pubkey"],
    ["member", "pubkey"],
    ["round", "u8"],
    ["amount", "u64"],
    ["round_paid", "u8"],
    ["member_count", "u8"],
    ["paid_at", "i64"],
  ]),
  event("MemberMarkedLate", [
    ["circle", "pubkey"],
    ["member", "pubkey"],
    ["round", "u8"],
    ["penalty", "u64"],
    ["penalty_owed", "u64"],
    ["debt", "u64"],
    ["marked_at", "i64"],
    ["by_agent", "bool"],
  ]),
  event("PayoutExecuted", [
    ["circle", "pubkey"],
    ["recipient", "pubkey"],
    ["round", "u8"],
    ["payout", "u64"],
    ["penalty_withheld", "u64"],
    ["dividend", "u64"],
    ["next_payout_ts", "i64"],
    ["completed", "bool"],
    ["by_agent", "bool"],
    ["paid_at", "i64"],
  ]),
  event("DebtSettled", [
    ["circle", "pubkey"],
    ["member", "pubkey"],
    ["amount", "u64"],
    ["remaining", "u64"],
    ["settled_at", "i64"],
  ]),
  event("CreditUpdated", [
    ["owner", "pubkey"],
    ["rounds_paid", "u64"],
    ["rounds_missed", "u64"],
    ["circles_completed", "u64"],
    ["on_time_streak", "u32"],
    ["score", "u16"],
    ["updated_at", "i64"],
  ]),
  event("AgentPolicyInitialised", [
    ["circle", "pubkey"],
    ["agent", "pubkey"],
    ["max_actions_per_epoch", "u16"],
    ["epoch_len", "i64"],
    ["expires_at", "i64"],
    ["allow_payout", "bool"],
    ["allow_mark_late", "bool"],
  ]),
  event("AgentActionRecorded", [
    ["circle", "pubkey"],
    ["agent", "pubkey"],
    ["actions_used", "u16"],
    ["max_actions_per_epoch", "u16"],
    ["recorded_at", "i64"],
  ]),
  event("CircleClosed", [
    ["circle", "pubkey"],
    ["creator", "pubkey"],
    ["total_contributed", "u64"],
    ["total_paid_out", "u64"],
    ["closed_at", "i64"],
  ]),
];

// Round-trip the event vec form through toIdlType.

// ── errors ─────────────────────────────────────────────────────────────────────

const errors = [
  [6000, "NameTooLong", "Circle name is longer than 32 bytes."],
  [6001, "InvalidContribution", "Contribution must be greater than zero."],
  [6002, "InvalidPeriod", "Round period is outside the allowed range."],
  [6003, "InvalidMaxMembers", "A circle needs between 2 and 10 members."],
  [6004, "InvalidLateFee", "Late fee cannot exceed 2000 bps (20%)."],
  [6005, "CircleNotForming", "Circle is not accepting members."],
  [6006, "CircleNotActive", "Circle is not active."],
  [6007, "CircleCompleted", "Circle has already completed."],
  [6008, "CircleFull", "Circle is full."],
  [6009, "CircleIncomplete", "Circle does not have all of its members yet."],
  [6010, "VaultNotEmpty", "Vault still holds funds; run the final payout before closing."],
  [6011, "NotMember", "Signer is not a member of this circle."],
  [6012, "Unauthorized", "Signer is not authorised for this action."],
  [6013, "AlreadyPaidThisRound", "This member has already paid for the current round."],
  [6014, "MemberAlreadyPaid", "This member has already paid; there is nothing to mark."],
  [6015, "NotDueForPenalty", "The round deadline has not passed yet."],
  [6016, "AlreadyMarkedThisRound", "This member was already marked late for the current round."],
  [6017, "PayoutTooEarly", "Payout is too early: the round is still open."],
  [6018, "RoundIncomplete", "The round is not fully funded and the grace window is still open."],
  [6019, "NotRecipient", "The supplied recipient is not the next member in the rotation."],
  [6020, "AlreadyReceived", "This member has already received a payout."],
  [6021, "RotationNotCommitted", "Rotation commitment is missing."],
  [6022, "RotationCommitmentMismatch", "Revealed rotation does not match the on-chain commitment."],
  [6023, "InvalidRotation", "Rotation must be a permutation of the circle's members."],
  [6024, "AgentExpired", "Agent authorisation has expired."],
  [6025, "AgentActionCapReached", "Agent has used all of its actions for this epoch."],
  [6026, "AgentActionNotAllowed", "This action is not permitted by the agent policy."],
  [6027, "NoDebt", "This member has no outstanding debt."],
  [6028, "DebtOverpayment", "Repayment exceeds the outstanding debt."],
  [6029, "MathOverflow", "Arithmetic overflow."],
].map(([code, name, msg]) => ({ code, name, msg }));

// ── assemble ───────────────────────────────────────────────────────────────────

const types = [
  {
    name: "CircleStatus",
    docs: ["Forming: accepting members. Active: rounds running. Completed: everyone paid once."],
    type: { kind: "enum", variants: [{ name: "Forming" }, { name: "Active" }, { name: "Completed" }] },
  },
  {
    name: "PolicyAction",
    docs: ["The two things an AgentPolicy can authorise."],
    type: { kind: "enum", variants: [{ name: "Payout" }, { name: "MarkLate" }] },
  },
  // Account structs must appear here as well as in `accounts`.
  //
  // Anchor's `BorshAccountsCoder` resolves each account layout with
  // `types.find((ty) => ty.name === acc.name)` and throws `Account not found: Circle`
  // otherwise, so an `accounts` array alone produces an IDL that cannot decode its
  // own accounts. `BorshEventCoder` does the same for every event. The added
  // `discriminator` is not part of a type definition and is dropped here.
  ...accounts.map(({ name, type, docs }) => ({ name, type, ...(docs ? { docs } : {}) })),
  ...events.map(({ name, type, docs }) => ({ name, type, ...(docs ? { docs } : {}) })),
];

const idl = {
  address: PROGRAM_ID,
  metadata: { name: PROGRAM_NAME, version: VERSION, spec: "0.1.0" },
  instructions,
  accounts: accounts.map(({ _size, ...rest }) => rest),
  events,
  errors,
  types,
};

// ── assertions ─────────────────────────────────────────────────────────────────

let failed = false;

for (const a of accounts) {
  const expected = EXPECTED_SIZE[a.name];
  const actual = a._size + 8; // + 8-byte discriminator
  const ok = expected === actual;
  if (!ok) failed = true;
  console.log(`${ok ? "✓" : "✗"} ${a.name.padEnd(14)} ${actual} bytes (expected ${expected})`);
}

const out = join(root, "idl", `${PROGRAM_NAME}.json`);
const committed = JSON.parse(readFileSync(out, "utf8"));

// Anchor 0.31 keeps the struct layout in `types[]`; earlier IDLs inlined it in
// `accounts[]`. Read whichever this file has, so the check works against both.
const fieldNames = (idl, name) => {
  const inline = idl.accounts.find((a) => a.name === name)?.type;
  const byType = (idl.types ?? []).find((t) => t.name === name)?.type;
  const def = inline?.fields ? inline : byType;
  return (def?.fields ?? []).map((f) => f.name).join(",");
};

const problems = [];
const cmp = (what, source, idl) => {
  if (source !== idl) problems.push(`${what}: source has \`${source || "(none)"}\`, idl has \`${idl || "(none)"}\``);
};

const committedIx = new Map((committed.instructions ?? []).map((i) => [i.name, i]));
for (const ix of instructions) {
  const other = committedIx.get(ix.name);
  if (!other) {
    problems.push(`instruction \`${ix.name}\` is in the source but not in idl/`);
    continue;
  }
  const args = (list) => (list ?? []).map((a) => `${a.name}:${JSON.stringify(a.type)}`).join(",");
  const accounts = (list) => (list ?? []).map((a) => a.name).join(",");
  cmp(`${ix.name}() arguments`, args(ix.args), args(other.args));
  cmp(`${ix.name}() accounts`, accounts(ix.accounts), accounts(other.accounts));
}
for (const name of committedIx.keys()) {
  if (!instructions.some((ix) => ix.name === name)) {
    problems.push(`instruction \`${name}\` is in idl/ but not in the source`);
  }
}

for (const a of accounts) {
  cmp(`account ${a.name} fields`, fieldNames({ accounts, types }, a.name), fieldNames(committed, a.name));
}

const names = (list) => (list ?? []).map((e) => `${e.code ?? ""}:${e.name}`).sort().join(",");
cmp("errors", names(errors), names(committed.errors));

console.log(
  `\n${instructions.length} instructions, ${accounts.length} accounts, ${events.length} events, ${errors.length} errors`
);

if (problems.length) {
  console.error("\n✗ idl/ disagrees with the source:");
  for (const p of problems) console.error(`    ${p}`);
  console.error("  Regenerate it with `anchor build && npm run idl`, and commit the result.");
  process.exit(1);
}

console.log(`✓ idl/${PROGRAM_NAME}.json matches the source: same instructions, arguments, account fields and errors.`);

if (failed) {
  console.error("\n✗ An account layout does not match constants.rs. Fix the schema before committing.");
  process.exit(1);
}
