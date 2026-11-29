import Link from "next/link";

import { Chrome } from "@/components/Chrome";
import {
  DEMO_CIRCLE,
  MINT_DECIMALS,
  MINT_SYMBOL,
  REPO_URL,
  explorerAddress,
  explorerProgram,
} from "@/lib/config";
import { formatToken, shortAddress } from "@/lib/format";
import { loadSnapshot } from "@/lib/read";

export const dynamic = "force-dynamic";

const BLOCK = `${REPO_URL}/blob/main/programs/imali_circles/src`;

const EVIDENCE: { claim: string; where: string; href: string }[] = [
  {
    claim: "Ten instructions, hand-written in Rust. No escrow service, no backend authority.",
    where: "lib.rs",
    href: `${BLOCK}/lib.rs`,
  },
  {
    claim: "The payout destination is derived from state, never passed in.",
    where: "execute_payout.rs",
    href: `${BLOCK}/instructions/execute_payout.rs`,
  },
  {
    claim: "The payout order is commit-revealed before anyone has demonstrated reliability.",
    where: "start_circle.rs",
    href: `${BLOCK}/instructions/start_circle.rs`,
  },
  {
    claim: "The agent is bounded by an on-chain account: action caps, allowed actions, expiry.",
    where: "state.rs",
    href: `${BLOCK}/state.rs`,
  },
  {
    claim: "Nineteen tests, covering the happy path and every failure branch the security depends on.",
    where: "tests/imali_circles.ts",
    href: `${REPO_URL}/blob/main/tests/imali_circles.ts`,
  },
  {
    claim: "Account layouts and the committed IDL are both checked against the Rust source.",
    where: "synth-idl.mjs",
    href: `${REPO_URL}/blob/main/scripts/synth-idl.mjs`,
  },
  {
    claim: "The app's own instruction payloads are checked against that IDL, with no validator and no network.",
    where: "check-app-ix.mjs",
    href: `${REPO_URL}/blob/main/scripts/check-app-ix.mjs`,
  },
];

const TRACKS = [
  ["Best app overall", "A complete product, not a swap screen."],
  ["Best DeFi", "Savings credit, no collateral, no liquidations."],
  ["Best agentic app", "An agent that can act but cannot choose the payee."],
  ["ElevenLabs", "Spoken terms for members who cannot read the ledger."],
  ["Firecrawl", "Local inflation and remittance costs inform the terms."],
];

const amount = (raw: string) => formatToken(raw, MINT_DECIMALS, { maxFrac: 2, minFrac: 2 });

function Figure({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <dt className="eyebrow">{label}</dt>
      <dd className="tnum flex items-baseline gap-1 font-display text-2xl leading-none">
        {value}
        {unit ? <span className="font-mono text-[0.65rem] uppercase tracking-wide text-muted">{unit}</span> : null}
      </dd>
    </div>
  );
}

