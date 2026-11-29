import type { Metadata } from "next";
import Link from "next/link";

import { Chrome } from "@/components/Chrome";
import { MyCircles } from "@/components/MyCircles";
import { DEMO_CIRCLE, MINT_DECIMALS, MINT_SYMBOL } from "@/lib/config";
import { listCircles, loadCircle, toSummary } from "@/lib/read";

/**
 * The directory.
 *
 * Read with `getProgramAccounts` and a discriminator filter, so it lists what the
 * program actually holds rather than what a database remembers. Public devnet
 * rate-limits that call, hence the wording of the empty state: it cannot distinguish
 * "nothing exists" from "try again", so it does not pretend to.
 */

export const metadata: Metadata = { title: "Circles · Imali" };
export const dynamic = "force-dynamic";

const money = (base: string) =>
  (Number(base) / 10 ** MINT_DECIMALS).toLocaleString("en-ZA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const STATUS: Record<string, string> = {
  forming: "border-gold/40 text-gold",
  active: "border-jade/40 text-jade",
  completed: "border-line-2 text-muted",
};

/**
 * The same dial the console draws, at 16px: one dot per seat, jade for the turns
 * already paid, gold for the one that is due. A list of names and numbers said
 * "rotating circle" in prose; this says it without a word, and it costs one svg.
 */
function Seats({ total, done, running }: { total: number; done: number; running: boolean }) {
  const seats = Math.max(total, 1);
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className="shrink-0">
      {Array.from({ length: seats }, (_, index) => {
        const angle = ((360 / seats) * index - 90) * (Math.PI / 180);
        const tone =
          index < done
            ? "var(--color-jade)"
            : running && index === done
              ? "var(--color-gold)"
              : "var(--color-line-2)";
        return (
          <circle
            key={index}
            cx={8 + 5.6 * Math.cos(angle)}
            cy={8 + 5.6 * Math.sin(angle)}
            r={1.5}
            fill={tone}
          />
        );
      })}
    </svg>
  );
}

export default async function CirclesPage() {
  const listed = await listCircles();

  // The directory is a `getProgramAccounts` query, and public devnet throttles those.
  // A throttled query and an empty cluster look identical from here, so the circle
  // this deployment was configured with is fetched by address and shown regardless:
  // the page can be incomplete about the cluster, but never blank about the product.
  const featured = DEMO_CIRCLE ? await loadCircle(DEMO_CIRCLE).catch(() => null) : null;
  const circles =
    featured && !listed.some((circle) => circle.address === featured.address)
      ? [toSummary(featured), ...listed]
      : listed;

  return (
    <Chrome>
      <div className="flex flex-col gap-5">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Directory</p>
            <h1 className="mt-2 font-display text-3xl leading-tight tracking-tight sm:text-4xl">Circles on this cluster</h1>
            <p className="mt-2 max-w-xl text-[0.9rem] leading-relaxed text-muted">
              Every row is a <span className="text-sand">Circle</span> account on devnet. Nothing here is stored by the
              app: the list is a query against the program.
            </p>
          </div>
          <Link
            href="/create"
            className="rounded-md border border-jade/50 bg-jade/10 px-3 py-2 font-mono text-[0.68rem] uppercase tracking-[0.1em] text-jade transition hover:bg-jade/20"
          >
            start a circle
          </Link>
        </header>

        <MyCircles />

        {circles.length === 0 ? (
          <div className="card flex flex-col gap-3 p-5">
            <p className="text-[0.95rem]">No circles came back.</p>
            <p className="font-mono text-[0.68rem] leading-relaxed text-muted">
              Either none exist on this cluster or the public RPC throttled the lookup — it cannot be told apart from
              here. Reload to ask again, or start one yourself.
            </p>
            <Link href="/circles" className="w-fit font-mono text-[0.65rem] uppercase tracking-[0.1em] text-sand underline underline-offset-4">
              reload
            </Link>
          </div>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {circles.map((circle) => (
              <li key={circle.address}>
                <Link
                  href={`/circle/${circle.address}`}
                  className="flex flex-col gap-1.5 py-3 transition hover:bg-surface/60 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-2"
                >
                  <span className="flex items-center gap-2.5">
                    <Seats
                      total={circle.maxMembers}
                      done={circle.currentRound}
                      running={circle.status === "active"}
                    />
                    <span className="text-[0.95rem]">{circle.name}</span>
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] ${
                        STATUS[circle.status] ?? STATUS.completed
                      }`}
                    >
                      {circle.status}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-baseline gap-x-4 gap-y-1 font-mono text-[0.62rem] text-muted">
                    <span className="tnum">
                      {money(circle.contribution)} {MINT_SYMBOL}
                    </span>
                    <span className="tnum">
                      {circle.memberCount}/{circle.maxMembers} seats
                    </span>
                    <span className="tnum">round {circle.currentRound + 1}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Chrome>
  );
}
