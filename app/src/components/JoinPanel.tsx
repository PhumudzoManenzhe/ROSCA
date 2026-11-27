"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Transaction } from "@solana/web3.js";

import { explorerTx } from "@/lib/config";
import { shortAddress } from "@/lib/format";
import type { CircleSnapshot } from "@/lib/read";

type InjectedProvider = {
  publicKey?: { toBase58(): string } | null;
  connect(options?: { onlyIfTrusted?: boolean }): Promise<{ publicKey: { toBase58(): string } }>;
  disconnect?(): Promise<void>;
  signAndSendTransaction(transaction: Transaction): Promise<{ signature: string }>;
};

declare global {
  interface Window {
    solana?: InjectedProvider;
    phantom?: { solana?: InjectedProvider };
  }
}

const getProvider = (): InjectedProvider | null => {
  if (typeof window === "undefined") return null;
  return window.phantom?.solana ?? window.solana ?? null;
};

/**
 * The member path: connect a wallet, then sign one instruction.
 *
 * The instruction is built on the server from live state and handed over as
 * unsigned bytes. This component never assembles an account list, so it cannot be
 * tricked into paying the wrong vault.
 */
export function JoinPanel({
  circle,
  status,
  members,
  contribution,
  symbol,
}: {
  circle: string;
  status: CircleSnapshot["status"];
  members: string[];
  contribution: string;
  symbol: string;
}) {
  const router = useRouter();
  const [address, setAddress] = useState<string | null>(null);
  const [available, setAvailable] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signature, setSignature] = useState<string | null>(null);

  useEffect(() => {
    setAvailable(getProvider() !== null);
  }, []);

  const connect = useCallback(async () => {
    const provider = getProvider();
    if (!provider) {
      setError("No wallet found in this browser. Open this page in Phantom, Solflare or Backpack.");
      return;
    }
    try {
      const result = await provider.connect();
      setAddress(result.publicKey.toBase58());
      setError(null);
    } catch {
      setError("The wallet declined the connection.");
    }
  }, []);

  async function sign(action: "join" | "contribute") {
    const provider = getProvider();
    if (!provider || !address) return;

    setPending(true);
    setError(null);
    setSignature(null);

    try {
      const response = await fetch("/api/tx", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, circle, wallet: address }),
      });
      const payload = (await response.json()) as { transaction?: string; error?: string };

      if (!response.ok || !payload.transaction) {
        setError(payload.error ?? "The server could not build that transaction.");
        return;
      }

      const bytes = Uint8Array.from(atob(payload.transaction), (char) => char.charCodeAt(0));
      const transaction = Transaction.from(bytes);
      const sent = await provider.signAndSendTransaction(transaction);

      setSignature(sent.signature);
      window.setTimeout(() => router.refresh(), 2000);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "The wallet rejected the transaction.";
      setError(message.split("\n")[0]);
    } finally {
      setPending(false);
    }
  }

  const isMember = address ? members.includes(address) : false;
  const canJoin = status === "forming" && !isMember;
  const canContribute = status === "active" && isMember;

  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between">
        <span className="eyebrow">Your place</span>
        <span className="font-mono text-[0.6rem] uppercase tracking-[0.12em] text-muted">
          {address ? shortAddress(address, 4) : "no wallet"}
        </span>
      </div>

      {!address ? (
        <>
          <p className="text-[0.82rem] leading-relaxed text-muted">
            {available
              ? "Connect a wallet to take a place. Joining transfers your first contribution immediately — that stake is the mechanism."
              : "No wallet detected. The agent and the ledger above work without one; joining needs a Solana wallet."}
          </p>
          <button
            type="button"
            onClick={connect}
            className="w-full rounded-md border border-line-2 bg-surface-2 px-3 py-2.5 font-mono text-[0.72rem] uppercase tracking-[0.1em] text-sand transition hover:border-sand/40"
          >
            connect wallet
          </button>
        </>
      ) : (
        <>
          <p className="text-[0.8rem] leading-relaxed text-muted">
            {canJoin
              ? `Joining stakes ${contribution} ${symbol} for round one.`
              : canContribute
                ? isMember
                  ? `Pay ${contribution} ${symbol} for this round.`
                  : "You are not a member of this circle."
                : status === "forming"
                  ? "You are already in this circle. It starts when it is full."
                  : "This circle is no longer open."}
          </p>

          {canJoin ? (
            <button
              type="button"
              onClick={() => sign("join")}
              disabled={pending}
              className="w-full rounded-md border border-jade/50 bg-jade/10 px-3 py-2.5 font-mono text-[0.72rem] uppercase tracking-[0.1em] text-jade transition hover:bg-jade/20 disabled:opacity-50"
            >
              {pending ? "signing…" : `join · ${contribution} ${symbol}`}
            </button>
          ) : null}

          {canContribute ? (
            <button
              type="button"
              onClick={() => sign("contribute")}
              disabled={pending}
              className="w-full rounded-md border border-line-2 bg-surface-2 px-3 py-2.5 font-mono text-[0.72rem] uppercase tracking-[0.1em] text-sand transition hover:border-sand/40 disabled:opacity-50"
            >
              {pending ? "signing…" : `contribute · ${contribution} ${symbol}`}
            </button>
          ) : null}
        </>
      )}

      {error ? (
        <p className="rounded border border-clay/40 bg-clay/10 px-2.5 py-2 font-mono text-[0.65rem] leading-relaxed text-clay">
          {error}
        </p>
      ) : null}

      {signature ? (
        <p className="rounded border border-jade/40 bg-jade/10 px-2.5 py-2 font-mono text-[0.65rem] leading-relaxed text-jade">
          signed ·{" "}
          <a href={explorerTx(signature)} target="_blank" rel="noreferrer" className="underline underline-offset-2">
            {shortAddress(signature, 6)}
          </a>
        </p>
      ) : null}
    </div>
  );
}
