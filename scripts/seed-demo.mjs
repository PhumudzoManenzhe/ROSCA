#!/usr/bin/env node
//
// Seeds one complete, running circle on a live cluster.
//
// The web app has no database, so "demo data" means real accounts. This script
// creates a mint, three member wallets, a circle, and the three joins that fund
// round 0 — then commit-reveals the rotation and starts the clock. Everything it
// prints is read back off the chain.
//
// Usage:
//   npm run seed                      # devnet, 50-unit contributions, 60s rounds
//   RPC_URL=http://127.0.0.1:8899 npm run seed
//   ANCHOR_WALLET=~/.config/solana/id.json npm run seed
//
// The payer must hold SOL: it pays every rent-exempt deposit and funds the three
// member wallets with a little SOL so they can sign their own joins.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * The program's dependencies live in the repo root package.json, but the app has
 * its own install. Resolve from either so `npm run seed` works without a second
 * `npm install`.
 */
const resolveModule = (() => {
  const roots = [createRequire(join(root, "package.json")), createRequire(join(root, "app", "package.json"))];
  return (name) => {
    for (const from of roots) {
      try {
        return from(name);
      } catch {
        // Try the next root.
      }
    }
    throw new Error(`Cannot resolve "${name}". Run "npm install" in ${root} or ${join(root, "app")}.`);
  };
})();

const anchor = resolveModule("@coral-xyz/anchor");
const spl = resolveModule("@solana/spl-token");
const web3 = resolveModule("@solana/web3.js");

const { BN } = anchor;
const { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } = web3;

// ── configuration ─────────────────────────────────────────────────────────────

const idl = JSON.parse(readFileSync(join(root, "idl", "imali_circles.json"), "utf8"));
const PROGRAM_ID = new PublicKey(idl.address);

const RPC_URL = process.env.RPC_URL ?? process.env.ANCHOR_PROVIDER_URL ?? "https://api.devnet.solana.com";
const CLUSTER_IS_LOCAL = /127\.0\.0\.1|localhost/.test(RPC_URL);

const DECIMALS = 6;
const ONE = 10 ** DECIMALS;

/** 50 units per round: small enough to move on devnet, large enough to read. */
const CONTRIBUTION = 50 * ONE;
/** 60s rounds, so the payout opens within a minute of seeding. */
const PERIOD_SECS = 60;
const MAX_MEMBERS = 3;
/** 5% of a contribution, deducted from the late member's own future payout. */
const LATE_FEE_BPS = 500;
/** Enough for member rent (Member + CreditRecord + ATA) plus a few fees. */
const MEMBER_SOL = 0.02;

/** The agent's leash: a few actions an hour, expiring in a week. */
const AGENT_MAX_ACTIONS = 4;
const AGENT_EPOCH_SECS = 3_600;
const AGENT_TTL_SECS = 7 * 24 * 3_600;
/** The agent pays its own fees when it acts from the web app; 0.05 SOL is weeks of them. */
const AGENT_SOL = 0.05;

const CIRCLE_NAME = process.env.DEMO_NAME?.slice(0, 32) ?? "Imali demo";
const CIRCLE_ID = Number(process.env.DEMO_CIRCLE_ID ?? 0);

// ── keypairs ──────────────────────────────────────────────────────────────────

function walletPath() {
  const candidates = [
    process.env.ANCHOR_WALLET,
    process.env.SOLANA_KEYPAIR,
    join(homedir(), ".config", "solana", "id.json"),
  ].filter(Boolean);
  for (const candidate of candidates) {
    const path = candidate.replace(/^~/, homedir());
    if (existsSync(path)) return path;
  }
  return null;
}

function loadPayer() {
  const path = walletPath();
  if (!path) {
    throw new Error(
      "No payer keypair found. Create one with `solana-keygen new`, or set ANCHOR_WALLET to a keypair file."
    );
  }
  const secret = JSON.parse(readFileSync(path, "utf8"));
  return { payer: Keypair.fromSecretKey(Uint8Array.from(secret)), path };
}

function loadAgent() {
  const raw = process.env.AGENT_KEYPAIR;
  if (!raw) return null;
  try {
    const secret = JSON.parse(raw);
    if (!Array.isArray(secret)) return null;
    return Keypair.fromSecretKey(Uint8Array.from(secret));
  } catch {
    return null;
  }
}

// ── pda helpers (mirroring constants.rs) ──────────────────────────────────────

const pda = (seeds) => PublicKey.findProgramAddressSync(seeds, PROGRAM_ID)[0];

const circlePda = (creator, id) =>
  pda([Buffer.from("circle"), creator.toBuffer(), new BN(id).toArrayLike(Buffer, "le", 8)]);
const vaultAuthorityPda = (circle) => pda([Buffer.from("vault"), circle.toBuffer()]);
const memberPda = (circle, owner) => pda([Buffer.from("member"), circle.toBuffer(), owner.toBuffer()]);
const creditPda = (owner) => pda([Buffer.from("credit"), owner.toBuffer()]);
const policyPda = (circle) => pda([Buffer.from("policy"), circle.toBuffer()]);

