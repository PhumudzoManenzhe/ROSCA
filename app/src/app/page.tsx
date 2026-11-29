import Link from "next/link";

import { Chrome } from "@/components/Chrome";
import { RotationRing } from "@/components/RotationRing";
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
      <section className="relative flex flex-col gap-6">
        {/* Clipped to the section so the glow can never add a scrollbar. */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
          <div className="hero-glow" />
        </div>
        <div className="relative flex items-center gap-2">
          <span className="live-dot h-1.5 w-1.5 rounded-full bg-gold" aria-hidden />
          <span className="eyebrow">Stokvel · chama · tanda · tontine</span>
        </div>

        <h1 className="max-w-2xl font-display text-[2.15rem] leading-[1.06] tracking-tight sm:text-[3.1rem]">
          A stokvel that
          <br />
          cannot be cheated.
        </h1>

        <p className="max-w-2xl text-[1.02rem] leading-relaxed text-muted sm:text-lg">
          Everyone in a circle pays the same amount each month, and each month one person takes the whole pot. The
          order is settled before the first payment, and the money sits somewhere nobody can reach into — not the
          person collecting this month, not the treasurer, not us. That is the whole idea, and it is the part
          savings circles have never been able to guarantee.
        </p>

        <div className="card max-w-2xl border-gold/25 bg-surface-2/60 p-4">
          <p className="eyebrow mb-2">The rule, in one sentence</p>
          <p className="text-[0.98rem] leading-relaxed text-sand">
            If you miss a month, the penalty comes out of{" "}
            <span className="text-gold">your own payout later</span> — so skipping costs you more than paying,
            and your friends never carry your share.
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
            program on Solscan ↗
          </a>
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="px-2 py-2 text-muted hover:text-sand">
            source ↗
          </a>
        </div>

        <dl className="grid max-w-2xl grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-5 sm:grid-cols-3">
          {[
            ["11 million", "South Africans in a stokvel"],
            ["1.3 billion", "adults outside formal credit"],
            ["0", "ways for anyone to take the pot early"],
          ].map(([value, label]) => (
            <div key={label}>
              <dt className="tnum font-display text-xl">{value}</dt>
              <dd className="mt-0.5 font-mono text-[0.6rem] leading-relaxed text-muted">{label}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* ── the live circle ──────────────────────────────────────────────── */}
      <section className="mt-16 flex flex-col gap-6">
        <div className="border-t border-line pt-5">
          <p className="eyebrow">Live</p>
          <h2 className="mt-1.5 font-display text-2xl leading-tight sm:text-[1.85rem]">
            {snapshot ? "A circle that is running right now" : "The live circle"}
          </h2>
          <p className="mt-2 max-w-xl text-[0.92rem] leading-relaxed text-muted">
            {snapshot
              ? "Not a screenshot and not a fixture. Every seat in the ring and every figure below is read from the circle itself when this page renders."
              : "Everything on this page that shows a circle reads it straight off the chain. This build was not given one to read, which is what the note below says."}
          </p>
        </div>

        {snapshot ? (
          <div className="grid gap-7 sm:grid-cols-[auto_1fr] sm:items-center">
            <RotationRing
              rounds={snapshot.rounds}
              currentRound={snapshot.currentRound}
              status={snapshot.status}
              pot={amount(snapshot.vaultBalance)}
              symbol={MINT_SYMBOL}
              size={218}
            />
            <div className="flex flex-col gap-5">
              <dl className="grid grid-cols-3 gap-x-5 gap-y-5">
                <Figure label="Contribution" value={amount(snapshot.contribution)} unit={MINT_SYMBOL} />
                <Figure label="Paid this round" value={`${snapshot.roundPaid}/${snapshot.memberCount}`} unit="members" />
                <Figure label="Late fee" value={`${snapshot.lateFeeBps / 100}%`} unit="own payout" />
              </dl>
              <p className="max-w-xl text-[0.9rem] leading-relaxed text-muted">
                {snapshot.name}, {snapshot.memberCount} members, one payout per round in an order fixed before
                anyone paid. A treasurer does the paying and the chasing — four times an hour, and it cannot
                choose who gets paid.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href={`/circle/${snapshot.address}`}
                  className="rounded-md border border-gold/40 bg-gold/10 px-3 py-2 font-mono text-[0.65rem] uppercase tracking-[0.1em] text-gold transition hover:bg-gold/20"
                >
                  open this circle ↗
                </Link>
                <span className="font-mono text-[0.62rem] uppercase tracking-[0.1em] text-muted">
                  {shortAddress(snapshot.address, 5)} · turn {snapshot.currentRound + 1} of {snapshot.memberCount}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex max-w-xl flex-col gap-2 rounded-xl border border-dashed border-line-2 p-4">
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
        <p className="eyebrow">The mechanism</p>
        <h2 className="mt-1.5 max-w-xl font-display text-2xl leading-tight sm:text-[1.85rem]">
          Three things make a circle safe
        </h2>
        <div className="mt-6 grid gap-5 sm:grid-cols-3">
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
                "A payout has no address to type in. It can only leave to whoever's turn it is, so the person who collected last month cannot collect twice — and neither can anyone holding the keys.",
            },
          ].map((item) => (
            <div key={item.n} className="flex flex-col gap-2 border-t border-line pt-3">
              {/* A ghost numeral: texture for the eye without another colour. */}
              <span aria-hidden className="font-display text-[2.4rem] leading-none text-line-2">
                {item.n}
              </span>
              <h3 className="font-display text-lg leading-snug">{item.title}</h3>
              <p className="text-[0.85rem] leading-relaxed text-muted">{item.body}</p>
            </div>
          ))}
        </div>

        <div className="mt-10">
          <p className="eyebrow">For readers of code</p>
          <h2 className="mt-1.5 font-display text-2xl leading-tight sm:text-[1.85rem]">The rule is four lines</h2>
        </div>
        <div className="card mt-4 overflow-hidden">
          <a
            href={`${REPO_URL}/blob/main/programs/imali_circles/src/instructions/execute_payout.rs`}
            target="_blank"
            rel="noreferrer"
            className="block border-b border-line px-4 py-2.5 font-mono text-[0.62rem] text-muted hover:text-sand"
          >
            execute_payout.rs ↗
          </a>
          <pre className="overflow-x-auto bg-surface-2 px-4 py-3 font-mono text-[0.68rem] leading-relaxed text-sand/90">
{`// the destination is derived, never supplied
let expected_recipient = circle.rotation[round as usize];
require_keys_eq!(expected_recipient, recipient_key, ImaliError::NotRecipient);

// the late fee comes out of the recipient's own payout
let penalty_due = ctx.accounts.member.penalty_owed.min(distributable);
let payout = distributable.saturating_sub(penalty_due);`}
          </pre>
        </div>
      </section>

      {/* ── closing ──────────────────────────────────────────────────────── */}
      <section className="mt-16 border-t border-line pt-5">
        <p className="max-w-2xl font-display text-xl leading-snug sm:text-2xl">
          No escrow company. No admin key. No pause button.
        </p>
        <p className="mt-3 max-w-2xl text-[0.92rem] leading-relaxed text-muted">
          There is a treasurer, and it is the only thing that ever moves money out. It can release a payout or
          record a missed month, four times an hour, and it cannot choose who gets paid. Nobody else holds a key
          to the pot — not an administrator, not us, not the person who collected last month.
        </p>
      </section>
    </Chrome>
  );
}
