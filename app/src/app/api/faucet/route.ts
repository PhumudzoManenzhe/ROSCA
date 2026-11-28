import {
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextResponse } from "next/server";

import { getConnection, loadCircle } from "@/lib/read";
import { keypairFromEnv } from "@/lib/server/program";

/**
 * Devnet play money, so a stranger can actually take a seat.
 *
 * Joining a circle transfers the first contribution in the same transaction, which is
 * the mechanism — but it also means a fresh wallet, holding none of the circle's
 * token, can never join. This route mints a fixed float to a caller's token account
 * from the mint authority. It is deliberately boring and deliberately limited:
 * devnet only, one grant per wallet per ten minutes, and only enough for a few rounds.
 *
 * The authority is never a user's key. It reads `FAUCET_KEYPAIR` (a JSON secret-key
 * array) and falls back to the committed devnet deployer keypair when the process can
 * see the repository. Both are worthless outside devnet, and the second is already
 * public in git.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WINDOW_MS = 10 * 60_000;
const lastGrant = new Map<string, number>();

function faucetKeypair(): Keypair | null {
  const fromEnv = keypairFromEnv("FAUCET_KEYPAIR");
  if (fromEnv) return fromEnv;

  try {
    const raw = readFileSync(join(process.cwd(), "..", "keys", "devnet-deployer-keypair.json"), "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) return Keypair.fromSecretKey(Uint8Array.from(parsed as number[]));
  } catch {
    // Not on disk — the environment is the only path on a serverless deployment.
  }
  return null;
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

  const circle = body.circle ? await loadCircle(body.circle).catch(() => null) : null;
  if (!circle) {
    return NextResponse.json({ error: "That circle does not exist on this cluster." }, { status: 404 });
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

  const now = Date.now();
  const last = lastGrant.get(wallet.toBase58()) ?? 0;
  if (now - last < WINDOW_MS) {
    const minutes = Math.ceil((WINDOW_MS - (now - last)) / 60_000);
    return NextResponse.json(
      { error: `This wallet was funded recently. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.` },
      { status: 429 }
    );
  }

  const mint = new PublicKey(circle.mint);
  const amount = BigInt(circle.contribution) * 4n;
  const connection = getConnection();
  const destination = getAssociatedTokenAddressSync(mint, wallet);

  const existing = await connection
    .getTokenAccountBalance(destination)
    .then((result) => BigInt(result.value.amount))
    .catch(() => 0n);

  if (existing >= amount) {
    return NextResponse.json({ already: true, amount: existing.toString(), message: "This wallet already holds enough for four rounds." });
  }

  try {
    const { blockhash } = await connection.getLatestBlockhash("confirmed");
    const transaction = new Transaction();
    transaction.add(
      createAssociatedTokenAccountIdempotentInstruction(faucet.publicKey, destination, wallet, mint),
      createMintToInstruction(mint, destination, faucet.publicKey, amount - existing)
    );
    transaction.feePayer = faucet.publicKey;
    transaction.recentBlockhash = blockhash;
    transaction.sign(faucet);

    const signature = await connection.sendRawTransaction(transaction.serialize(), {
      skipPreflight: false,
      maxRetries: 3,
    });
    await connection.confirmTransaction(signature, "confirmed");
    lastGrant.set(wallet.toBase58(), now);

    return NextResponse.json({ signature, amount: (amount - existing).toString(), mint: mint.toBase58() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The faucet could not mint.";
    return NextResponse.json({ error: `The faucet could not mint: ${message.split("\n")[0]}` }, { status: 502 });
  }
}
