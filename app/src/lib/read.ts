import { BorshCoder, type Idl } from "@coral-xyz/anchor";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { Connection, PublicKey } from "@solana/web3.js";

import idlJson from "../../../idl/imali_circles.json";
import { RPC_URL, PROGRAM_ID } from "./config";
import { creditPda, memberPda, policyPda, vaultPda } from "./pdas";

/**
 * Reads the circle straight off the chain.
 *
 * There is no database behind this page. Every number rendered in the UI is
 * deserialised from a program account or decoded from a program event, which is
 * the point of the exercise: the state you see is the state the program enforces.
 */

export const idl = idlJson as unknown as Idl;

/** One coder for the whole process — building it parses every layout in the IDL. */
export const coder = new BorshCoder(idl);

/** The program the IDL describes, as a key rather than the string that config carries. */
const PROGRAM_KEY = new PublicKey(PROGRAM_ID);

/*
 * Everything below decodes the IDL exactly as `anchor build` emits it: snake_case
 * field names, PascalCase account and enum-variant names.
 *
 * `new Program(idl, ...)` camelCases the IDL on the way in, which is why
 * `server/program.ts` can call `program.methods.executePayout`. `BorshCoder` does no
 * such thing — it looks names up verbatim. Re-deriving a second naming convention
 * here would mean two spellings of the same schema that can silently disagree, so
 * these types mirror the Rust structs field for field.
 */

/** Borsh integers come back as BN. Only these two methods are ever used. */
type Int = { toString(): string; toNumber(): number };

type RawCircle = {
  creator: PublicKey;
  mint: PublicKey;
  circle_id: Int;
  name: string;
  contribution: Int;
  period_secs: Int;
  grace_secs: Int;
  max_members: number;
  member_count: number;
  late_fee_bps: number;
  current_round: number;
  round_paid: number;
  rotation: PublicKey[];
  rotation_commitment: number[];
  next_payout_ts: Int;
  penalty_pool: Int;
  total_contributed: Int;
  total_paid_out: Int;
  created_at: Int;
  status: Record<string, unknown>;
};

type RawMember = {
  circle: PublicKey;
  owner: PublicKey;
  index: number;
  paid_mask: number;
  rounds_missed: number;
  rounds_on_time: number;
  penalty_owed: Int;
  debt: Int;
  has_received: boolean;
  last_marked_round: number;
  joined_at: Int;
};

type RawCredit = {
  owner: PublicKey;
  rounds_paid: Int;
  rounds_missed: Int;
  circles_completed: Int;
  on_time_streak: number;
  best_streak: number;
  volume: Int;
  score: number;
};

type RawPolicy = {
  circle: PublicKey;
  agent: PublicKey;
  max_actions_per_epoch: number;
  actions_used: number;
  epoch_start: Int;
  epoch_len: Int;
  expires_at: Int;
  allow_payout: boolean;
  allow_mark_late: boolean;
};

export type MemberView = {
  owner: string;
  index: number;
  paidMask: number;
  paidThisRound: boolean;
  /** `last_marked_round == current_round`. The program rejects a second mark. */
  markedLateThisRound: boolean;
  hasReceived: boolean;
  penaltyOwed: string;
  debt: string;
  roundsMissed: number;
  roundsOnTime: number;
  credit: {
    score: number;
    roundsPaid: string;
    roundsMissed: string;
    circlesCompleted: string;
    onTimeStreak: number;
    bestStreak: number;
    volume: string;
  } | null;
};

export type PolicyView = {
  address: string;
  agent: string;
  maxActionsPerEpoch: number;
  actionsUsed: number;
  epochStart: number;
  epochLen: number;
  expiresAt: number;
  allowPayout: boolean;
  allowMarkLate: boolean;
};

export type RoundView = {
  round: number;
  recipient: string;
  /** `paid` once the round is settled, `open` while it is the current round. */
  state: "paid" | "open" | "upcoming";
  funded: number;
};

export type EventView = {
  name: string;
  signature: string;
  blockTime: number | null;
  data: Record<string, string | number | boolean | null>;
};

export type CircleSnapshot = {
  address: string;
  creator: string;
  mint: string;
  vault: string;
  name: string;
  status: "forming" | "active" | "completed";
  contribution: string;
  periodSecs: number;
  graceSecs: number;
  lateFeeBps: number;
  maxMembers: number;
  memberCount: number;
  currentRound: number;
  roundPaid: number;
  nextPayoutTs: number;
  penaltyPool: string;
  totalContributed: string;
  totalPaidOut: string;
  createdAt: number;
  vaultBalance: string;
  rotation: string[];
  /** `sha256(order ‖ salt)` as hex, or "" while it is still zeroed. */
  rotationCommitment: string;
  members: MemberView[];
  rounds: RoundView[];
  policy: PolicyView | null;
  events: EventView[];
  /**
   * True when the cluster refused the event read. An empty feed is then not
   * evidence of an empty history, and the console must not say it is.
   */
  eventsUnread: boolean;
};

