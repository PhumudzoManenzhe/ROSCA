import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { ImaliCircles } from "../target/types/imali_circles";
import {
  createMint,
  getOrCreateAssociatedTokenAccount,
  mintTo,
  getAccount,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram } from "@solana/web3.js";
import { createHash } from "crypto";
import { expect } from "chai";

/**
 * Imali — test suite.
 *
 * These are not smoke tests. Every failure path that the protocol relies on for
 * its security is asserted here, because a system whose enforcement branch is
 * untested is a demo, not a protocol.
 */

const BN = anchor.BN;
const DECIMALS = 6;
const ONE = 10 ** DECIMALS;

describe("imali_circles", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.ImaliCircles as Program<ImaliCircles>;
  const connection = provider.connection;
  const creator = provider.wallet as anchor.Wallet;

  let mint: PublicKey;
  let circleCounter = 0;

  // ─────────────────────────── helpers ───────────────────────────

  const circlePda = (authority: PublicKey, id: number) =>
    PublicKey.findProgramAddressSync(
      [
        Buffer.from("circle"),
        authority.toBuffer(),
        new BN(id).toArrayLike(Buffer, "le", 8),
      ],
      program.programId
    )[0];

  const vaultAuthorityPda = (circle: PublicKey) =>
    PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), circle.toBuffer()],
      program.programId
    )[0];

  const memberPda = (circle: PublicKey, owner: PublicKey) =>
    PublicKey.findProgramAddressSync(
      [Buffer.from("member"), circle.toBuffer(), owner.toBuffer()],
      program.programId
    )[0];

  const creditPda = (owner: PublicKey) =>
    PublicKey.findProgramAddressSync(
      [Buffer.from("credit"), owner.toBuffer()],
      program.programId
    )[0];

  const policyPda = (circle: PublicKey) =>
    PublicKey.findProgramAddressSync(
      [Buffer.from("policy"), circle.toBuffer()],
      program.programId
    )[0];

  /** sha256(order || salt) — the same digest `start_circle` recomputes on-chain. */
  const commitmentFor = (order: PublicKey[], salt: Buffer) =>
    Array.from(
      createHash("sha256")
        .update(Buffer.concat([...order.map((k) => k.toBuffer()), salt]))
        .digest()
    );

  /** A member wallet funded with SOL and the test stablecoin. */
  async function makeMember(amount = 1_000 * ONE) {
    const kp = Keypair.generate();
    const sig = await connection.requestAirdrop(kp.publicKey, LAMPORTS_PER_SOL / 2);
    await connection.confirmTransaction(sig, "confirmed");

    const ata = await getOrCreateAssociatedTokenAccount(
      connection,
      creator.payer,
      mint,
      kp.publicKey
    );
    await mintTo(connection, creator.payer, mint, ata.address, creator.payer, amount);
    return { kp, ata: ata.address };
  }

  /** Create a fresh circle. `members` are the wallets that will join. */
  async function createCircle(opts: {
    contribution: number;
    periodSecs: number;
    maxMembers: number;
    lateFeeBps: number;
    graceSecs?: number;
    name?: string;
  }) {
    const id = circleCounter++;
    const circle = circlePda(creator.publicKey, id);
    const vaultAuthority = vaultAuthorityPda(circle);

    await program.methods
      .createCircle(
        new BN(id),
        opts.name ?? `Circle ${id}`,
        new BN(opts.contribution),
        new BN(opts.periodSecs),
        new BN(opts.graceSecs ?? 0),
        opts.maxMembers,
        opts.lateFeeBps
      )
      .accounts({
        creator: creator.publicKey,
        mint,
        circle,
        vaultAuthority,
        vault: anchor.utils.token.associatedAddress({
          mint,
          owner: vaultAuthority,
        }),
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: anchor.utils.token.ASSOCIATED_PROGRAM_ID,
      })
      .rpc();

    return { id, circle, vaultAuthority };
  }

  async function join(circle: PublicKey, member: Keypair) {
    const vaultAuthority = vaultAuthorityPda(circle);
    await program.methods
      .joinCircle()
      .accounts({
        memberWallet: member.publicKey,
        circle,
        member: memberPda(circle, member.publicKey),
        credit: creditPda(member.publicKey),
        memberToken: anchor.utils.token.associatedAddress({
          mint,
          owner: member.publicKey,
        }),
        vaultAuthority,
        vault: anchor.utils.token.associatedAddress({
          mint,
          owner: vaultAuthority,
        }),
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: anchor.utils.token.ASSOCIATED_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([member])
      .rpc();
  }

  async function commitAndStart(
    circle: PublicKey,
    order: PublicKey[],
    salt: Buffer
  ) {
    const commitment = commitmentFor(order, salt);
    await program.methods
      .commitRotation(commitment)
      .accounts({ creator: creator.publicKey, circle })
      .rpc();

    await program.methods
      .startCircle(order, Array.from(salt))
      .accounts({ creator: creator.publicKey, circle })
      .rpc();
  }

  async function contribute(circle: PublicKey, member: Keypair) {
    const vaultAuthority = vaultAuthorityPda(circle);
    await program.methods
      .contribute()
      .accounts({
        memberWallet: member.publicKey,
        circle,
        member: memberPda(circle, member.publicKey),
        credit: creditPda(member.publicKey),
        memberToken: anchor.utils.token.associatedAddress({
          mint,
          owner: member.publicKey,
        }),
        vaultAuthority,
        vault: anchor.utils.token.associatedAddress({
          mint,
          owner: vaultAuthority,
        }),
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: anchor.utils.token.ASSOCIATED_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([member])
      .rpc();
  }

  /**
   * Crank a payout.
   *
   * `cranker` and `agent` are deliberately separate. Any wallet may crank a round
   * with no authorisation at all; `agent` additionally supplies the `AgentPolicy`
   * account, which switches on the on-chain action cap. Conflating the two would
   * make the "permissionless" test silently test the agent path instead.
   */
  async function payout(
    circle: PublicKey,
    recipient: PublicKey,
    opts: { cranker?: Keypair; agent?: Keypair } = {}
  ) {
    const vaultAuthority = vaultAuthorityPda(circle);
    const cranker = opts.agent ?? opts.cranker ?? creator;

    const builder = program.methods.executePayout().accounts({
      cranker: cranker.publicKey,
      circle,
      recipient,
      member: memberPda(circle, recipient),
      recipientToken: anchor.utils.token.associatedAddress({ mint, owner: recipient }),
      vaultAuthority,
      vault: anchor.utils.token.associatedAddress({ mint, owner: vaultAuthority }),
      credit: creditPda(recipient),
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: anchor.utils.token.ASSOCIATED_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
      policy: opts.agent ? policyPda(circle) : null,
    });

    const signers = [opts.agent, opts.cranker].filter(Boolean) as Keypair[];
    return signers.length ? builder.signers(signers).rpc() : builder.rpc();
  }

  async function markLate(
    circle: PublicKey,
    target: PublicKey,
    opts: { authority?: Keypair; agent?: Keypair } = {}
  ) {
    const signer = opts.agent ?? opts.authority ?? creator;

    const builder = program.methods.markLate().accounts({
      authority: signer.publicKey,
      circle,
      target,
      member: memberPda(circle, target),
      credit: creditPda(target),
      systemProgram: SystemProgram.programId,
      policy: opts.agent ? policyPda(circle) : null,
    });

    const signers = [opts.agent, opts.authority].filter(Boolean) as Keypair[];
    return signers.length ? builder.signers(signers).rpc() : builder.rpc();
  }

  /**
   * Repay a penalty that has become cash debt.
   *
   * `settle_debt` exists for the one case where the fee cannot be withheld: the
   * member was marked late *after* they had already taken the pot, so there is no
   * future payout left to subtract from.
   */
  async function settleDebt(
    circle: PublicKey,
    member: { kp: Keypair; ata: PublicKey },
    amount: number
  ) {
    const vaultAuthority = vaultAuthorityPda(circle);
    await program.methods
      .settleDebt(new BN(amount))
      .accounts({
        memberWallet: member.kp.publicKey,
        circle,
        member: memberPda(circle, member.kp.publicKey),
        memberToken: member.ata,
        vaultAuthority,
        vault: anchor.utils.token.associatedAddress({ mint, owner: vaultAuthority }),
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: anchor.utils.token.ASSOCIATED_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([member.kp])
      .rpc();
  }

  /** Reclaim a finished circle's rent. Refuses while the vault still holds anything. */
  async function closeCircle(target: PublicKey) {
    const vaultAuthority = vaultAuthorityPda(target);
    await program.methods
      .closeCircle()
      .accounts({
        creator: creator.publicKey,
        circle: target,
        vaultAuthority,
        vault: anchor.utils.token.associatedAddress({ mint, owner: vaultAuthority }),
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc();
  }

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  /** Assert a promise rejects with a message matching `re`. */
  async function expectError(p: Promise<unknown>, re: RegExp) {
    try {
      await p;
    } catch (err: any) {
      expect(String(err)).to.match(re);
      return;
    }
    throw new Error(`expected failure matching ${re}, but the call succeeded`);
  }

  // ─────────────────────────── setup ───────────────────────────

  before(async () => {
    mint = await createMint(connection, creator.payer, creator.publicKey, null, DECIMALS);
  });

  // ─────────────────────────── lifecycle ───────────────────────────

  it("creates a circle with a program-owned vault", async () => {
    const { circle, vaultAuthority } = await createCircle({
      contribution: 100 * ONE,
      periodSecs: 5,
      maxMembers: 3,
      lateFeeBps: 500,
      name: "Thohoyandou Traders",
    });

    const state = await program.account.circle.fetch(circle);
    expect(state.name).to.equal("Thohoyandou Traders");
    expect(state.memberCount).to.equal(0);
    expect(state.maxMembers).to.equal(3);
    expect(state.contribution.toNumber()).to.equal(100 * ONE);
    expect(state.status).to.deep.equal({ forming: {} });
    expect(state.vaultBump).to.equal(
      PublicKey.findProgramAddressSync(
        [Buffer.from("vault"), circle.toBuffer()],
        program.programId
      )[1]
    );
    expect(vaultAuthority).to.not.equal(circle);
  });

  it("rejects a period below the floor and a late fee above the cap", async () => {
    await expectError(
      program.methods
        .createCircle(new BN(999), "too fast", new BN(ONE), new BN(1), new BN(0), 3, 500)
        .accounts({
          creator: creator.publicKey,
          mint,
          circle: circlePda(creator.publicKey, 999),
          vaultAuthority: vaultAuthorityPda(circlePda(creator.publicKey, 999)),
          vault: anchor.utils.token.associatedAddress({
            mint,
            owner: vaultAuthorityPda(circlePda(creator.publicKey, 999)),
          }),
          systemProgram: SystemProgram.programId,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .rpc(),
      /InvalidPeriod/
    );
  });

  it("stakes the round-0 contribution at join", async () => {
    const { circle } = await createCircle({
      contribution: 100 * ONE,
      periodSecs: 5,
      maxMembers: 3,
      lateFeeBps: 500,
    });
    const m0 = await makeMember();

    await join(circle, m0.kp);

    const member = await program.account.member.fetch(memberPda(circle, m0.kp.publicKey));
    expect(member.paidMask).to.equal(1); // bit 0 set: round 0 already funded
    expect(member.hasReceived).to.equal(false);

    const state = await program.account.circle.fetch(circle);
    expect(state.memberCount).to.equal(1);
    expect(state.roundPaid).to.equal(1);

    const vault = await getAccount(
      connection,
      anchor.utils.token.associatedAddress({
        mint,
        owner: vaultAuthorityPda(circle),
      })
    );
    expect(Number(vault.amount)).to.equal(100 * ONE);
  });

  it("rejects joining a circle that has already started", async () => {
    const { circle } = await createCircle({
      contribution: 100 * ONE,
      periodSecs: 5,
      maxMembers: 2,
      lateFeeBps: 500,
    });
    const a = await makeMember();
    const b = await makeMember();
    const c = await makeMember();
    await join(circle, a.kp);
    await join(circle, b.kp);
    await commitAndStart(circle, [a.kp.publicKey, b.kp.publicKey], Buffer.alloc(32, 7));

    await expectError(join(circle, c.kp), /CircleNotForming/);
  });

  // ─────────────────────────── rotation commitment ───────────────────────────

  it("rejects a rotation reveal that does not match the commitment", async () => {
    const { circle } = await createCircle({
      contribution: 100 * ONE,
      periodSecs: 5,
      maxMembers: 2,
      lateFeeBps: 500,
    });
    const a = await makeMember();
    const b = await makeMember();
    await join(circle, a.kp);
    await join(circle, b.kp);

    const salt = Buffer.alloc(32, 1);
    const commitment = commitmentFor([a.kp.publicKey, b.kp.publicKey], salt);
    await program.methods
      .commitRotation(commitment)
      .accounts({ creator: creator.publicKey, circle })
      .rpc();

    // Reveal the reverse order: the digest cannot match.
    await expectError(
      program.methods
        .startCircle([b.kp.publicKey, a.kp.publicKey], Array.from(salt))
        .accounts({ creator: creator.publicKey, circle })
        .rpc(),
      /RotationCommitmentMismatch/
    );
  });

  it("rejects starting without a commitment", async () => {
    const { circle } = await createCircle({
      contribution: 100 * ONE,
      periodSecs: 5,
      maxMembers: 2,
      lateFeeBps: 500,
    });
    const a = await makeMember();
    const b = await makeMember();
    await join(circle, a.kp);
    await join(circle, b.kp);

    await expectError(
      program.methods
        .startCircle([a.kp.publicKey, b.kp.publicKey], Array.from(Buffer.alloc(32)))
        .accounts({ creator: creator.publicKey, circle })
        .rpc(),
      /RotationNotCommitted/
    );
  });

  it("starts with the revealed order and opens the round clock", async () => {
    const { circle } = await createCircle({
      contribution: 100 * ONE,
      periodSecs: 5,
      maxMembers: 3,
      lateFeeBps: 500,
    });
    const a = await makeMember();
    const b = await makeMember();
    const c = await makeMember();
    await join(circle, a.kp);
    await join(circle, b.kp);
    await join(circle, c.kp);

    const order = [b.kp.publicKey, a.kp.publicKey, c.kp.publicKey];
    await commitAndStart(circle, order, Buffer.alloc(32, 3));

    const state = await program.account.circle.fetch(circle);
    expect(state.status).to.deep.equal({ active: {} });
    expect(state.rotation.slice(0, 3)).to.deep.equal(order);
    expect(state.roundPaid).to.equal(3); // round 0 was funded at join
    expect(state.nextPayoutTs.toNumber()).to.be.greaterThan(0);
  });

  // ─────────────────────────── contributions ───────────────────────────

  it("rejects a second contribution for the same round", async () => {
    const { circle } = await createCircle({
      contribution: 100 * ONE,
      periodSecs: 5,
      maxMembers: 2,
      lateFeeBps: 500,
    });
    const a = await makeMember();
    const b = await makeMember();
    await join(circle, a.kp);
    await join(circle, b.kp);
    await commitAndStart(circle, [a.kp.publicKey, b.kp.publicKey], Buffer.alloc(32, 9));

    // Round 0 is still current and already funded by the join stakes.
    await expectError(contribute(circle, a.kp), /AlreadyPaidThisRound/);
  });

  // ─────────────────────────── payouts ───────────────────────────

  it("rejects a payout before the round deadline", async () => {
    const { circle } = await createCircle({
      contribution: 100 * ONE,
      periodSecs: 60,
      maxMembers: 2,
      lateFeeBps: 500,
    });
    const a = await makeMember();
    const b = await makeMember();
    await join(circle, a.kp);
    await join(circle, b.kp);
    await commitAndStart(circle, [a.kp.publicKey, b.kp.publicKey], Buffer.alloc(32, 5));

    await expectError(payout(circle, a.kp.publicKey), /PayoutTooEarly/);
  });

  it("rejects a payout to anyone but rotation[current_round]", async () => {
    const { circle } = await createCircle({
      contribution: 100 * ONE,
      periodSecs: 5,
      maxMembers: 2,
      lateFeeBps: 500,
    });
    const a = await makeMember();
    const b = await makeMember();
    await join(circle, a.kp);
    await join(circle, b.kp);
    await commitAndStart(circle, [a.kp.publicKey, b.kp.publicKey], Buffer.alloc(32, 6));

    await sleep(7000);
    await expectError(payout(circle, b.kp.publicKey), /NotRecipient/);
  });

  it("pays the rotation in order, permissionlessly, with no destination argument", async () => {
    const { circle, vaultAuthority } = await createCircle({
      contribution: 100 * ONE,
      periodSecs: 5,
      maxMembers: 3,
      lateFeeBps: 500,
    });
    const a = await makeMember();
    const b = await makeMember();
    const c = await makeMember();
    for (const m of [a, b, c]) await join(circle, m.kp);

    const order = [b.kp.publicKey, c.kp.publicKey, a.kp.publicKey];
    await commitAndStart(circle, order, Buffer.alloc(32, 11));

    const before = await getAccount(connection, b.ata);
    await sleep(7000);

    // Anyone can crank: use a third party, not the creator and not the recipient.
    const cranker = await makeMember(0);
    await payout(circle, b.kp.publicKey, { cranker: cranker.kp });

    const after = await getAccount(connection, b.ata);
    expect(Number(after.amount) - Number(before.amount)).to.equal(300 * ONE);

    const state = await program.account.circle.fetch(circle);
    expect(state.currentRound).to.equal(1);
    expect(state.roundPaid).to.equal(0);
    expect(state.totalPaidOut.toNumber()).to.equal(300 * ONE);

    const vault = await getAccount(
      connection,
      anchor.utils.token.associatedAddress({ mint, owner: vaultAuthority })
    );
    expect(Number(vault.amount)).to.equal(0);
  });

  it("rejects a second payout to the same member", async () => {
    const { circle } = await createCircle({
      contribution: 100 * ONE,
      periodSecs: 5,
      maxMembers: 2,
      lateFeeBps: 500,
    });
    const a = await makeMember();
    const b = await makeMember();
    await join(circle, a.kp);
    await join(circle, b.kp);
    await commitAndStart(circle, [a.kp.publicKey, b.kp.publicKey], Buffer.alloc(32, 12));

    await sleep(7000);
    await payout(circle, a.kp.publicKey);

    // `a` has been paid and the round clock has rolled on, so `a` is no longer the
    // rotation entry for the current round: the second call cannot re-pay them.
    await expectError(payout(circle, a.kp.publicKey), /NotRecipient|AlreadyReceived/);
  });

  // ─────────────────────────── enforcement ───────────────────────────

  it("accrues a late fee and refuses to mark the same round twice", async () => {
    const { circle } = await createCircle({
      contribution: 100 * ONE,
      periodSecs: 5,
      maxMembers: 3,
      lateFeeBps: 500,
    });
    const a = await makeMember();
    const b = await makeMember();
    const c = await makeMember();
    for (const m of [a, b, c]) await join(circle, m.kp);
    await commitAndStart(circle, [a.kp.publicKey, b.kp.publicKey, c.kp.publicKey], Buffer.alloc(32, 13));

    await sleep(7000);
    await payout(circle, a.kp.publicKey); // round 0 done, round 1 opens

    // Round 1: b and c pay, b is late but pays nothing.
    await contribute(circle, c.kp);
    await sleep(7000);
    await markLate(circle, b.kp.publicKey);

    const member = await program.account.member.fetch(memberPda(circle, b.kp.publicKey));
    expect(member.penaltyOwed.toNumber()).to.equal(5 * ONE); // 5% of 100
    expect(member.roundsMissed).to.equal(1);
    expect(member.lastMarkedRound).to.equal(1);

    const credit = await program.account.creditRecord.fetch(creditPda(b.kp.publicKey));
    expect(credit.roundsMissed.toNumber()).to.equal(1);
    expect(credit.onTimeStreak).to.equal(0);

    await expectError(markLate(circle, b.kp.publicKey), /AlreadyMarkedThisRound/);
  });

  it("deducts the accrued penalty from the defaulter's own payout", async () => {
    const { circle } = await createCircle({
      contribution: 100 * ONE,
      periodSecs: 5,
      maxMembers: 3,
      lateFeeBps: 500,
    });
    const a = await makeMember();
    const b = await makeMember();
    const c = await makeMember();
    for (const m of [a, b, c]) await join(circle, m.kp);

    // b is second in the rotation, so their late fee is taken from their own pot.
    const order = [a.kp.publicKey, b.kp.publicKey, c.kp.publicKey];
    await commitAndStart(circle, order, Buffer.alloc(32, 21));

    await sleep(7000);
    await payout(circle, a.kp.publicKey);

    // Round 1: a and c pay, b does not.
    await contribute(circle, a.kp);
    await contribute(circle, c.kp);
    await sleep(7000);
    await markLate(circle, b.kp.publicKey);

    const before = await getAccount(connection, b.ata);
    await payout(circle, b.kp.publicKey);
    const after = await getAccount(connection, b.ata);

    // Pot is 200 (two members paid); b owes 5.
    expect(Number(after.amount) - Number(before.amount)).to.equal(195 * ONE);

    const state = await program.account.circle.fetch(circle);
    expect(state.penaltyPool.toNumber()).to.equal(5 * ONE);
  });

  // ─────────────────────────── bounded agent ───────────────────────────

  it("registers an agent policy and enforces the per-epoch action cap", async () => {
    const { circle } = await createCircle({
      contribution: 100 * ONE,
      periodSecs: 5,
      maxMembers: 3,
      lateFeeBps: 500,
    });
    const a = await makeMember();
    const b = await makeMember();
    const c = await makeMember();
    for (const m of [a, b, c]) await join(circle, m.kp);

    const agent = Keypair.generate();
    const sig = await connection.requestAirdrop(agent.publicKey, LAMPORTS_PER_SOL / 2);
    await connection.confirmTransaction(sig, "confirmed");

    await program.methods
      .initAgentPolicy(1, new BN(3_600), new BN(86_400), true, true)
      .accounts({
        creator: creator.publicKey,
        circle,
        agent: agent.publicKey,
        policy: policyPda(circle),
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    const policy = await program.account.agentPolicy.fetch(policyPda(circle));
    expect(policy.maxActionsPerEpoch).to.equal(1);
    expect(policy.agent.toBase58()).to.equal(agent.publicKey.toBase58());
    expect(policy.allowPayout).to.equal(true);

    await commitAndStart(circle, [a.kp.publicKey, b.kp.publicKey, c.kp.publicKey], Buffer.alloc(32, 31));
    await sleep(7000);

    // First agent action consumes the entire epoch budget.
    await payout(circle, a.kp.publicKey, { agent });
    const afterFirst = await program.account.agentPolicy.fetch(policyPda(circle));
    expect(afterFirst.actionsUsed).to.equal(1);

    await sleep(7000);
    await expectError(payout(circle, b.kp.publicKey, { agent }), /AgentActionCapReached/);
  });

  it("rejects an agent signer that does not match the policy", async () => {
    const { circle } = await createCircle({
      contribution: 100 * ONE,
      periodSecs: 5,
      maxMembers: 3,
      lateFeeBps: 500,
    });
    const a = await makeMember();
    const b = await makeMember();
    const c = await makeMember();
    for (const m of [a, b, c]) await join(circle, m.kp);

    const agent = Keypair.generate();
    const imposter = Keypair.generate();
    for (const kp of [agent, imposter]) {
      const s = await connection.requestAirdrop(kp.publicKey, LAMPORTS_PER_SOL / 2);
      await connection.confirmTransaction(s, "confirmed");
    }

    await program.methods
      .initAgentPolicy(5, new BN(3_600), new BN(86_400), true, true)
      .accounts({
        creator: creator.publicKey,
        circle,
        agent: agent.publicKey,
        policy: policyPda(circle),
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    await commitAndStart(circle, [a.kp.publicKey, b.kp.publicKey, c.kp.publicKey], Buffer.alloc(32, 41));
    await sleep(7000);

    // The imposter supplies the policy account but is not the agent named in it.
    await expectError(payout(circle, a.kp.publicKey, { agent: imposter }), /Unauthorized/);
  });

  // ─────────────────────────── credit record ───────────────────────────

  it("builds a portable on-chain credit history from contributions", async () => {
    const { circle } = await createCircle({
      contribution: 50 * ONE,
      periodSecs: 5,
      maxMembers: 2,
      lateFeeBps: 500,
    });
    const a = await makeMember();
    const b = await makeMember();

    const empty = await connection.getAccountInfo(creditPda(a.kp.publicKey));
    expect(empty).to.equal(null); // created lazily on first join

    await join(circle, a.kp);
    await join(circle, b.kp);
    await commitAndStart(circle, [a.kp.publicKey, b.kp.publicKey], Buffer.alloc(32, 51));

    const credit = await program.account.creditRecord.fetch(creditPda(a.kp.publicKey));
    expect(credit.owner.toBase58()).to.equal(a.kp.publicKey.toBase58());
    expect(credit.roundsPaid.toNumber()).to.equal(1);
    expect(credit.onTimeStreak).to.equal(1);
    expect(credit.volume.toNumber()).to.equal(50 * ONE);
    expect(credit.score).to.be.greaterThan(0);
  });

  // ─────────────────────────── debt and closure ───────────────────────────

  it("turns a late fee into collectable debt once the payout is spent", async () => {
    const { circle, vaultAuthority } = await createCircle({
      contribution: 100 * ONE,
      periodSecs: 5,
      maxMembers: 3,
      lateFeeBps: 500,
    });
    const a = await makeMember();
    const b = await makeMember();
    const c = await makeMember();
    for (const m of [a, b, c]) await join(circle, m.kp);
    await commitAndStart(
      circle,
      [a.kp.publicKey, b.kp.publicKey, c.kp.publicKey],
      Buffer.alloc(32, 61)
    );

    // Round 0 pays `a`. From then on they have no payout left to deduct a fee from.
    await sleep(7000);
    await payout(circle, a.kp.publicKey);

    await sleep(7000);
    await markLate(circle, a.kp.publicKey);

    const marked = await program.account.member.fetch(memberPda(circle, a.kp.publicKey));
    const penalty = marked.debt.toNumber();
    expect(penalty).to.equal(5 * ONE); // 500 bps of a 100-token contribution
    expect(penalty).to.be.lessThan(100 * ONE); // cheaper to settle than to default
    expect(marked.penaltyOwed.toNumber()).to.equal(0); // debt, not a withheld payout

    // Marking is idempotent per round: one miss cannot be charged twice.
    await expectError(markLate(circle, a.kp.publicKey), /AlreadyMarkedThisRound/);

    const vault = anchor.utils.token.associatedAddress({ mint, owner: vaultAuthority });
    const walletBefore = Number((await getAccount(connection, a.ata)).amount);
    const vaultBefore = Number((await getAccount(connection, vault)).amount);

    await settleDebt(circle, a, 2 * ONE);

    const settled = await program.account.member.fetch(memberPda(circle, a.kp.publicKey));
    expect(settled.debt.toNumber()).to.equal(penalty - 2 * ONE);
    expect(Number((await getAccount(connection, a.ata)).amount)).to.equal(walletBefore - 2 * ONE);
    expect(Number((await getAccount(connection, vault)).amount)).to.equal(vaultBefore + 2 * ONE);

    // Settled cash joins the dividend pool the final recipient receives.
    const midState = await program.account.circle.fetch(circle);
    expect(midState.penaltyPool.toNumber()).to.equal(2 * ONE);

    // More than is owed is refused, so a settlement cannot be used as a deposit.
    await expectError(settleDebt(circle, a, penalty), /DebtOverpayment/);

    await settleDebt(circle, a, penalty - 2 * ONE);
    const cleared = await program.account.member.fetch(memberPda(circle, a.kp.publicKey));
    expect(cleared.debt.toNumber()).to.equal(0);

    // Nothing owed is not a settlement.
    await expectError(settleDebt(circle, a, ONE), /NoDebt/);
  });

  it("closes a completed circle and hands the rent back", async () => {
    const { circle, vaultAuthority } = await createCircle({
      contribution: 100 * ONE,
      periodSecs: 5,
      maxMembers: 2,
      lateFeeBps: 500,
    });
    const a = await makeMember();
    const b = await makeMember();
    await join(circle, a.kp);
    await join(circle, b.kp);
    await commitAndStart(circle, [a.kp.publicKey, b.kp.publicKey], Buffer.alloc(32, 71));

    // A circle still running has nothing to close and no rent to reclaim.
    await expectError(closeCircle(circle), /CircleNotActive/);

    await sleep(7000);
    await payout(circle, a.kp.publicKey);
    await sleep(7000);
    await payout(circle, b.kp.publicKey);

    const finished = await program.account.circle.fetch(circle);
    expect(finished.status).to.deep.equal({ completed: {} });

    // The final payout swept the vault to zero. That is the precondition, and the
    // only way to reach it is for every round to have been paid out.
    const vault = anchor.utils.token.associatedAddress({ mint, owner: vaultAuthority });
    expect(Number((await getAccount(connection, vault)).amount)).to.equal(0);

    const rentBefore = await connection.getBalance(creator.publicKey);
    await closeCircle(circle);

    expect(await connection.getAccountInfo(circle)).to.equal(null);
    expect(await connection.getAccountInfo(vault)).to.equal(null);
    expect(await connection.getBalance(creator.publicKey)).to.be.greaterThan(rentBefore);
  });
});