export default async function Home() {
  const configured = Boolean(DEMO_CIRCLE);
  const snapshot = DEMO_CIRCLE ? await loadSnapshot(DEMO_CIRCLE).catch(() => null) : null;

  return (
    <Chrome>
      {/* ── the pitch ────────────────────────────────────────────────────── */}
      <section className="flex flex-col gap-6">
        <div className="flex items-center gap-2">
          <span className="live-dot h-1.5 w-1.5 rounded-full bg-gold" aria-hidden />
          <span className="eyebrow">dev3pack 2026 · Solana devnet</span>
        </div>

        <h1 className="max-w-2xl font-display text-[2.15rem] leading-[1.06] tracking-tight sm:text-[3.1rem]">
          A stokvel that
          <br />
          cannot be cheated.
        </h1>

        <p className="max-w-2xl text-[1.02rem] leading-relaxed text-muted sm:text-lg">
          Eleven million South Africans put money into a savings circle every month. The collecting works. The
          turn-taking is what breaks: someone collects early and then stops paying, and the group argues about a
          notebook. Imali moves the turn-taking into a Rust program on Solana.
        </p>

        <div className="card max-w-2xl border-gold/25 bg-surface-2/60 p-4">
          <p className="eyebrow mb-2">The whole mechanism, in one sentence</p>
          <p className="text-[0.98rem] leading-relaxed text-sand">
            Your first contribution is your stake, and a late fee is deducted from{" "}
            <span className="text-gold">your own future payout</span> — so defaulting always costs more than paying.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[0.65rem] uppercase tracking-[0.1em]">
          <Link
            href="/create"
            className="rounded-md border border-jade/50 bg-jade/10 px-3 py-2 text-jade transition hover:bg-jade/20"
          >
            start a circle
          </Link>
          <Link
            href="/circles"
            className="rounded-md border border-line-2 bg-surface px-3 py-2 text-sand transition hover:border-sand/40"
          >
            browse circles
          </Link>
          <a href={explorerProgram()} target="_blank" rel="noreferrer" className="px-2 py-2 text-muted hover:text-sand">
            program on solscan ↗
          </a>
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="px-2 py-2 text-muted hover:text-sand">
            source ↗
          </a>
        </div>

        <dl className="grid max-w-2xl grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-5 sm:grid-cols-3">
          {[
            ["11 million", "South Africans in a stokvel"],
            ["1.3 billion", "adults outside formal credit"],
            ["0", "ways to redirect a payout"],
          ].map(([value, label]) => (
            <div key={label}>
              <dt className="tnum font-display text-xl">{value}</dt>
              <dd className="mt-0.5 font-mono text-[0.6rem] leading-relaxed text-muted">{label}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* ── the live circle ──────────────────────────────────────────────── */}
      <section className="mt-14 flex flex-col gap-5">
        <div className="border-t border-line pt-5">
          <span className="eyebrow">The live circle</span>
          <p className="mt-1 font-mono text-[0.62rem] uppercase tracking-[0.12em] text-muted">
            devnet · read from program accounts · no database
          </p>
        </div>

        {snapshot ? (
          <>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-y border-line py-5 sm:grid-cols-4">
              <Figure
                label="This round"
                value={`${snapshot.roundPaid}/${snapshot.memberCount}`}
                unit="funded"
              />
              <Figure label="In the vault" value={amount(snapshot.vaultBalance)} unit={MINT_SYMBOL} />
              <Figure
                label="Round"
                value={`${snapshot.currentRound + 1}/${snapshot.memberCount}`}
                unit={snapshot.status === "active" ? "running" : snapshot.status}
              />
              <Figure
                label="Agent budget"
                value={snapshot.policy ? `${snapshot.policy.actionsUsed}/${snapshot.policy.maxActionsPerEpoch}` : "—"}
                unit={snapshot.policy ? "actions" : "no policy"}
              />
            </dl>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-xl font-mono text-[0.65rem] leading-relaxed text-muted">
                {snapshot.name}, at {shortAddress(snapshot.address, 5)}. Every figure above was decoded from that
                account just now. Open it to read the rotation, the event feed, and to press the agent's buttons
                yourself.
              </p>
              <Link
                href={`/circle/${snapshot.address}`}
                className="rounded-md border border-gold/40 bg-gold/10 px-3 py-2 font-mono text-[0.65rem] uppercase tracking-[0.1em] text-gold transition hover:bg-gold/20"
              >
                open the live circle ↗
              </Link>
            </div>
          </>
        ) : (
          <div className="card flex flex-col gap-2 p-5">
            <p className="text-[0.95rem] leading-relaxed">
              {configured ? "The circle did not answer." : "No demo circle is configured for this deployment."}
            </p>
            <p className="font-mono text-[0.68rem] leading-relaxed text-muted">
              {configured ? (
                <>
                  This build is pointed at <span className="text-sand">{DEMO_CIRCLE}</span>, but the read came back
                  empty. The public devnet RPC throttles account reads, and a throttled read looks like a missing
                  account. Reload, or{" "}
                  <a href={explorerAddress(DEMO_CIRCLE)} target="_blank" rel="noreferrer" className="text-sand underline underline-offset-4">
                    read it on Solscan
                  </a>
                  .
                </>
              ) : (
                <>
                  That only means this build has no default address. Everything still works:{" "}
                  <Link href="/circles" className="text-sand underline underline-offset-4">
                    browse the circles already on devnet
                  </Link>
                  .
                </>
              )}
            </p>
          </div>
        )}
      </section>

      {/* ── mechanism ────────────────────────────────────────────────────── */}
      <section className="mt-16">
        <h2 className="eyebrow">How enforcement works</h2>
        <div className="mt-4 grid gap-5 sm:grid-cols-3">
          {[
            {
              n: "01",
              title: "Stake at join",
              body:
                "Joining transfers the first contribution in the same transaction that creates your membership. Nobody is ever inside a circle with nothing at risk.",
            },
            {
              n: "02",
              title: "The fee follows you",
              body:
                "A miss is recorded against your own payout, not the group's. If you have already been paid, it becomes a debt you settle before the circle can close.",
            },
            {
              n: "03",
              title: "One way out",
              body:
                "The payout instruction has no destination argument, and the vault has no key, no admin and no pause. The recipient is rotation[current_round].",
            },
          ].map((item) => (
            <div key={item.n} className="flex flex-col gap-2 border-t border-line pt-3">
              <span className="font-mono text-[0.6rem] text-gold">{item.n}</span>
              <h3 className="font-display text-lg leading-snug">{item.title}</h3>
              <p className="text-[0.85rem] leading-relaxed text-muted">{item.body}</p>
            </div>
          ))}
        </div>

        <div className="card mt-5 overflow-hidden">
          <div className="border-b border-line px-4 py-2.5 font-mono text-[0.62rem] text-muted">
            programs/imali_circles/src/instructions/execute_payout.rs
          </div>
          <pre className="overflow-x-auto px-4 py-3 font-mono text-[0.68rem] leading-relaxed text-sand/90">
{`// the destination is derived, never supplied
let expected_recipient = circle.rotation[round as usize];
require_keys_eq!(expected_recipient, recipient_key, ImaliError::NotRecipient);

// the late fee comes out of the recipient's own payout
let penalty_due = ctx.accounts.member.penalty_owed.min(distributable);
let payout = distributable.saturating_sub(penalty_due);`}
          </pre>
        </div>
      </section>

      {/* ── evidence ─────────────────────────────────────────────────────── */}
      <section className="mt-16">
        <h2 className="eyebrow">What a reviewer can check</h2>
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {EVIDENCE.map((row) => (
            <li key={row.where}>
              <a
                href={row.href}
                target="_blank"
                rel="noreferrer"
                className="flex flex-col gap-1 py-3 transition hover:bg-surface/60 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6"
              >
                <span className="text-[0.88rem] leading-snug">{row.claim}</span>
                <span className="shrink-0 font-mono text-[0.62rem] text-muted">{row.where}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      {/* ── tracks ───────────────────────────────────────────────────────── */}
      <section className="mt-16">
        <h2 className="eyebrow">Built for more than one track</h2>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {TRACKS.map(([name, note]) => (
            <div key={name} className="flex items-baseline gap-3 border-t border-line pt-2">
              <span className="w-36 shrink-0 font-mono text-[0.62rem] uppercase tracking-[0.08em] text-gold">{name}</span>
              <span className="text-[0.8rem] leading-relaxed text-muted">{note}</span>
            </div>
          ))}
        </div>
        <p className="mt-4 max-w-2xl font-mono text-[0.65rem] leading-relaxed text-muted">
          Pollar and Supabase were considered and dropped rather than faked. Onboarding connects an injected wallet
          directly, so there is no passkey flow to point at, and the console reads accounts straight from the cluster,
          so there is no read model to hand an indexer. Claiming either without the code would be the one thing this
          page argues against.
        </p>
      </section>
    </Chrome>
  );
}
