import {
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { Keypair, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextResponse } from "next/server";

import { getConnection, loadCircle } from "@/lib/read";
import { keypairFromEnv } from "@/lib/server/program";

/**
 * Devnet play money, so a stranger can actually take a seat.
 *
 * Two things stand between a visitor and the product, and both are the user's to
 * pay for on Solana: rent for the accounts their transaction creates, and the fee
 * for sending it. Joining also transfers the first contribution, which needs the
 * circle's token. Nothing in the app could supply either, so the only people who
 * could use it were the ones who already had both.
 *
 * This route tops a wallet up to a fixed float of SOL and, when it is given a
 * circle, mints four rounds' worth of that circle's token. It is deliberately
 * boring and deliberately limited: devnet only, one grant per kind per wallet per
 * ten minutes, and a repeat call inside that window is refused rather than
 * silently doubled.
 *
 * The authority is never a user's key. It reads `FAUCET_KEYPAIR` (a JSON
 * secret-key array) and falls back to the committed devnet deployer keypair when
 * the process can see the repository. Both are worthless outside devnet, and the
 * second is already public in git — it is the upgrade authority, not a user's
 * money.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WINDOW_MS = 10 * 60_000;

/** Rent for a circle, a vault and a membership is under a hundredth of a SOL. */
const SOL_TARGET = 0.05;
const SOL_MIN_GRANT = 0.01;

/** Best effort only: a serverless instance forgets this between cold starts. */
const lastGrant = new Map<string, number>();

function faucetKeypair(): Keypair | null {
  const fromEnv = keypairFromEnv("FAUCET_KEYPAIR");
  if (fromEnv) return fromEnv;

  const candidates = [
    join(process.cwd(), "..", "keys", "devnet-deployer-keypair.json"),
    join(process.cwd(), "keys", "devnet-deployer-keypair.json"),
  ];

  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(candidate, "utf8"));
      if (Array.isArray(parsed)) return Keypair.fromSecretKey(Uint8Array.from(parsed as number[]));
    } catch {
      // Not on disk at that path; keep looking, then give up to the environment.
    }
  }
  return null;
}

function within(kind: string, wallet: string): number {
  const previous = lastGrant.get(`${kind}:${wallet}`) ?? 0;
  return Date.now() - previous;
}

export async function POST(request: Request) {
  let body: { wallet?: string; circle?: string };
  try {
    body = (await request.json()) as { wallet?: string; circle?: string };
  } catch {
    return NextResponse.json({ error: "Expected a JSON body." }, { status: 400 });
  }

  let wallet: PublicKey;
  try {
    wallet = new PublicKey(body.wallet ?? "");
  } catch {
    return NextResponse.json({ error: "wallet must be a base58 address." }, { status: 400 });
  }

  const faucet = faucetKeypair();
  if (!faucet) {
    return NextResponse.json(
      {
        error: "no_faucet_key",
        message:
          "This deployment has no faucet keypair. Set FAUCET_KEYPAIR to the devnet mint authority's secret-key array.",
      },
      { status: 501 }
    );
  }

  const connection = getConnection();
  const transaction = new Transaction();
  const report: { sol?: string; tokens?: string; already?: boolean; message?: string } = {};

  // ── fee float ───────────────────────────────────────────────────────────────
  const balance = await connection.getBalance(wallet, "confirmed").catch(() => 0);
  const topUp = Math.round((SOL_TARGET - balance / 1_000_000_000) * 1_000_000_000);
  const wantsSol = topUp >= SOL_MIN_GRANT * 1_000_000_000;

  if (wantsSol) {
    if (within("sol", wallet.toBase58()) < WINDOW_MS) {
      const minutes = Math.ceil((WINDOW_MS - within("sol", wallet.toBase58())) / 60_000);
      report.message = `This wallet was given SOL recently. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
    } else {
      transaction.add(
        SystemProgram.transfer({ fromPubkey: faucet.publicKey, toPubkey: wallet, lamports: topUp })
      );
      report.sol = (topUp / 1_000_000_000).toFixed(3);
    }
  }

  // ── the circle's token ──────────────────────────────────────────────────────
  const circle = body.circle ? await loadCircle(body.circle).catch(() => null) : null;
  if (body.circle && !circle) {
    return NextResponse.json({ error: "That circle does not exist on this cluster." }, { status: 404 });
  }

  if (circle) {
    const mint = new PublicKey(circle.mint);
    const amount = BigInt(circle.contribution) * 4n;
    const destination = getAssociatedTokenAddressSync(mint, wallet);

    const existing = await connection
      .getTokenAccountBalance(destination)
      .then((result) => BigInt(result.value.amount))
      .catch(() => 0n);

    if (existing >= amount) {
      report.already = true;
      report.tokens = existing.toString();
    } else if (within("tokens", wallet.toBase58()) < WINDOW_MS) {
      const minutes = Math.ceil((WINDOW_MS - within("tokens", wallet.toBase58())) / 60_000);
      report.message ??= `This wallet was funded recently. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
    } else {
      transaction.add(
        createAssociatedTokenAccountIdempotentInstruction(faucet.publicKey, destination, wallet, mint),
        createMintToInstruction(mint, destination, faucet.publicKey, amount - existing)
      );
      report.tokens = (amount - existing).toString();
    }
  }

  if (!transaction.instructions.length) {
    return NextResponse.json({ ...report, already: report.already ?? true });
  }

  try {
    const { blockhash } = await connection.getLatestBlockhash("confirmed");
    transaction.feePayer = faucet.publicKey;
    transaction.recentBlockhash = blockhash;
    transaction.sign(faucet);

    const signature = await connection.sendRawTransaction(transaction.serialize(), {
      skipPreflight: false,
      maxRetries: 3,
    });
    await connection.confirmTransaction(signature, "confirmed");

    if (report.sol) lastGrant.set(`sol:${wallet.toBase58()}`, Date.now());
    if (report.tokens && !report.already) lastGrant.set(`tokens:${wallet.toBase58()}`, Date.now());

    return NextResponse.json({
      signature,
      mint: circle?.mint ?? null,
      ...report,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The faucet could not send.";
    return NextResponse.json({ error: `The faucet could not send: ${message.split("\n")[0]}` }, { status: 502 });
  }
}
