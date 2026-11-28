"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Transaction } from "@solana/web3.js";

import { explorerTx } from "@/lib/config";
import { shortAddress } from "@/lib/format";
import { getProvider, useWallet } from "@/lib/wallet";

/**
 * The creator's half of a circle: lock the payout order, then start the clock.
 *
 * Two instructions, two signatures, deliberately. `commit_rotation` publishes
 * `sha256(order ‖ salt)`; `start_circle` reveals the order and the salt, and the
 * program refuses a reveal that does not hash to what it already stored. Pushing
 * both into one transaction would satisfy the program and prove nothing, so the
 * salt lives here between the two clicks and nowhere else — not in a database,
 * not on the server.
 *
 * That leaves one honest hazard: a creator who closes the tab between the two
 * clicks has lost the salt. The circle is not bricked — `commit_rotation` will
 * happily overwrite the digest while the circle is still forming — so the panel
 * offers to lock it again rather than pretending the circle can never start.
 */
export function StartPanel({
  circle,
  creator,
  memberCount,
  maxMembers,
  commitment,
}: {
  circle: string;
  creator: string;
  memberCount: number;
  maxMembers: number;
  /** Hex digest already on chain, or "" while it is still zeroed. */
  commitment: string;
}) {
  const router = useRouter();
  const { address, available, error: walletError, connect } = useWallet();

  const [salt, setSalt] = useState<string | null>(null);
  const [digest, setDigest] = useState<string | null>(commitment || null);
  const [pending, setPending] = useState<"commit" | "start" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signed, setSigned] = useState<string[]>([]);

  const missing = maxMembers - memberCount;
  const isCreator = address !== null && address === creator;
  const lockedAlready = Boolean(digest) && salt === null;

  async function sign(action: "commit" | "start") {
    const provider = getProvider();
    if (!provider || !address) return;

    setPending(action);
    setError(null);

    try {
      const response = await fetch("/api/tx", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action,
          circle,
          wallet: address,
          salt: action === "start" ? salt : undefined,
        }),
      });
      const payload = (await response.json()) as {
        transaction?: string;
        error?: string;
        salt?: string;
        commitment?: string;
      };

      if (!response.ok || !payload.transaction) {
        setError(payload.error ?? "The server could not build that transaction.");
        return;
      }

      const bytes = Uint8Array.from(atob(payload.transaction), (char) => char.charCodeAt(0));
      const sent = await provider.signAndSendTransaction(Transaction.from(bytes));
      setSigned((previous) => [...previous, sent.signature]);

      if (action === "commit") {
        setSalt(payload.salt ?? null);
        setDigest(payload.commitment ?? null);
      } else {
        setSalt(null);
        window.setTimeout(() => router.refresh(), 2000);
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "The wallet rejected the transaction.";
      setError(message.split("\n")[0]);
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between">
        <span className="eyebrow">Start the circle</span>
        <span className="font-mono text-[0.6rem] uppercase tracking-[0.12em] text-muted">
          {missing > 0 ? "forming" : "full"}
        </span>
      </div>

      <p className="text-[0.82rem] leading-relaxed text-muted">
        The payout order is the order people joined, published as a hash before the reveal so nobody can
        reorder it afterwards. Then the first round opens.
      </p>

      {missing > 0 ? (
        <p className="font-mono text-[0.65rem] leading-relaxed text-muted">
          Waiting on {missing} more member{missing === 1 ? "" : "s"}. The rotation starts when the circle is full.
        </p>
      ) : !address ? (
        <>
          <p className="font-mono text-[0.65rem] leading-relaxed text-muted">
            {available
              ? `Connect ${shortAddress(creator, 4)} — the wallet that created this circle — to lock the order and start it.`
              : "This circle can be started by its creator's wallet. No wallet detected here."}
          </p>
          {available ? (
            <button
              type="button"
              onClick={connect}
              className="w-full rounded-md border border-line-2 bg-surface-2 px-3 py-2.5 font-mono text-[0.72rem] uppercase tracking-[0.1em] text-sand transition hover:border-sand/40"
            >
              connect wallet
            </button>
          ) : null}
        </>
      ) : !isCreator ? (
        <p className="font-mono text-[0.65rem] leading-relaxed text-muted">
          Created by {shortAddress(creator, 4)}. Only that wallet can start it — the program checks it against the
          account, not against a database.
        </p>
      ) : (
        <>
          {digest ? (
            <dl className="flex flex-col gap-1 font-mono text-[0.65rem] text-muted">
              <div className="flex justify-between gap-3">
                <dt>commitment</dt>
                <dd className="text-sand">{shortAddress(digest, 6)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt>members</dt>
                <dd className="text-sand">{memberCount}</dd>
              </div>
            </dl>
          ) : null}

          {lockedAlready ? (
            <p className="font-mono text-[0.65rem] leading-relaxed text-muted">
              The order was locked in an earlier session and this one does not hold the salt. Locking it again
              replaces the digest with a fresh one — the same order, and nothing has moved yet.
            </p>
          ) : null}

          <button
            type="button"
            onClick={() => sign(salt ? "start" : "commit")}
            disabled={pending !== null}
            className="w-full rounded-md border border-gold/50 bg-gold/10 px-3 py-2.5 font-mono text-[0.72rem] uppercase tracking-[0.1em] text-gold transition hover:bg-gold/20 disabled:opacity-50"
          >
            {pending === "commit"
              ? "signing the commitment…"
              : pending === "start"
                ? "signing the reveal…"
                : salt
                  ? "start the rotation"
                  : lockedAlready
                    ? "lock the order again"
                    : "lock the payout order"}
          </button>
        </>
      )}

      {error || walletError ? (
        <p className="rounded border border-clay/40 bg-clay/10 px-2.5 py-2 font-mono text-[0.65rem] leading-relaxed text-clay">
          {error ?? walletError}
        </p>
      ) : null}

      {signed.length ? (
        <p className="rounded border border-jade/40 bg-jade/10 px-2.5 py-2 font-mono text-[0.65rem] leading-relaxed text-jade">
          {signed.map((signature, index) => (
            <span key={signature}>
              {index === 0 ? "committed" : "started"} ·{" "}
              <a
                href={explorerTx(signature)}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-2"
              >
                {shortAddress(signature, 6)}
              </a>
              {index < signed.length - 1 ? <br /> : null}
            </span>
          ))}
        </p>
      ) : null}
    </div>
  );
}