const ata = (mint, owner) =>
  spl.getAssociatedTokenAddressSync(mint, owner, false, spl.TOKEN_PROGRAM_ID);

/** sha256(order || salt) — the digest `start_circle` recomputes on chain. */
const commitmentFor = (order, salt) =>
  Array.from(
    createHash("sha256")
      .update(Buffer.concat([...order.map((key) => key.toBuffer()), salt]))
      .digest()
  );

// ── chain helpers ─────────────────────────────────────────────────────────────

async function transferSol(connection, from, to, lamports) {
  const instruction = SystemProgram.transfer({
    fromPubkey: from.publicKey,
    toPubkey: to,
    lamports,
  });
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  const transaction = new Transaction({ feePayer: from.publicKey, recentBlockhash: blockhash }).add(instruction);
  transaction.sign(from);
  const signature = await connection.sendRawTransaction(transaction.serialize(), { skipPreflight: false });
  await connection.confirmTransaction(signature, "confirmed");
}

async function ensureFunded(connection, payer) {
  const balance = await connection.getBalance(payer.publicKey);
  const minimum = 0.15 * LAMPORTS_PER_SOL;

  if (balance >= minimum) {
    return balance / LAMPORTS_PER_SOL;
  }

  console.log(`Payer holds ${(balance / LAMPORTS_PER_SOL).toFixed(4)} SOL; requesting an airdrop…`);

  try {
    const signature = await connection.requestAirdrop(payer.publicKey, LAMPORTS_PER_SOL);
    await connection.confirmTransaction(signature, "confirmed");
    return (await connection.getBalance(payer.publicKey)) / LAMPORTS_PER_SOL;
  } catch {
    throw new Error(
      [
        `The payer (${payer.publicKey.toBase58()}) holds ${(balance / LAMPORTS_PER_SOL).toFixed(4)} SOL, which is`,
        "not enough to create the mint, the circle and three member accounts, and the faucet refused.",
        "Fund it first:",
        "",
        `  curl -X POST https://api.devnet.solana.com -H "Content-Type: application/json" \\`,
        `    -d '{"jsonrpc":"2.0","id":1,"method":"requestAirdrop","params":["${payer.publicKey.toBase58()}", 1000000000]}'`,
        "",
        CLUSTER_IS_LOCAL ? "  (or run solana airdrop 5 against the local validator)" : "",
      ]
        .filter(Boolean)
        .join("\n")
    );
  }
}

// ── main ──────────────────────────────────────────────────────────────────────

