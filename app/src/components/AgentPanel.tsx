"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { explorerTx } from "@/lib/config";
import { shortAddress } from "@/lib/format";
import type { CircleSnapshot, PolicyView } from "@/lib/read";

type Decision = {
  kind: "act" | "wait" | "refuse";
  action?: "pay" | "mark_late";
  target?: string;
  reason: string;
  evidence?: string[];
};

type Result = {
  signature?: string;
  message?: string;
  error?: string;
  action?: string;
  event?: Record<string, unknown> | null;
  decided?: Decision | null;
};

/** One block, three uses: a preview, a decision it took, or a refusal it owes you. */
function Reasoning({ decision, label }: { decision: Decision; label: string }) {
  const tone =
    decision.kind === "act" ? "border-gold/40 bg-gold/10 text-gold" : decision.kind === "wait" ? "border-line-2 bg-surface-2 text-muted" : "border-clay/40 bg-clay/10 text-clay";
  const verb =
    decision.kind === "act"
      ? decision.action === "pay"
        ? "pays the next member"
        : "marks a member late"
      : decision.kind === "wait"
        ? "waits"
        : "declines";

  return (
    <div className={`rounded border px-2.5 py-2 ${tone}`}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-mono text-[0.6rem] uppercase tracking-[0.1em]">{label} · {verb}</span>
        {decision.evidence?.[0] ? (
          <span className="font-mono text-[0.6rem] opacity-70">{decision.evidence[0]}</span>
        ) : null}
      </div>
      <p className="mt-1.5 text-[0.78rem] leading-relaxed text-sand">{decision.reason}</p>
    </div>
  );
}

/**
 * The agent, handed a round instead of an order.
 *
 * The primary button sends no action — the server reads the circle, decides what
 * to do with it, and reports both the decision and why. The two buttons below it
 * survive as manual overrides for anyone who wants to watch one specific
 * instruction land.
 *
 * Nothing here is the authority. The destination is derived by the program from
 * the rotation, the cap and the expiry are fields of the `AgentPolicy` account,
 * and every call is re-checked on chain. This panel can be wrong about all of it
 * and the money still cannot go anywhere else.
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
  const [pending, setPending] = useState<"auto" | "pay" | "mark_late" | "preview" | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [plan, setPlan] = useState<Decision | null>(null);

  const exhausted = policy ? policy.actionsUsed >= policy.maxActionsPerEpoch : false;
  const expired = policy ? Math.floor(Date.now() / 1000) > policy.expiresAt : false;
  /** The cap and the expiry are account fields, so the UI can refuse before the program does. */
  const blocked = exhausted || expired;

  /** Read the round and act on its own judgement. No action field leaves the browser. */
  async function act(mode: "auto" | "pay" | "mark_late") {
    setPending(mode);
    setResult(null);
    setPlan(null);
    try {
      const response = await fetch("/api/agent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(mode === "auto" ? { circle } : { circle, action: mode }),
      });
      const payload = (await response.json()) as Result;

      if (!response.ok) {
        setResult({ error: payload.message ?? "The agent could not act." });
      } else if (payload.decided && !payload.signature) {
        // It read the round and chose not to move. That is the answer, not a failure.
        setResult(payload);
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

  /** Its plan, without spending an action on it. Costs one read and signs nothing. */
  async function preview() {
    setPending("preview");
    setResult(null);
    setPlan(null);
    try {
      const response = await fetch(`/api/agent?circle=${encodeURIComponent(circle)}`, { cache: "no-store" });
      const payload = (await response.json()) as { decided?: Decision; message?: string };
      if (payload.decided) setPlan(payload.decided);
      else setResult({ error: payload.message ?? "The agent could not read this circle." });
    } catch {
      setResult({ error: "The agent endpoint is unreachable." });
    } finally {
      setPending(null);
    }
  }

  const disabled = pending !== null || status !== "active" || !policy || blocked;

  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between">
        <span className="eyebrow">Treasurer agent</span>
        <span className="font-mono text-[0.6rem] uppercase tracking-[0.12em] text-gold">
          {policy ? "authorised" : "not set"}
        </span>
      </div>

      <p className="text-[0.82rem] leading-relaxed text-muted">
        Hand it a round and it reads the state, then picks one action its mandate permits and explains the
        choice. It cannot name a payee — the program derives the recipient from the rotation — and the cap and
        expiry below are account fields, not promises.
      </p>

      {/*
       * Worth saying out loud, because it is the whole argument: nothing here
       * asks the visitor for anything. A reader with no wallet - a reviewer
       * working through a list of links, say - can still watch a real decision
       * and cause a real payout.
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
          onClick={() => act("auto")}
          disabled={disabled}
          className="w-full rounded-md border border-gold/50 bg-gold/10 px-3 py-2.5 font-mono text-[0.72rem] uppercase tracking-[0.1em] text-gold transition hover:bg-gold/20 disabled:cursor-not-allowed disabled:border-line disabled:bg-transparent disabled:text-muted"
        >
          {pending === "auto"
            ? "the agent is reading the round…"
            : status !== "active"
              ? "nothing to settle yet"
              : exhausted
                ? "cap reached for this epoch"
                : expired
                  ? "policy expired"
                  : "let the agent read the round and decide"}
        </button>

        <button
          type="button"
          onClick={preview}
          disabled={pending !== null}
          className="w-full rounded-md border border-line-2 px-3 py-1.5 font-mono text-[0.62rem] uppercase tracking-[0.1em] text-muted transition hover:border-sand/40 hover:text-sand disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending === "preview" ? "reading…" : "or ask what it would do, without spending an action"}
        </button>
      </div>

      {/*
       * Kept, but demoted. These are orders, and an agent that only follows
       * orders is the thing this panel exists to get away from - so they sit
       * under a rule, at half the weight.
       */}
      <div className="mt-1 border-t border-line pt-2">
        <p className="font-mono text-[0.58rem] uppercase tracking-[0.12em] text-muted">or instruct it directly</p>
        <div className="mt-1.5 flex gap-2">
          <button
            type="button"
            onClick={() => act("pay")}
            disabled={disabled}
            className="flex-1 rounded border border-line-2 bg-surface-2 px-2 py-1.5 font-mono text-[0.6rem] text-sand transition hover:border-sand/40 disabled:cursor-not-allowed disabled:text-muted"
          >
            {pending === "pay" ? "signing…" : "pay"}
          </button>
          <button
            type="button"
            onClick={() => act("mark_late")}
            disabled={disabled}
            className="flex-1 rounded border border-line-2 bg-surface-2 px-2 py-1.5 font-mono text-[0.6rem] text-sand transition hover:border-sand/40 disabled:cursor-not-allowed disabled:text-muted"
          >
            {pending === "mark_late" ? "signing…" : "mark late"}
          </button>
        </div>
      </div>

      {blocked ? (
        <p className="font-mono text-[0.6rem] leading-relaxed text-muted">
          {exhausted
            ? "The policy allows no more actions this epoch. The next epoch opens an hour after the last one was used."
            : "The policy's seven-day authorisation has lapsed; the agent cannot act until the creator registers a new one."}
        </p>
      ) : null}

      {plan ? <Reasoning decision={plan} label="would" /> : null}

      {result?.decided ? <Reasoning decision={result.decided} label="chose" /> : null}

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