let cached: Connection | null = null;

export function getConnection(): Connection {
  if (!cached) {
    cached = new Connection(RPC_URL, { commitment: "confirmed" });
  }
  return cached;
}

/** A Borsh enum decodes as `{ Active: {} }` — the variant name is the only key. */
const toStatus = (raw: Record<string, unknown>): CircleSnapshot["status"] => {
  const variant = String(Object.keys(raw)[0] ?? "").toLowerCase();
  if (variant === "active") return "active";
  if (variant === "completed") return "completed";
  return "forming";
};

const toNumber = (value: Int | number | undefined | null): number =>
  typeof value === "number" ? value : Number(value?.toNumber?.() ?? 0);

const toStringInt = (value: Int | undefined | null): string =>
  value ? value.toString() : "0";

/**
 * Address of the vault: the associated token account of the `["vault", circle]` PDA.
 * That owner is off the ed25519 curve, and `getAssociatedTokenAddressSync` rejects
 * such an owner unless told to allow it — this is the same derivation the program
 * performs on chain, which has no curve check.
 */
export const vaultAddress = (circle: PublicKey | string, mint: PublicKey | string): PublicKey =>
  getAssociatedTokenAddressSync(new PublicKey(mint), vaultPda(circle), true);

export async function loadCircle(address: string): Promise<CircleSnapshot | null> {
  const connection = getConnection();
  let circleKey: PublicKey;
  try {
    circleKey = new PublicKey(address);
  } catch {
    return null;
  }

  const account = await connection.getAccountInfo(circleKey).catch(() => null);
  if (!account) return null;

  let raw: RawCircle;
  try {
    raw = coder.accounts.decode("Circle", account.data) as RawCircle;
  } catch {
    return null;
  }

  // `join_circle` writes `rotation[index] = wallet` at join time, so the rotation is
  // already the member list, in join order, before the circle starts. The reveal
  // only fixes who is paid when; it does not introduce new members.
  const owners = raw.rotation.slice(0, raw.member_count).map((key) => key.toBase58());
  const mint = raw.mint.toBase58();
  const vault = vaultAddress(circleKey, mint).toBase58();

  const [memberAccounts, creditAccounts, policyAccount, vaultBalance] = await Promise.all([
    connection.getMultipleAccountsInfo(owners.map((owner) => memberPda(circleKey, owner))).catch(() => []),
    connection.getMultipleAccountsInfo(owners.map((owner) => creditPda(owner))).catch(() => []),
    connection.getAccountInfo(policyPda(circleKey)).catch(() => null),
    connection
      .getTokenAccountBalance(new PublicKey(vault))
      .then((result) => result.value.amount)
      .catch(() => "0"),
  ]);

  const status = toStatus(raw.status);
  const currentRound = raw.current_round;

  const members: MemberView[] = owners.map((owner, index) => {
    const memberInfo = memberAccounts[index] ?? null;
    const creditInfo = creditAccounts[index] ?? null;

    let member: RawMember | null = null;
    if (memberInfo) {
      try {
        member = coder.accounts.decode("Member", memberInfo.data) as RawMember;
      } catch {
        member = null;
      }
    }


    let credit: MemberView["credit"] = null;
    if (creditInfo) {
      try {
        const record = coder.accounts.decode("CreditRecord", creditInfo.data) as RawCredit;
        credit = {
          score: record.score,
          roundsPaid: toStringInt(record.rounds_paid),
          roundsMissed: toStringInt(record.rounds_missed),
          circlesCompleted: toStringInt(record.circles_completed),
          onTimeStreak: record.on_time_streak,
          bestStreak: record.best_streak,
          volume: toStringInt(record.volume),
        };
      } catch {
        credit = null;
      }
    }

    return {
      owner,
      index,
      paidMask: member?.paid_mask ?? 0,
      paidThisRound: member ? (member.paid_mask & (1 << currentRound)) !== 0 : false,
      markedLateThisRound: member?.last_marked_round === currentRound,
      hasReceived: member?.has_received ?? false,
      penaltyOwed: toStringInt(member?.penalty_owed),
      debt: toStringInt(member?.debt),
      roundsMissed: member?.rounds_missed ?? 0,
      roundsOnTime: member?.rounds_on_time ?? 0,
      credit,
    };
  });

  const rounds: RoundView[] = owners.map((recipient, round) => ({
    round,
    recipient,
    state: round < currentRound ? "paid" : round === currentRound ? "open" : "upcoming",
    funded: round === currentRound ? raw.round_paid : round < currentRound ? raw.member_count : 0,
  }));

  let policy: PolicyView | null = null;
  if (policyAccount) {
    try {
      const decoded = coder.accounts.decode("AgentPolicy", policyAccount.data) as RawPolicy;
      policy = {
        address: policyPda(circleKey).toBase58(),
        agent: decoded.agent.toBase58(),
        maxActionsPerEpoch: decoded.max_actions_per_epoch,
        actionsUsed: decoded.actions_used,
        epochStart: toNumber(decoded.epoch_start),
        epochLen: toNumber(decoded.epoch_len),
        expiresAt: toNumber(decoded.expires_at),
        allowPayout: decoded.allow_payout,
        allowMarkLate: decoded.allow_mark_late,
      };
    } catch {
      policy = null;
    }
  }

  return {
    address: circleKey.toBase58(),
    creator: raw.creator.toBase58(),
    mint,
    vault,
    name: raw.name,
    status,
    contribution: toStringInt(raw.contribution),
    periodSecs: toNumber(raw.period_secs),
    graceSecs: toNumber(raw.grace_secs),
    lateFeeBps: raw.late_fee_bps,
    maxMembers: raw.max_members,
    memberCount: raw.member_count,
    currentRound,
    roundPaid: raw.round_paid,
    nextPayoutTs: toNumber(raw.next_payout_ts),
    penaltyPool: toStringInt(raw.penalty_pool),
    totalContributed: toStringInt(raw.total_contributed),
    totalPaidOut: toStringInt(raw.total_paid_out),
    createdAt: toNumber(raw.created_at),
    vaultBalance,
    rotation: owners,
    rotationCommitment: Buffer.from(raw.rotation_commitment ?? []).toString("hex"),
    members,
    rounds,
    policy,
    events: [],
    eventsUnread: false,
  };
}

