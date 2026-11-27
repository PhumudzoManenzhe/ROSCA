import { AnchorProvider, Program } from "@coral-xyz/anchor";
import type { Wallet } from "@coral-xyz/anchor";
import { Keypair, PublicKey, SystemProgram, Transaction, type TransactionInstruction } from "@solana/web3.js";

import { getConnection, idl } from "@/lib/read";

/**
 * Instruction construction, server-side only.
 *
 * The browser never builds an instruction and never sees a key that can sign for
 * anyone but itself. The server assembles the exact account list the program
 * expects, hands back an unsigned transaction, and the wallet signs it. For the
 * agent, the signature comes from a keypair that exists only in the server
 * environment.
 */

export const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

/**
 * A wallet that refuses to sign.
 *
 * `AnchorProvider` insists on one, but nothing built here is ever signed by it:
 * transactions leave this module unsigned, or are signed explicitly with a
 * caller-supplied keypair in `sendWithSigner`. Using a stub that throws makes that
 * impossible to forget, and avoids depending on Anchor's `Wallet` class — which is
 * declared in the type definitions but is not a runtime export of the ESM build.
 */
const stagingWallet = {
  publicKey: Keypair.generate().publicKey,
  signTransaction: () => Promise.reject(new Error("the staging wallet cannot sign")),
  signAllTransactions: () => Promise.reject(new Error("the staging wallet cannot sign")),
} as unknown as Wallet;

export function stagingProgram(): Program {
  const provider = new AnchorProvider(getConnection(), stagingWallet, { commitment: "confirmed" });
  return new Program(idl, provider);
}

/** Anchor's generated method types need a concrete IDL type; this is the loose shape we use. */
type MethodBuilder = {
  accounts(accounts: Record<string, unknown>): { instruction(): Promise<TransactionInstruction> };
};
type MethodNamespace = Record<string, (...args: unknown[]) => MethodBuilder>;

export async function buildInstruction(
  method: string,
  args: unknown[],
  accounts: Record<string, unknown>
): Promise<TransactionInstruction> {
  const program = stagingProgram();
  const namespace = program.methods as unknown as MethodNamespace;
  const builder = namespace[method];
  if (!builder) throw new Error(`unknown instruction: ${method}`);
  return builder(...args).accounts(accounts).instruction();
}

/** Serialise an unsigned transaction for a wallet to sign. */
export async function encodeTransaction(
  instructions: TransactionInstruction[],
  feePayer: PublicKey
): Promise<string> {
  const connection = getConnection();
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  const transaction = new Transaction();
  transaction.add(...instructions);
  transaction.feePayer = feePayer;
  transaction.recentBlockhash = blockhash;
  return transaction
    .serialize({ requireAllSignatures: false, verifySignatures: false })
    .toString("base64");
}

export const SYSTEM_PROGRAM = SystemProgram.programId;

/**
 * Sign and send with exactly one keypair.
 *
 * Written out rather than using `program.methods...rpc()` because `rpc()` signs
 * with the provider's wallet — and the provider here is deliberately keyless.
 *
 * Takes an array because some instructions are no longer self-sufficient: the token
 * account they write to has to be created alongside them.
 */
export async function sendWithSigner(
  instructions: TransactionInstruction | TransactionInstruction[],
  signer: Keypair
): Promise<string> {
  const connection = getConnection();
  const { blockhash } = await connection.getLatestBlockhash("confirmed");

  const transaction = new Transaction();
  transaction.add(...(Array.isArray(instructions) ? instructions : [instructions]));
  transaction.feePayer = signer.publicKey;
  transaction.recentBlockhash = blockhash;
  transaction.sign(signer);

  const signature = await connection.sendRawTransaction(transaction.serialize(), {
    skipPreflight: false,
    maxRetries: 3,
  });
  await connection.confirmTransaction(signature, "confirmed");
  return signature;
}

/** Reads a keypair out of an environment variable holding a JSON secret-key array. */
export function keypairFromEnv(name: string): Keypair | null {
  const raw = process.env[name];
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return Keypair.fromSecretKey(Uint8Array.from(parsed as number[]));
  } catch {
    return null;
  }
}