async function main() {
  const connection = new Connection(RPC_URL, { commitment: "confirmed" });
  const { payer, path } = loadPayer();
  const agent = loadAgent();

  console.log(`Cluster   ${RPC_URL}`);
  console.log(`Payer     ${payer.publicKey.toBase58()}  (${path})`);

  const sol = await ensureFunded(connection, payer);
  console.log(`Balance   ${sol.toFixed(4)} SOL`);

  const wallet = {
    publicKey: payer.publicKey,
    signTransaction: async (transaction) => {
      transaction.sign(payer);
      return transaction;
    },
    signAllTransactions: async (transactions) => {
      for (const transaction of transactions) transaction.sign(payer);
      return transactions;
    },
  };

  const provider = new anchor.AnchorProvider(connection, wallet, { commitment: "confirmed" });
  anchor.setProvider(provider);
  const program = new anchor.Program(idl, provider);

  // The mint every contribution settles in. A fresh devnet mint keeps the demo
  // self-contained; on a real deployment this is USDC.
  const mint = await spl.createMint(connection, payer, payer.publicKey, null, DECIMALS);
  console.log(`Mint      ${mint.toBase58()}`);

  // Member wallets fund themselves and sign their own joins — the script never
  // joins on their behalf.
  const members = [0, 1, 2].map(() => Keypair.generate());

  for (const member of members) {
    await transferSol(connection, payer, member.publicKey, Math.round(MEMBER_SOL * LAMPORTS_PER_SOL));
    const account = await spl.getOrCreateAssociatedTokenAccount(
      connection,
      payer,
      mint,
      member.publicKey,
      false,
      "confirmed"
    );
    // Two rounds' worth, so the member can also pay a marked-late round.
    await spl.mintTo(connection, payer, mint, account.address, payer, 4 * CONTRIBUTION);
  }
  console.log(`Members   ${members.length} funded with ${MEMBER_SOL} SOL and ${(4 * CONTRIBUTION) / ONE} units each`);

  const circle = circlePda(payer.publicKey, CIRCLE_ID);
  const vaultAuthority = vaultAuthorityPda(circle);
  const vault = ata(mint, vaultAuthority);

  await program.methods
    .createCircle(
      new BN(CIRCLE_ID),
      CIRCLE_NAME,
      new BN(CONTRIBUTION),
      new BN(PERIOD_SECS),
      new BN(0),
      MAX_MEMBERS,
      LATE_FEE_BPS
    )
    .accounts({
      creator: payer.publicKey,
      mint,
      circle,
      vaultAuthority,
      vault,
      systemProgram: SystemProgram.programId,
      tokenProgram: spl.TOKEN_PROGRAM_ID,
      associatedTokenProgram: spl.ASSOCIATED_TOKEN_PROGRAM_ID,
    })
    .rpc();

  console.log(`Circle    ${circle.toBase58()}`);

  if (agent) {
    // The agent sends its own transactions from the app, so it has to hold SOL. Top
    // up only the shortfall: a second run against an already-funded agent is a no-op.
    const agentTarget = Math.round(AGENT_SOL * LAMPORTS_PER_SOL);
    const agentLamports = await connection.getBalance(agent.publicKey);
    if (agentLamports < agentTarget) {
      await transferSol(connection, payer, agent.publicKey, agentTarget - agentLamports);
    }

    // `i64` arguments go through borsh's BNLayout, which calls `.toTwos()` on the
    // value — a plain number throws `src.toTwos is not a function` before the
    // transaction is even built. Every i64 here has to be a BN.
    await program.methods
      .initAgentPolicy(
        AGENT_MAX_ACTIONS,
        new BN(AGENT_EPOCH_SECS),
        new BN(AGENT_TTL_SECS),
        true,
        true
      )
      .accounts({
        creator: payer.publicKey,
        circle,
        agent: agent.publicKey,
        policy: policyPda(circle),
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    console.log(
      `Agent     ${agent.publicKey.toBase58()} (${AGENT_MAX_ACTIONS} actions/hour, 7-day expiry, ${AGENT_SOL} SOL)`
    );
  } else {
    console.log("Agent     none — set AGENT_KEYPAIR to register an on-chain policy");
  }

  // Joining transfers the round-0 contribution as stake, so three joins fund
  // round 0 completely. Nothing else is needed to make the round payable.
  for (const member of members) {
    await program.methods
      .joinCircle()
      .accounts({
        memberWallet: member.publicKey,
        circle,
        member: memberPda(circle, member.publicKey),
        credit: creditPda(member.publicKey),
        memberToken: ata(mint, member.publicKey),
        vaultAuthority,
        vault,
        tokenProgram: spl.TOKEN_PROGRAM_ID,
        associatedTokenProgram: spl.ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([member])
      .rpc();
  }
  console.log(`Staked    round 0 funded by all ${members.length} members`);

  // Publish the commitment, then reveal it. The order is a permutation of the
  // members; the salt is what stops the creator from picking an order after the
  // fact that hashes to a commitment published earlier.
  const order = members.map((member) => member.publicKey);
  const salt = createHash("sha256").update(`${circle.toBase58()}:${Date.now()}`).digest();

  await program.methods
    .commitRotation(commitmentFor(order, salt))
    .accounts({ creator: payer.publicKey, circle })
    .rpc();

  await program.methods
    .startCircle(order, Array.from(salt))
    .accounts({ creator: payer.publicKey, circle })
    .rpc();

  const account = await program.account.circle.fetch(circle);
  const opensAt = new Date(Number(account.nextPayoutTs.toString()) * 1_000);

  // The member keypairs are the only thing here that must not be published: they
  // can sign joins and contributions. Written to an ignored directory.
  const secretsPath = join(root, ".demo", `circle-${CIRCLE_ID}.json`);
  mkdirSync(dirname(secretsPath), { recursive: true });
  writeFileSync(
    secretsPath,
    `${JSON.stringify(
      {
        cluster: RPC_URL,
        program: PROGRAM_ID.toBase58(),
        circle: circle.toBase58(),
        mint: mint.toBase58(),
        vault: vault.toBase58(),
        agent: agent?.publicKey.toBase58() ?? null,
        members: members.map((member, index) => ({
          index,
          publicKey: member.publicKey.toBase58(),
          secretKey: Array.from(member.secretKey),
        })),
      },
      null,
      2
    )}\n`
  );

  console.log(
    [
      "",
      "The circle is Active. Round 0 is fully funded, so the first payout opens at",
      `  ${opensAt.toISOString()}`,
      "",
      "Point the app at it:",
      "",
      `  echo NEXT_PUBLIC_DEMO_CIRCLE=${circle.toBase58()} >> app/.env.local`,
      "  npm --prefix app run dev",
      "",
      "For the deployed app, AGENT_KEYPAIR is the 64-byte array in the artifact's",
      ".demo/agent.json. It is the key this policy names, so it is the only one that",
      "can act on this circle.",
      "",
      `Member keypairs: ${secretsPath}`,
      "That file is git-ignored. Import one into Phantom to sign as a member; it is all",
      "that stands between a viewer and the joiner's seat.",
      "",
    ].join("\n")
  );
}

main().catch((error) => {
  console.error(`\n${error instanceof Error ? error.message : error}\n`);
  process.exit(1);
});
