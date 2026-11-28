import { PublicKey, type TransactionInstruction } from "@solana/web3.js";
import { NextResponse } from "next/server";

import { payoutAccounts, markLateAccounts, ensureAta } from "@/lib/server/accounts";
import { buildInstruction, keypairFromEnv, sendWithSigner } from "@/lib/server/program";
import { decide, type AgentDecision, type DecisionInput } from "@/lib/agent/decide";
import { policyPda } from "@/lib/pdas";
import { coder, getConnection, loadCircle } from "@/lib/read";
import type { CircleSnapshot } from "@/lib/read";

/**
 * The treasurer agent, acting on its own authority.
 *
 * This endpoint exists to demonstrate one property: the agent can act without
 * being able to choose the outcome.
 *
 *   action: "pay"        builds `execute_payout`, which takes no destination
 *                        argument; the recipient is resolved from
 *                        `circle.rotation[circle.current_round]` inside the program.
 *
 *   action: "mark_late"  picks the overdue member itself and accrues the penalty
 *                        against that member's own future payout. It cannot name a
 *                        member who has paid, one already marked this round, or act
 *                        before the deadline — the program rejects all three.
 *
 * Both are capped per epoch and expire on chain through the `AgentPolicy` account,
 * so even a compromised agent server cannot drain the vault or pay itself.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 6;
const hits = new Map<string, number[]>();

function rateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((at) => now - at < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  return false;
}

const FRIENDLY: Record<string, string> = {
  PayoutTooEarly: "The round is still open. The deadline has not passed yet.",
  RoundIncomplete: "Not everyone has contributed for this round, and the grace window is still open.",
  NotDueForPenalty: "Nobody can be marked late until the round deadline passes.",
  AlreadyMarkedThisRound: "That member has already been marked late for this round.",
  MemberAlreadyPaid: "That member has already paid, so there is nothing to mark.",
  AgentActionCapReached: "The agent has used every action in this epoch. That is the cap working.",
  AgentExpired: "The agent's authorisation has expired. That is the expiry working.",
  NotRecipient: "The derived recipient is not the next member in the rotation.",
  CircleCompleted: "Every member has been paid. The circle is finished.",
  CircleNotActive: "This circle is not active.",
};

function explain(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const match = /Error Code: (\w+)/.exec(message);
  if (match && FRIENDLY[match[1]]) return FRIENDLY[match[1]];
  return message.split("\n")[0].slice(0, 300);
}

/**
 * Re-read the event the chain actually emitted.
 *
 * The transaction is already confirmed by the time we get here, so a decode
 * failure is a reporting loss, not a failure: return null and let the UI fall
 * back to the signature alone.
 */