/**
 * Flatten an event field to something a React server component can render.
 * Borsh hands back BNs and PublicKeys; a page needs strings and numbers.
 */
function coerce(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean" || typeof value === "number" || typeof value === "string") {
    return value;
  }
  if (typeof value === "object") {
    const candidate = value as { toBase58?: () => string; toString?: () => string };
    if (typeof candidate.toBase58 === "function") return candidate.toBase58();
    if (typeof candidate.toString === "function" && candidate.toString !== Object.prototype.toString) {
      return candidate.toString();
    }
  }
  return null;
}

/**
 * A feed, plus whether the cluster actually answered.
 *
 * `unread` exists because an empty array is ambiguous: it is what a circle with
 * no history looks like, and it is also what the public devnet RPC returns when
 * it throttles getSignaturesForAddress. This console used to print "no events
 * yet" for both, which read as an inert product on a circle that already had
 * seven transactions behind it. Asked once more, then admitted.
 */
export type EventFeed = { events: EventView[]; unread: boolean };

export async function loadEvents(
  circleAddress: string,
  limit = 6
): Promise<EventFeed> {
  const connection = getConnection();
  let key: PublicKey;
  try {
    key = new PublicKey(circleAddress);
  } catch {
    return { events: [], unread: false };
  }

  // getSignaturesForAddress is the most aggressively throttled method on the
  // public devnet RPC, and it fails on exactly the first load a visitor sees.
  let signatures: { signature: string }[] = [];
  let unread = false;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      signatures = await connection.getSignaturesForAddress(key, { limit });
      unread = false;
      break;
    } catch {
      unread = true;
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }

  const transactions = await Promise.all(
    signatures.map((entry) =>
      connection
        .getTransaction(entry.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" })
        .catch(() => null)
    )
  );

  const events: EventView[] = [];

  for (let i = 0; i < transactions.length; i += 1) {
    const tx = transactions[i];
    if (!tx?.meta?.logMessages) continue;

    for (const line of tx.meta.logMessages) {
      if (!line.startsWith("Program data: ")) continue;

      let decoded: { name: string; data: Record<string, unknown> } | null = null;
      try {
        decoded = coder.events.decode(line) as { name: string; data: Record<string, unknown> } | null;
      } catch {
        decoded = null;
      }
      if (!decoded) continue;

      const data: EventView["data"] = {};
      for (const [field, value] of Object.entries(decoded.data ?? {})) {
        data[field] = coerce(value);
      }

      events.push({
        name: decoded.name,
        signature: signatures[i].signature,
        blockTime: tx.blockTime ?? null,
        data,
      });
    }
  }

  // Every transaction read coming back null is throttling, not six missing
  // transactions: a signature we were told about must resolve to something.
  if (signatures.length > 0 && transactions.every((tx) => tx === null)) unread = true;

  return { events: events.slice(0, 12), unread };
}

