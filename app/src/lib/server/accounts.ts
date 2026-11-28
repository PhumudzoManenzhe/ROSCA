import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { PublicKey, type TransactionInstruction } from "@solana/web3.js";

import { creditPda, circlePda, memberPda, policyPda, vaultPda } from "@/lib/pdas";

import { ASSOCIATED_TOKEN_PROGRAM_ID, SYSTEM_PROGRAM, TOKEN_PROGRAM_ID } from "./program";

/**
 * The account bundle shared by every member-signed instruction.
 *
 * `join_circle` and `contribute` take the same ten accounts in the same order, so
 * they share one builder. Keeping that in one place is what stops the two call
 * sites from drifting apart.
 */

/**
 * The vault's owner is the `["vault", circle]` PDA, which is off the ed25519 curve.
 * `getAssociatedTokenAddressSync` rejects an off-curve owner unless told to allow
 * it, so without the flag this throws `TokenOwnerOffCurveError` before any request
 * reaches the cluster.
 */
export const vaultAta = (mint: PublicKey, circle: PublicKey): PublicKey =>
  getAssociatedTokenAddressSync(mint, vaultPda(circle), true);

export const memberAta = (mint: PublicKey, wallet: PublicKey): PublicKey =>
  getAssociatedTokenAddressSync(mint, wallet);

/**
 * The idempotent create for a token account.
 *
 * The program used to `init_if_needed` these, but Anchor only allows that against a
 * mint that is itself an account field, and every mint here comes from
 * `circle.mint`. Dropping the init keeps the instruction's account list unchanged;
 * the caller now supplies the create, in the same transaction. Idempotent means it
 * costs nothing when the account already exists, so callers never have to check.
 */
export const ensureAta = (
  mint: PublicKey,
  owner: PublicKey,
  payer: PublicKey
): TransactionInstruction =>
  createAssociatedTokenAccountIdempotentInstruction(
    payer,
    getAssociatedTokenAddressSync(mint, owner),
    owner,
    mint
  );

/**
 * The account bundle for `create_circle`.
 *
 * The vault is `init` inside the program, so its address is passed but nothing is
 * created here — a second create would fail. `vault_authority` is the `[vault,
 * circle]` PDA, which is what makes the vault unreachable by any key holder.
 */
export function createCircleAccounts(creator: PublicKey, mint: PublicKey, circleId: bigint | number) {
  const circle = circlePda(creator, circleId);
  return {
    creator,
    mint,
    circle,
    vaultAuthority: vaultPda(circle),
    vault: vaultAta(mint, circle),
    systemProgram: SYSTEM_PROGRAM,
    tokenProgram: TOKEN_PROGRAM_ID,
    associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
  };
}

/** The account bundle for `init_agent_policy`, which the circle's creator signs. */
export function initPolicyAccounts(creator: PublicKey, circle: PublicKey, agent: PublicKey) {
  return {
    creator,
    circle,
    agent,
    policy: policyPda(circle),
    systemProgram: SYSTEM_PROGRAM,
  };
}

export type CircleMemberAccounts = {
  memberWallet: PublicKey;
  circle: PublicKey;
  member: PublicKey;
  credit: PublicKey;
  memberToken: PublicKey;
  vaultAuthority: PublicKey;
  vault: PublicKey;
  tokenProgram: PublicKey;
  associatedTokenProgram: PublicKey;
  systemProgram: PublicKey;
};

export function circleMemberAccounts(
  circle: PublicKey,
  wallet: PublicKey,
  mint: PublicKey
): CircleMemberAccounts {
  return {
    memberWallet: wallet,
    circle,
    member: memberPda(circle, wallet),
    credit: creditPda(wallet),
    memberToken: memberAta(mint, wallet),
    vaultAuthority: vaultPda(circle),
    vault: vaultAta(mint, circle),
    tokenProgram: TOKEN_PROGRAM_ID,
    associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
    systemProgram: SYSTEM_PROGRAM,
  };
}

/** `commit_rotation` and `start_circle` take the same two accounts, in this order. */
export function rotationAccounts(creator: PublicKey, circle: PublicKey) {
  return { creator, circle };
}

/** The account bundle for `mark_late`, whose `policy` is present only for an agent. */
export function markLateAccounts(
  circle: PublicKey,
  authority: PublicKey,
  target: PublicKey,
  policy: PublicKey | null
) {
  return {
    authority,
    circle,
    target,
    member: memberPda(circle, target),
    credit: creditPda(target),
    systemProgram: SYSTEM_PROGRAM,
    policy,
  };
}

/** The account bundle for `execute_payout`, whose recipient is derived on chain. */
export function payoutAccounts(
  circle: PublicKey,
  recipient: PublicKey,
  mint: PublicKey,
  policy: PublicKey | null
) {
  return {
    circle,
    recipient,
    member: memberPda(circle, recipient),
    recipientToken: memberAta(mint, recipient),
    vaultAuthority: vaultPda(circle),
    vault: vaultAta(mint, circle),
    credit: creditPda(recipient),
    tokenProgram: TOKEN_PROGRAM_ID,
    associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
    systemProgram: SYSTEM_PROGRAM,
    policy,
  };
}
