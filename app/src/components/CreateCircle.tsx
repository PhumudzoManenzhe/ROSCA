"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Transaction } from "@solana/web3.js";

import { MINT_SYMBOL, explorerTx } from "@/lib/config";
import { shortAddress } from "@/lib/format";
import { getProvider, useWallet } from "@/lib/wallet";

/**
 * The entry point a stranger needs: name it, price it, and sign once.
 *
 * The instruction is assembled on the server from live token state, so this form
 * never names an account. It posts numbers and words; the server derives the circle
 * address from the creator and a clock-derived id and hands back unsigned bytes.
 */

const field =
  "w-full rounded-md border border-line-2 bg-surface px-3 py-2 font-mono text-[0.8rem] text-sand outline-none placeholder:text-muted/60 focus:border-sand/50";

export function CreateCircle() {
  const router = useRouter();
  const { address, available, error: walletError, connect } = useWallet();

  const [name, setName] = useState("Sunday stokvel");
  const [contribution, setContribution] = useState("50");
  const [maxMembers, setMaxMembers] = useState("3");
  const [periodDays, setPeriodDays] = useState("1");
  const [graceHours, setGraceHours] = useState("2");

  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const [funding, setFunding] = useState(false);
  const [funded, setFunded] = useState<string | null>(null);

  /**
   * Rent for the circle and its vault comes out of the creator's own purse, so a
   * wallet holding no SOL cannot start anything however willing it is. This is the
   * one thing the deployment can hand over, and it hands over only the float.
   */
  async function fund() {
    const creator = address ?? (await connect());
    if (!creator) return;

    setFunding(true);
    setError(null);
    setFunded(null);
    try {
      const response = await fetch("/api/faucet", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet: creator }),
      });
      const payload = (await response.json()) as {
        signature?: string;
        sol?: string;
        error?: string;
        message?: string;
      };

      if (!response.ok) {
        setError(payload.error ?? "The faucet refused.");
        return;
      }
      setFunded(
        payload.signature
          ? `sent ${payload.sol ?? "devnet"} SOL · ${payload.signature.slice(0, 8)}…`
          : (payload.message ?? "This wallet already holds enough SOL.")
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message.split("\n")[0] : "The faucet could not be reached.");
    } finally {
      setFunding(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSignature(null);

    const creator = address ?? (await connect());
    if (!creator) return;

    const provider = getProvider();
    if (!provider) {
      setError("No wallet found in this browser. Open this page in Phantom, Solflare or Backpack.");
      return;
    }

    setPending(true);
    try {
      const response = await fetch("/api/tx", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "create",
          wallet: creator,
          name,
          contribution,
          maxMembers: Number(maxMembers),
          periodDays: Number(periodDays),
          graceHours: Number(graceHours),
        }),
      });
      const payload = (await response.json()) as { transaction?: string; circle?: string; error?: string };

      if (!response.ok || !payload.transaction || !payload.circle) {
        setError(payload.error ?? "The server could not build that transaction.");
        return;
      }

      const bytes = Uint8Array.from(atob(payload.transaction), (char) => char.charCodeAt(0));
      const sent = await provider.signAndSendTransaction(Transaction.from(bytes));
      setSignature(sent.signature);

      // The circle exists the moment that signature lands; the console reads it back
      // from the cluster rather than from anything this page remembers.
      router.push(`/circle/${payload.circle}`);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "The wallet rejected the transaction.";
      setError(
        /insufficient|no record of a prior credit|0x1\b/i.test(message)
          ? "This wallet has no devnet SOL for rent and fees. Use the button below, then try again."
          : message.split("\n")[0]
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="card flex flex-col gap-5 p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="eyebrow">Name</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={32}
            required
            className={field}
            placeholder="Mama's December circle"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="eyebrow">Contribution per round</span>
          <div className="relative">
            <input
              value={contribution}
              onChange={(event) => setContribution(event.target.value)}
              inputMode="decimal"
              required
              className={field}
            />
            <span className="pointer-events-none absolute right-3 top-2 font-mono text-[0.7rem] text-muted">
              {MINT_SYMBOL}
            </span>
          </div>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="eyebrow">Members</span>
          <input
            value={maxMembers}
            onChange={(event) => setMaxMembers(event.target.value)}
            inputMode="numeric"
            min={2}
            max={10}
            required
            className={field}
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="eyebrow">Round length</span>
          <div className="relative">
            <input
              value={periodDays}
              onChange={(event) => setPeriodDays(event.target.value)}
              inputMode="decimal"
              required
              className={field}
            />
            <span className="pointer-events-none absolute right-3 top-2 font-mono text-[0.7rem] text-muted">days</span>
          </div>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="eyebrow">Grace after the deadline</span>
          <div className="relative">
            <input
              value={graceHours}
              onChange={(event) => setGraceHours(event.target.value)}
              inputMode="decimal"
              className={field}
            />
            <span className="pointer-events-none absolute right-3 top-2 font-mono text-[0.7rem] text-muted">hours</span>
          </div>
        </label>
      </div>

      <p className="font-mono text-[0.62rem] leading-relaxed text-muted">
        Fixed by the program: a late fee of 5% comes out of the defaulter&apos;s own payout, and the payout order is
        commit-revealed when the circle fills. You can change both in the program, not in this form.
      </p>

      {!address ? (
        <p className="text-[0.82rem] leading-relaxed text-muted">
          {available
            ? "Connect a wallet to sign the creation. You become the first member when you join."
            : "No wallet detected. Install Phantom, Solflare or Backpack, then reload this page."}
        </p>
      ) : (
        <p className="font-mono text-[0.62rem] text-muted">
          signing as <span className="text-sand">{shortAddress(address, 4)}</span>
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="rounded-md border border-jade/50 bg-jade/10 px-3 py-2.5 font-mono text-[0.72rem] uppercase tracking-[0.1em] text-jade transition hover:bg-jade/20 disabled:opacity-50"
      >
        {pending ? "signing…" : address ? "create the circle" : "connect wallet and create"}
      </button>

      <button
        type="button"
        onClick={fund}
        disabled={funding}
        className="rounded-md border border-line-2 bg-surface px-3 py-2 font-mono text-[0.62rem] uppercase tracking-[0.1em] text-muted transition hover:border-sand/40 hover:text-sand disabled:opacity-50"
      >
        {funding ? "sending devnet SOL…" : "get devnet SOL for rent and fees"}
      </button>

      {funded ? (
        <p className="rounded border border-jade/40 bg-jade/10 px-2.5 py-2 font-mono text-[0.65rem] leading-relaxed text-jade">
          {funded}
        </p>
      ) : null}

      {error || walletError ? (
        <p className="rounded border border-clay/40 bg-clay/10 px-2.5 py-2 font-mono text-[0.65rem] leading-relaxed text-clay">
          {error ?? walletError}
        </p>
      ) : null}

      {signature ? (
        <p className="rounded border border-jade/40 bg-jade/10 px-2.5 py-2 font-mono text-[0.65rem] leading-relaxed text-jade">
          created ·{" "}
          <a href={explorerTx(signature)} target="_blank" rel="noreferrer" className="underline underline-offset-2">
            {shortAddress(signature, 6)}
          </a>
        </p>
      ) : null}
    </form>
  );
}
