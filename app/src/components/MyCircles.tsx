"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { MINT_DECIMALS, MINT_SYMBOL } from "@/lib/config";
import type { CircleSummary } from "@/lib/read";
import { shortAddress } from "@/lib/format";
import { useWallet } from "@/lib/wallet";

/**
 * Recognising the person, not just the circle.
 *
 * With a wallet connected this asks the cluster which circles hold a Member account
 * owned by that wallet. There is no profile record anywhere: "you" is the set of
 * accounts that name your key.
 */
export function MyCircles() {
  const { address, available, connect, error } = useWallet();
  const [circles, setCircles] = useState<CircleSummary[] | null>(null);

  useEffect(() => {
    if (!address) {
      setCircles(null);
      return;
    }

    let alive = true;
    setCircles(null);
    fetch(`/api/circles?owner=${address}`)
      .then((response) => response.json() as Promise<{ circles?: CircleSummary[] }>)
      .then((payload) => {
        if (alive) setCircles(payload.circles ?? []);
      })
      .catch(() => {
        if (alive) setCircles([]);
      });

    return () => {
      alive = false;
    };
  }, [address]);

  if (!address) {
    return (
      <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="eyebrow">Your circles</p>
          <p className="mt-1 text-[0.82rem] leading-relaxed text-muted">
            {available
              ? "Connect a wallet to see the circles it belongs to."
              : "No wallet detected. Browsing works without one; your own circles need a wallet."}
          </p>
        </div>
        {available ? (
          <button
            type="button"
            onClick={connect}
            className="w-fit shrink-0 rounded-md border border-line-2 bg-surface-2 px-3 py-2 font-mono text-[0.68rem] uppercase tracking-[0.1em] text-sand transition hover:border-sand/40"
          >
            connect wallet
          </button>
        ) : null}
        {error ? <span className="font-mono text-[0.62rem] text-clay">{error}</span> : null}
      </div>
    );
  }

  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="eyebrow">Your circles</p>
        <span className="font-mono text-[0.6rem] text-muted">{shortAddress(address, 4)}</span>
      </div>

      {circles === null ? (
        <p className="font-mono text-[0.65rem] text-muted">reading membership accounts…</p>
      ) : circles.length === 0 ? (
        <p className="text-[0.82rem] leading-relaxed text-muted">
          This wallet holds no seat yet.{" "}
          <Link href="/create" className="text-sand underline underline-offset-4">
            Start a circle
          </Link>{" "}
          or join one below.
        </p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {circles.map((circle) => (
            <li key={circle.address}>
              <Link
                href={`/circle/${circle.address}`}
                className="flex items-baseline justify-between gap-3 py-2 transition hover:text-sand"
              >
                <span className="text-[0.88rem]">{circle.name}</span>
                <span className="font-mono text-[0.6rem] uppercase tracking-[0.08em] text-muted">
                  {circle.status} · {circle.memberCount}/{circle.maxMembers} ·{" "}
                  {(Number(circle.contribution) / 10 ** MINT_DECIMALS).toFixed(2)} {MINT_SYMBOL}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
