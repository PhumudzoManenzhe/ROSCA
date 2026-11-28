import { createHash, randomBytes } from "node:crypto";

import { BN } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import { NextResponse } from "next/server";

import { DEMO_CIRCLE, MINT_DECIMALS } from "@/lib/config";
import {
  circleMemberAccounts,
  createCircleAccounts,
  ensureAta,
  initPolicyAccounts,
  rotationAccounts,
} from "@/lib/server/accounts";
import { buildInstruction, encodeTransaction, keypairFromEnv } from "@/lib/server/program";
import { loadCircle } from "@/lib/read";

/**
 * Builds the transaction a wallet is about to sign.
 *
 * The browser sends an address and an action; it never sends an instruction. The
 * account list — including every PDA derivation — is assembled here against live
 * on-chain state, so the client cannot point a contribution at a different circle
 * or a different member account.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = {
  action?: "create" | "join" | "contribute" | "commit" | "start";
  circle?: string;
  wallet?: string;
  /* create-only fields */
  name?: string;
  contribution?: string;
  maxMembers?: number;
  periodDays?: number;
  graceHours?: number;
  lateFeeBps?: number;
  mint?: string;
  /* start-only field: the salt handed back by the commit step */
  salt?: string;
};

/** Mirrors `constants.rs`; duplicated here only to fail before spending a request. */
const LIMITS = { nameBytes: 32, minMembers: 2, maxMembers: 10, periodDays: 365, graceHours: 168, lateFeeBps: 2000 };

const AGENT_MAX_ACTIONS = 4;
const AGENT_EPOCH_SECS = 3_600;
const AGENT_TTL_SECS = 7 * 24 * 3_600;

/** A whole-token decimal string to base units, without floating point. */
function parseUnits(value: string, decimals: number): bigint | null {
  if (!/^\d+(\.\d+)?$/.test(value.trim())) return null;
  const [whole, fraction = ""] = value.trim().split(".");
  const digits = fraction.padEnd(decimals, "0").slice(0, decimals);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(digits || "0");
}

/**
 * `sha256(order ‖ salt)` — byte for byte what `start_circle.rs` recomputes.
 *
 * The keys are concatenated in order and the salt appended, nothing else. If this
 * ever disagreed with the Rust, the reveal would fail on chain with
 * `RotationCommitmentMismatch` and every circle created here would stall in
 * `forming` — which is exactly why it is a named function and not an inline
 * expression.
 */
function commitmentFor(order: PublicKey[], salt: Buffer): Buffer {
  return createHash("sha256")
    .update(Buffer.concat([...order.map((key) => key.toBuffer()), salt]))
    .digest();
}

/**
 * Locks the payout order, then starts the clock — the second half of a circle's life.
 *
 * `commit_rotation` publishes the digest while the circle is still forming;
 * `start_circle` reveals the order and the salt, and the program refuses a reveal
 * that does not hash to what it already stored. Two instructions, two signatures.
 *
 * Doing both in one transaction would satisfy the program and demonstrate nothing,
 * so the salt goes back to the browser between the calls and comes back with the
 * second one: whoever is watching can see the digest before the reveal, which is
 * the only reason to publish it.
 *
 * The order revealed here is the order people joined. The program accepts any
 * permutation; a creator who chooses is a creator who can be asked to choose, and
 * the join order is the one choice nobody has to make.
 */
