import { PublicKey } from "@solana/web3.js";
import { NextResponse } from "next/server";

import { payoutAccounts } from "@/lib/server/accounts";
import { buildInstruction, keypairFromEnv, sendWithSigner } from "@/lib/server/program";
import { policyPda } from "@/lib/pdas";
import { coder, getConnection, loadCircle } from "@/lib/read";

/**
 * The treasurer agent, acting on its own authority.
 *
 * This endpoint exists to demonstrate one property: the agent can pay the next
 * member without being able to choose who that is. It builds `execute_payout`,
 * which takes no destination argument, and the recipient is resolved from
 * `circle.rotation[circle.current_round]` inside the program. The `AgentPolicy`
 * account caps how many times per epoch it may do this, and expiry is enforced on
 * chain — so even a compromised agent server cannot drain the vault or pay itself.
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

  let circle: PublicKey;
  try {
    const body = (await request.json()) as { circle?: string };
    circle = new PublicKey(body.circle ?? "");
  } catch {
    return NextResponse.json({ message: "Send { circle: <address> }." }, { status: 400 });
  }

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

  const recipient = snapshot.rotation[snapshot.currentRound];
  if (!recipient) {
    return NextResponse.json({ message: "There is no recipient for this round." }, { status: 409 });
  }

  const policyAddress = snapshot.policy ? policyPda(circle) : null;

  try {
    const accounts = payoutAccounts(circle, new PublicKey(recipient), new PublicKey(snapshot.mint), policyAddress);
    const instruction = await buildInstruction("executePayout", [], {
      cranker: agent.publicKey,
      ...accounts,
    });

    const signature = await sendWithSigner(instruction, agent);

    // Report what the chain actually did, not what we expected it to do.
    let event: Record<string, unknown> | null = null;
    try {
      const connection = getConnection();
      const confirmed = await connection.getTransaction(signature, {
        maxSupportedTransactionVersion: 0,
        commitment: "confirmed",
      });
      for (const line of confirmed?.meta?.logMessages ?? []) {
        if (!line.startsWith("Program data: ")) continue;
        const decoded = coder.events.decode(line) as { name: string; data: Record<string, unknown> } | null;
        if (decoded?.name === "PayoutExecuted") {
          event = { name: decoded.name, ...decoded.data };
          break;
        }
      }
    } catch {
      event = null;
    }

    return NextResponse.json({
      signature,
      round: snapshot.currentRound,
      recipient,
      event,
      message: "The agent paid the next member in the rotation.",
    });
  } catch (error) {
    return NextResponse.json({ message: explain(error) }, { status: 409 });
  }
}