async function emittedEvent(signature: string, name: string): Promise<Record<string, unknown> | null> {
  try {
    const connection = getConnection();
    const confirmed = await connection.getTransaction(signature, {
      maxSupportedTransactionVersion: 0,
      commitment: "confirmed",
    });
    for (const line of confirmed?.meta?.logMessages ?? []) {
      if (!line.startsWith("Program data: ")) continue;
      const decoded = coder.events.decode(line) as { name: string; data: Record<string, unknown> } | null;
      if (decoded?.name === name) return { name: decoded.name, ...decoded.data };
    }
  } catch {
    return null;
  }
  return null;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

/**
 * Narrow a circle to the facts the decision actually depends on.
 *
 * Not the whole `CircleSnapshot`, on purpose: `decide` takes a dependency-free
 * input shape, which is what lets scripts/check-agent-decisions.mjs exercise the
 * judgement with no cluster, no Next runtime and no wallet.
 */
function toDecisionInput(snapshot: CircleSnapshot, now: number): DecisionInput {
  return {
    now,
    status: snapshot.status,
    currentRound: snapshot.currentRound,
    memberCount: snapshot.memberCount,
    roundPaid: snapshot.roundPaid,
    nextPayoutTs: snapshot.nextPayoutTs,
    graceSecs: snapshot.graceSecs,
    rotation: snapshot.rotation,
    members: snapshot.members.map((member) => ({
      owner: member.owner,
      paidThisRound: member.paidThisRound,
      markedLateThisRound: member.markedLateThisRound,
      hasReceived: member.hasReceived,
    })),
    policy: snapshot.policy
      ? {
          actionsUsed: snapshot.policy.actionsUsed,
          maxActionsPerEpoch: snapshot.policy.maxActionsPerEpoch,
          epochStart: snapshot.policy.epochStart,
          epochLen: snapshot.policy.epochLen,
          expiresAt: snapshot.policy.expiresAt,
          allowPayout: snapshot.policy.allowPayout,
          allowMarkLate: snapshot.policy.allowMarkLate,
        }
      : null,
  };
}

/**
 * The agent's plan, without spending an action on it.
 *
 * A payout is a real transaction against a three-round demo, and a reviewer
 * working through a list of links should be able to read the reasoning without
 * consuming it. This is one RPC read, signs nothing, and moves nothing.
 */
export async function GET(request: Request) {
  const address = new URL(request.url).searchParams.get("circle");
  if (!address) {
    return NextResponse.json({ message: "Add ?circle=<address>." }, { status: 400 });
  }

  const snapshot = await loadCircle(address).catch(() => null);
  if (!snapshot) {
    return NextResponse.json({ message: "That circle does not exist on this cluster." }, { status: 404 });
  }

  const agent = keypairFromEnv("AGENT_KEYPAIR");
  return NextResponse.json(
    {
      decided: decide(toDecisionInput(snapshot, nowSeconds())),
      agent: agent?.publicKey.toBase58() ?? null,
      namedByPolicy: snapshot.policy?.agent ?? null,
      roundsLeft: Math.max(0, snapshot.memberCount - snapshot.currentRound),
    },
    { headers: { "cache-control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const agent = keypairFromEnv("AGENT_KEYPAIR");
  if (!agent) {
    return NextResponse.json(
      {
        error: "no_agent_key",
        message:
          "This deployment has no agent keypair. Set AGENT_KEYPAIR to a funded devnet secret-key array to let the agent act from the browser.",
      },
      { status: 501 }
    );
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (rateLimited(ip)) {
    return NextResponse.json({ error: "rate_limited", message: "Give it a minute." }, { status: 429 });
  }

  let body: { circle?: string; action?: string; target?: string };
  let circle: PublicKey;
  try {
    body = (await request.json()) as { circle?: string; action?: string; target?: string };
    circle = new PublicKey(body.circle ?? "");
  } catch {
    return NextResponse.json({ message: "Send { circle: <address> }." }, { status: 400 });
  }

  /*
   * Three ways in. An explicit `pay` or `mark_late` is an order from the panel, and
   * the agent carries it out — worth keeping, because a judge may want to watch one
   * specific thing happen. Anything else, including no action field at all, means:
   * read the round and decide. That is the default now, because an agent that only
   * moves when someone presses the button marked "pay" is a switch with a signature.
   */
  const order = body.action === "pay" || body.action === "mark_late" ? body.action : null;

  const snapshot = await loadCircle(circle.toBase58());
  if (!snapshot) {
    return NextResponse.json({ message: "That circle does not exist on this cluster." }, { status: 404 });
  }
  if (snapshot.status !== "active") {
    return NextResponse.json(
      { message: snapshot.status === "forming" ? "The circle has not started yet." : "The circle has completed." },
      { status: 409 }
    );
  }

  /*
   * A policy names one agent, and this deployment holds one key. The directory
   * lists every circle on the cluster, so a visitor can press these buttons on
   * a circle that was seeded by an earlier run whose key no longer exists.
   *
   * Passing that policy through would surface an opaque signature error. Saying
   * it plainly is both more useful and more honest: the cap is scoped to a
   * single named assistant, which is precisely the property being demonstrated.
   */
  if (snapshot.policy && snapshot.policy.agent !== agent.publicKey.toBase58()) {
    const named = snapshot.policy.agent;
    return NextResponse.json(
      {
        error: "agent_not_authorised",
        message:
          `This circle's policy names a different agent (${named.slice(0, 4)}…${named.slice(-4)}), ` +
          "so this deployment cannot act on it. That is the scope working: one agent, one circle, " +
          "no shared authority. The featured circle on the home page is the one wired to this key.",
      },
      { status: 409 }
    );
  }

  const policyAddress = snapshot.policy ? policyPda(circle) : null;

  /*
   * Only now, with the round in hand, does the agent choose. An explicit order
   * short-circuits it; otherwise the whole decision hangs on state read a moment
   * ago and re-checked by the program.
   */
  const decided: AgentDecision | null = order ? null : decide(toDecisionInput(snapshot, nowSeconds()));

  if (decided && decided.kind !== "act") {
    // Not an error. Declining is the mandate doing its job, and the reason is the
    // most interesting thing this endpoint produces.
    return NextResponse.json({ agent: agent.publicKey.toBase58(), decided }, { status: 200 });
  }

  const action: "pay" | "mark_late" =
    decided && decided.kind === "act" ? decided.action : (order as "pay" | "mark_late");

  try {
    let instruction;
    let target: string;
    // Instructions to send. A payout also needs the recipient's token account to
    // exist, which the program no longer creates for itself.
    let extra: TransactionInstruction[] = [];

    // The member the current round will pay, derived on chain, never supplied.
    const recipient = snapshot.rotation[snapshot.currentRound];

    if (action === "mark_late") {
      /*
       * The one choice the agent gets. It is made from state it read a moment ago,
       * and the program re-checks all of it: the member must be unpaid this round,
       * unmarked this round, and past the deadline. Naming someone who has paid, or
       * calling early, fails on chain rather than being filtered here and trusted.
       *
       * Members who have already collected are considered last. Marking them is still
       * valid — the program turns the fee into debt they must settle before the
       * circle closes — but a fee that can come out of a payout still to come is the
       * mechanism this product exists for, so the agent exhausts that first.
       */
      const overdue = snapshot.members
        .filter((member) => !member.paidThisRound && !member.markedLateThisRound)
        .sort((a, b) => Number(b.owner === recipient) - Number(a.owner === recipient));

      // The agent named a member; an explicit order can name one too. Either way the
      // program re-checks that they are unpaid and unmarked for this round.
      const wanted = decided && decided.kind === "act" ? decided.target : body.target;
      const chosen = wanted ? overdue.find((member) => member.owner === wanted) : overdue[0];

      if (!chosen) {
        return NextResponse.json(
          {
            message: wanted
              ? "That member has either paid for this round or already been marked late."
              : "Everyone has paid for this round, so there is nobody to mark.",
          },
          { status: 409 }
        );
      }

      target = chosen.owner;
      instruction = await buildInstruction(
        "markLate",
        [],
        markLateAccounts(circle, agent.publicKey, new PublicKey(target), policyAddress)
      );
    } else {
      if (!recipient) {
        return NextResponse.json({ message: "There is no recipient for this round." }, { status: 409 });
      }
      target = recipient;
      const accounts = payoutAccounts(circle, new PublicKey(recipient), new PublicKey(snapshot.mint), policyAddress);
      instruction = await buildInstruction("executePayout", [], {
        cranker: agent.publicKey,
        ...accounts,
      });
      extra = [ensureAta(new PublicKey(snapshot.mint), new PublicKey(recipient), agent.publicKey)];
    }

    const signature = await sendWithSigner([...extra, instruction], agent);

    // Report what the chain actually did, not what we expected it to do.
    const event = await emittedEvent(signature, action === "mark_late" ? "MemberMarkedLate" : "PayoutExecuted");

    return NextResponse.json({
      action,
      decided,
      signature,
      round: snapshot.currentRound,
      target,
      event,
      message:
        action === "mark_late"
          ? "The agent marked an unpaid member late. The fee is owed against that member's own payout."
          : "The agent paid the next member in the rotation.",
    });
  } catch (error) {
    return NextResponse.json({ message: explain(error) }, { status: 409 });
  }
}