async function startRotation(body: Body) {
  let wallet: PublicKey;
  let circle: PublicKey;
  try {
    wallet = new PublicKey(body.wallet ?? "");
    circle = new PublicKey(body.circle ?? "");
  } catch {
    return NextResponse.json({ error: "circle and wallet must be base58 addresses." }, { status: 400 });
  }

  const snapshot = await loadCircle(circle.toBase58());
  if (!snapshot) {
    return NextResponse.json({ error: "That circle does not exist on this cluster." }, { status: 404 });
  }
  if (snapshot.status !== "forming") {
    return NextResponse.json({ error: "This circle has already started." }, { status: 409 });
  }
  if (snapshot.creator !== wallet.toBase58()) {
    return NextResponse.json(
      { error: "Only the wallet that created this circle can start it. That is the `has_one = creator` check on chain." },
      { status: 409 }
    );
  }
  if (snapshot.memberCount < 2 || snapshot.memberCount !== snapshot.maxMembers) {
    const missing = snapshot.maxMembers - snapshot.memberCount;
    return NextResponse.json(
      { error: `Waiting on ${missing} more member${missing === 1 ? "" : "s"} before the rotation can start.` },
      { status: 409 }
    );
  }

  const order = snapshot.rotation.map((owner) => new PublicKey(owner));

  try {
    if (body.action === "start") {
      const hex = (body.salt ?? "").trim();
      if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
        return NextResponse.json({ error: "Send back the 32-byte salt from the commit step." }, { status: 400 });
      }
      const instruction = await buildInstruction(
        "startCircle",
        [order, Array.from(Buffer.from(hex, "hex"))],
        rotationAccounts(wallet, circle)
      );
      return NextResponse.json({
        action: "start",
        transaction: await encodeTransaction([instruction], wallet),
      });
    }

    const salt = randomBytes(32);
    const commitment = commitmentFor(order, salt);
    const instruction = await buildInstruction(
      "commitRotation",
      [Array.from(commitment)],
      rotationAccounts(wallet, circle)
    );
    return NextResponse.json({
      action: "commit",
      // The digest is public the moment the transaction lands; the salt is not,
      // until the start. Both are returned so the client can show one and hold
      // the other, and neither is stored server-side.
      commitment: commitment.toString("hex"),
      salt: salt.toString("hex"),
      transaction: await encodeTransaction([instruction], wallet),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not build the transaction.";
    return NextResponse.json({ error: message.split("\n")[0] }, { status: 500 });
  }
}

/**
 * Starts a circle owned by the caller.
 *
 * Every circle runs on the seeded demo token rather than a fresh mint. A per-circle
 * mint would make each creator the mint authority over their own savings unit, which
 * is the trusted-treasurer problem this program exists to remove.
 *
 * When the deployment holds an agent key, the new circle also gets an AgentPolicy
 * naming it, so a circle started from the browser carries the same on-chain action
 * caps and expiry as the demo circle instead of having no treasurer at all.
 */
async function createCircle(body: Body) {
  let creator: PublicKey;
  try {
    creator = new PublicKey(body.wallet ?? "");
  } catch {
    return NextResponse.json({ error: "Attach a wallet before starting a circle." }, { status: 400 });
  }

  const name = (body.name ?? "").trim();
  const nameBytes = new TextEncoder().encode(name).length;
  if (nameBytes === 0 || nameBytes > LIMITS.nameBytes) {
    return NextResponse.json({ error: `The name must be 1-${LIMITS.nameBytes} bytes.` }, { status: 400 });
  }

  const contribution = parseUnits(body.contribution ?? "", MINT_DECIMALS);
  if (contribution === null || contribution <= 0n) {
    return NextResponse.json({ error: "The contribution must be a positive amount." }, { status: 400 });
  }

  const maxMembers = Number(body.maxMembers ?? 0);
  if (!Number.isInteger(maxMembers) || maxMembers < LIMITS.minMembers || maxMembers > LIMITS.maxMembers) {
    return NextResponse.json(
      { error: `A circle needs ${LIMITS.minMembers}-${LIMITS.maxMembers} members.` },
      { status: 400 }
    );
  }

  const periodDays = Number(body.periodDays ?? 0);
  if (!Number.isFinite(periodDays) || periodDays <= 0 || periodDays > LIMITS.periodDays) {
    return NextResponse.json({ error: `The round must be 1-${LIMITS.periodDays} days.` }, { status: 400 });
  }

  const graceHours = Number(body.graceHours ?? 0);
  if (!Number.isFinite(graceHours) || graceHours < 0 || graceHours > LIMITS.graceHours) {
    return NextResponse.json({ error: `The grace window must be 0-${LIMITS.graceHours} hours.` }, { status: 400 });
  }

  const lateFeeBps = Number(body.lateFeeBps ?? 500);
  if (!Number.isInteger(lateFeeBps) || lateFeeBps < 0 || lateFeeBps > LIMITS.lateFeeBps) {
    return NextResponse.json({ error: "The late fee must be at most 20%." }, { status: 400 });
  }

  // The demo circle's token is the canonical unit. `body.mint` exists only for a
  // deployment that has no demo circle configured.
  const mintSource = DEMO_CIRCLE || body.mint || "";
  if (!mintSource) {
    return NextResponse.json(
      { error: "This deployment has no token configured. Seed a circle or set NEXT_PUBLIC_DEMO_CIRCLE." },
      { status: 409 }
    );
  }

  try {
    let mint: PublicKey;
    if (DEMO_CIRCLE) {
      const demo = await loadCircle(DEMO_CIRCLE);
      if (!demo) {
        return NextResponse.json({ error: "The demo circle could not be read, so no token is known." }, { status: 409 });
      }
      mint = new PublicKey(demo.mint);
    } else {
      mint = new PublicKey(mintSource);
    }

    // Derived from the clock: a circle id only has to be unique for this creator,
    // and it keeps browser-created circles away from the seeder's 0, 1, 2.
    const circleId = BigInt(Date.now());
    const accounts = createCircleAccounts(creator, mint, circleId);

    const instructions = [
      await buildInstruction(
        "createCircle",
        [
          new BN(circleId.toString()),
          name,
          new BN(contribution.toString()),
          new BN(Math.round(periodDays * 86_400).toString()),
          new BN(Math.round(graceHours * 3_600).toString()),
          maxMembers,
          lateFeeBps,
        ],
        accounts
      ),
    ];

    const agent = keypairFromEnv("AGENT_KEYPAIR");
    if (agent) {
      instructions.push(
        await buildInstruction(
          "initAgentPolicy",
          [AGENT_MAX_ACTIONS, new BN(AGENT_EPOCH_SECS), new BN(AGENT_TTL_SECS), true, true],
          initPolicyAccounts(creator, accounts.circle, agent.publicKey)
        )
      );
    }

    const transaction = await encodeTransaction(instructions, creator);
    return NextResponse.json({
      action: "create",
      circle: accounts.circle.toBase58(),
      agent: agent?.publicKey.toBase58() ?? null,
      transaction,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not build the transaction.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Expected a JSON body." }, { status: 400 });
  }

  const { action } = body;
  if (action === "create") {
    return createCircle(body);
  }
  if (action === "commit" || action === "start") {
    return startRotation(body);
  }
  if (action !== "join" && action !== "contribute") {
    return NextResponse.json(
      { error: 'action must be "create", "join", "contribute", "commit" or "start".' },
      { status: 400 }
    );
  }

  let wallet: PublicKey;
  let circle: PublicKey;
  try {
    wallet = new PublicKey(body.wallet ?? "");
    circle = new PublicKey(body.circle ?? "");
  } catch {
    return NextResponse.json({ error: "circle and wallet must be base58 addresses." }, { status: 400 });
  }

  const snapshot = await loadCircle(circle.toBase58());
  if (!snapshot) {
    return NextResponse.json({ error: "That circle does not exist on this cluster." }, { status: 404 });
  }

  if (action === "join" && snapshot.status !== "forming") {
    return NextResponse.json({ error: "This circle is no longer accepting members." }, { status: 409 });
  }
  if (action === "contribute" && snapshot.status !== "active") {
    return NextResponse.json({ error: "This circle is not running." }, { status: 409 });
  }
  if (action === "join" && snapshot.members.some((member) => member.owner === wallet.toBase58())) {
    return NextResponse.json({ error: "This wallet has already joined." }, { status: 409 });
  }

  try {
    const accounts = circleMemberAccounts(circle, wallet, new PublicKey(snapshot.mint));
    const instruction = await buildInstruction(action === "join" ? "joinCircle" : "contribute", [], {
      ...accounts,
    });
    // The program no longer creates the member's token account, so the wallet's
    // first join carries the idempotent create for it.
    const createAta = ensureAta(new PublicKey(snapshot.mint), wallet, wallet);
    const transaction = await encodeTransaction([createAta, instruction], wallet);
    return NextResponse.json({ action, circle: circle.toBase58(), transaction });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not build the transaction.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
