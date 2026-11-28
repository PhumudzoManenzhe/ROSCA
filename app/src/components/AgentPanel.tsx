"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { explorerTx } from "@/lib/config";
import { shortAddress } from "@/lib/format";
import type { CircleSnapshot, PolicyView } from "@/lib/read";

type Result = {
  signature?: string;
  message?: string;
  error?: string;
  event?: Record<string, unknown> | null;
};

/**
 * Two buttons, two real transactions.
 *
 * This is the whole agent argument in a control. It can pay the next member
 * (an instruction with no destination parameter) and it can mark an unpaid
 * member late (an instruction the program rejects unless the deadline has
 * passed and the target has not already paid). Neither call carries a chosen
 * payee or an amount. The cap you see comes from the `AgentPolicy` account, not
 * from anything this component believes.
 */
export function AgentPanel({
  circle,
  status,
  policy,
}: {
  circle: string;
  status: CircleSnapshot["status"];
  policy: PolicyView | null;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<"pay" | "mark_late" | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const exhausted = policy ? policy.actionsUsed >= policy.maxActionsPerEpoch : false;
  const expired = policy ? Math.floor(Date.now() / 1000) > policy.expiresAt : false;
  /** The cap and the expiry are account fields, so the UI can refuse before the program does. */
  const blocked = exhausted || expired;

  /** Ask the agent to act. The server decides the account list; this only names the action. */
  async function act(action: "pay" | "mark_late") {
    setPending(action);
    setResult(null);
    try {
      const response = await fetch("/api/agent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ circle, action }),
      });
      const payload = (await response.json()) as Result;

      if (!response.ok) {
        setResult({ error: payload.message ?? "The agent could not act." });
      } else {
        setResult(payload);
        router.refresh();
      }
    } catch {
      setResult({ error: "The agent endpoint is unreachable." });
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between">
        <span className="eyebrow">Treasurer agent</span>
        <span className="font-mono text-[0.6rem] uppercase tracking-[0.12em] text-gold">
          {policy ? "authorised" : "not set"}
        </span>
      </div>

      <p className="text-[0.82rem] leading-relaxed text-muted">
        The agent pays the next member on a timer. It holds no destination argument and no withdrawal path — the
        program resolves the recipient from the rotation.
      </p>

      {/*
       * Worth saying out loud, because it is the whole argument: nothing here
       * asks the visitor for anything. A reader with no wallet - a reviewer
       * working through a list of links, say - can still cause a real payout.
       */}
      <p className="font-mono text-[0.6rem] uppercase tracking-[0.1em] text-jade">
        no wallet needed — the agent signs with its own key
      </p>

      {policy ? (
        <dl className="flex flex-col gap-1 font-mono text-[0.65rem] text-muted">
          <div className="flex justify-between gap-3">
            <dt>agent</dt>
            <dd className="text-sand">{shortAddress(policy.agent, 5)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt>this epoch</dt>
            <dd className={exhausted ? "text-clay" : "text-sand"}>
              {policy.actionsUsed}/{policy.maxActionsPerEpoch} actions
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt>expires</dt>
            <dd className={expired ? "text-clay" : "text-sand"}>
              {new Date(policy.expiresAt * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="font-mono text-[0.65rem] leading-relaxed text-muted">
          No AgentPolicy account for this circle. A human can still crank payouts permissionlessly.
        </p>
      )}

      <div className="mt-1 flex flex-col gap-2">
        <button
          type="button"
          onClick={() => act("pay")}
          disabled={pending !== null || status !== "active" || !policy || blocked}
          className="w-full rounded-md border border-gold/50 bg-gold/10 px-3 py-2.5 font-mono text-[0.72rem] uppercase tracking-[0.1em] text-gold transition hover:bg-gold/20 disabled:cursor-not-allowed disabled:border-line disabled:bg-transparent disabled:text-muted"
        >
          {pending === "pay"
            ? "agent signing…"
            : status !== "active"
              ? "nothing to pay yet"
              : exhausted
                ? "cap reached for this epoch"
                : expired
                  ? "policy expired"
                  : "let the agent pay the next member"}
        </button>

        <button
          type="button"
          onClick={() => act("mark_late")}
          disabled={pending !== null || status !== "active" || !policy || blocked}
          className="w-full rounded-md border border-line-2 bg-surface-2 px-3 py-2.5 font-mono text-[0.72rem] uppercase tracking-[0.1em] text-sand transition hover:border-sand/40 disabled:cursor-not-allowed disabled:text-muted"
        >
          {pending === "mark_late" ? "agent signing…" : "mark an unpaid member late"}
        </button>
      </div>

      {blocked ? (
        <p className="font-mono text-[0.6rem] leading-relaxed text-muted">
          {exhausted
            ? "The policy allows no more actions this epoch. The next epoch opens an hour after the last one was used."
            : "The policy's seven-day authorisation has lapsed; the agent cannot act until the creator registers a new one."}
        </p>
      ) : null}

      {result?.error ? (
        <p className="rounded border border-clay/40 bg-clay/10 px-2.5 py-2 font-mono text-[0.65rem] leading-relaxed text-clay">
          {result.error}
        </p>
      ) : null}

      {result?.signature ? (
        <p className="rounded border border-jade/40 bg-jade/10 px-2.5 py-2 font-mono text-[0.65rem] leading-relaxed text-jade">
          {result.event?.name === "MemberMarkedLate" ? "marked late" : "paid"} ·{" "}
          <a href={explorerTx(result.signature)} target="_blank" rel="noreferrer" className="underline underline-offset-2">
            {shortAddress(result.signature, 6)}
          </a>
        </p>
      ) : null}
    </div>
  );
}
