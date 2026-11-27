import { PublicKey } from "@solana/web3.js";
import { NextResponse } from "next/server";

import { circleMemberAccounts, ensureAta } from "@/lib/server/accounts";
import { buildInstruction, encodeTransaction } from "@/lib/server/program";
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
  action?: "join" | "contribute";
  circle?: string;
  wallet?: string;
};

export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Expected a JSON body." }, { status: 400 });
  }

  const { action } = body;
  if (action !== "join" && action !== "contribute") {
    return NextResponse.json({ error: 'action must be "join" or "contribute".' }, { status: 400 });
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
