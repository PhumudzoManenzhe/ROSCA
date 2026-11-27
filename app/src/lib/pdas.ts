import { PublicKey } from "@solana/web3.js";

import { PROGRAM_ID as PROGRAM_ID_STRING } from "./config";

/**
 * Program-derived addresses.
 *
 * Every seed namespace here mirrors a constant in
 * `programs/imali_circles/src/constants.rs`. Nothing in the app can invent an
 * account address: if these disagree with the program, the transaction fails on
 * chain rather than doing something unexpected.
 *
 * Deliberately free of `Buffer` so this module is safe in a browser bundle.
 */

export const PROGRAM_ID = new PublicKey(PROGRAM_ID_STRING);

export const SEED = {
  circle: "circle",
  member: "member",
  credit: "credit",
  policy: "policy",
  vault: "vault",
} as const;

const encoder = new TextEncoder();

const seed = (value: string) => encoder.encode(value);

const u64le = (value: bigint | number | string) => {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigUint64(0, BigInt(value), true);
  return bytes;
};

const derive = (parts: Uint8Array[]): PublicKey =>
  PublicKey.findProgramAddressSync(parts, PROGRAM_ID)[0];

export const circlePda = (creator: PublicKey | string, circleId: bigint | number | string) =>
  derive([seed(SEED.circle), new PublicKey(creator).toBytes(), u64le(circleId)]);

export const memberPda = (circle: PublicKey | string, owner: PublicKey | string) =>
  derive([seed(SEED.member), new PublicKey(circle).toBytes(), new PublicKey(owner).toBytes()]);

export const creditPda = (owner: PublicKey | string) =>
  derive([seed(SEED.credit), new PublicKey(owner).toBytes()]);

export const policyPda = (circle: PublicKey | string) =>
  derive([seed(SEED.policy), new PublicKey(circle).toBytes()]);

export const vaultPda = (circle: PublicKey | string) =>
  derive([seed(SEED.vault), new PublicKey(circle).toBytes()]);