export async function loadSnapshot(address: string): Promise<CircleSnapshot | null> {
  const snapshot = await loadCircle(address);
  if (!snapshot) return null;
  // A throw here means we do not know, which is different from "nothing happened".
  const feed = await loadEvents(address).catch(() => ({ events: [], unread: true }));
  return { ...snapshot, events: feed.events, eventsUnread: feed.unread };
}

/** The fields a directory row needs — a snapshot carries far more than a list does. */
export type CircleSummary = {
  address: string;
  name: string;
  status: CircleSnapshot["status"];
  contribution: string;
  memberCount: number;
  maxMembers: number;
  currentRound: number;
  createdAt: number;
};

export const toSummary = (snapshot: CircleSnapshot): CircleSummary => ({
  address: snapshot.address,
  name: snapshot.name,
  status: snapshot.status,
  contribution: snapshot.contribution,
  memberCount: snapshot.memberCount,
  maxMembers: snapshot.maxMembers,
  currentRound: snapshot.currentRound,
  createdAt: snapshot.createdAt,
});

/**
 * Every circle the program knows about.
 *
 * The discriminator filter is what keeps this bounded: the cluster returns only
 * Circle accounts rather than every member, vault and policy that shares the program
 * id. Public devnet rate-limits `getProgramAccounts`, so an empty result here means
 * "ask again", never "no circles exist" — the callers say so rather than claiming
 * the directory is empty.
 */
export async function listCircles(limit = 24): Promise<CircleSummary[]> {
  let discriminator: string;
  try {
    discriminator = coder.accounts.memcmp("Circle");
  } catch {
    return [];
  }

  const accounts = await getConnection()
    .getProgramAccounts(PROGRAM_KEY, { filters: [{ memcmp: { offset: 0, bytes: discriminator } }] })
    .catch(() => []);

  const summaries: CircleSummary[] = [];
  for (const { pubkey, account } of accounts) {
    try {
      const raw = coder.accounts.decode("Circle", account.data) as RawCircle;
      summaries.push(
        toSummary({
          address: pubkey.toBase58(),
          creator: raw.creator.toBase58(),
          mint: raw.mint.toBase58(),
          vault: "",
          name: raw.name,
          status: toStatus(raw.status),
          contribution: toStringInt(raw.contribution),
          periodSecs: toNumber(raw.period_secs),
          graceSecs: toNumber(raw.grace_secs),
          lateFeeBps: raw.late_fee_bps,
          maxMembers: raw.max_members,
          memberCount: raw.member_count,
          currentRound: raw.current_round,
          roundPaid: raw.round_paid,
          nextPayoutTs: toNumber(raw.next_payout_ts),
          penaltyPool: toStringInt(raw.penalty_pool),
          totalContributed: toStringInt(raw.total_contributed),
          totalPaidOut: toStringInt(raw.total_paid_out),
          createdAt: toNumber(raw.created_at),
          vaultBalance: "0",
          rotation: [],
          rotationCommitment: Buffer.from(raw.rotation_commitment ?? []).toString("hex"),
          members: [],
          rounds: [],
          policy: null,
          events: [],
          eventsUnread: false,
        })
      );
    } catch {
      // A Circle that will not decode is not a Circle; skip it rather than fail the page.
    }
  }

  summaries.sort((a, b) => b.createdAt - a.createdAt);
  return summaries.slice(0, limit);
}

/**
 * The circles one wallet belongs to.
 *
 * A membership is a `Member` account whose owner field is the wallet, so the filter
 * is two memcmps: the Member discriminator, then the owner at `8 + 32` (past the
 * discriminator and the `circle` key). Nothing is indexed; the cluster answers.
 */
export async function loadMyCircles(owner: string, limit = 8): Promise<CircleSummary[]> {
  let ownerKey: PublicKey;
  try {
    ownerKey = new PublicKey(owner);
  } catch {
    return [];
  }

  let discriminator: string;
  try {
    discriminator = coder.accounts.memcmp("Member");
  } catch {
    return [];
  }

  const accounts = await getConnection()
    .getProgramAccounts(PROGRAM_KEY, {
      filters: [
        { memcmp: { offset: 0, bytes: discriminator } },
        { memcmp: { offset: 40, bytes: ownerKey.toBase58() } },
      ],
    })
    .catch(() => []);

  const addresses = new Set<string>();
  for (const { account } of accounts) {
    try {
      const member = coder.accounts.decode("Member", account.data) as RawMember;
      addresses.add(member.circle.toBase58());
    } catch {
      // Skip anything that does not decode as a Member.
    }
  }

  const snapshots = await Promise.all(
    [...addresses].slice(0, limit).map((address) => loadCircle(address).catch(() => null))
  );

  return snapshots.filter((snapshot): snapshot is CircleSnapshot => snapshot !== null).map(toSummary);
}
