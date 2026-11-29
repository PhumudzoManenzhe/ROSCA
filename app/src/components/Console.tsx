import {
  MINT_DECIMALS,
  MINT_SYMBOL,
  explorerAddress,
  explorerTx,
} from "@/lib/config";
import type { CircleSnapshot, EventView } from "@/lib/read";
import { formatDate, formatDuration, formatPercent, formatToken, shortAddress } from "@/lib/format";

import { AgentPanel } from "./AgentPanel";
import { AssistPanel } from "./AssistPanel";
import { Countdown } from "./Countdown";
import { JoinPanel } from "./JoinPanel";
import { RotationRing } from "./RotationRing";
import { StartPanel } from "./StartPanel";

const amount = (raw: string) => formatToken(raw, MINT_DECIMALS, { maxFrac: 2, minFrac: 2 });

const STATUS_COPY: Record<CircleSnapshot["status"], { label: string; className: string }> = {
  forming: { label: "Forming", className: "border-line-2 text-muted" },
  active: { label: "Running", className: "border-gold/40 text-gold" },
  completed: { label: "Completed", className: "border-jade/40 text-jade" },
};

function Stat({
  label,
  value,
  unit,
  detail,
}: {
  label: string;
  value: React.ReactNode;
  unit?: string;
  detail?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5 border-t border-line pt-3">
      <span className="eyebrow">{label}</span>
      <span className="tnum flex items-baseline gap-1 font-display text-2xl leading-none sm:text-[1.7rem]">
        {value}
        {unit ? <span className="font-mono text-[0.7rem] tracking-wide text-muted">{unit}</span> : null}
      </span>
      {detail ? <span className="font-mono text-[0.68rem] leading-relaxed text-muted">{detail}</span> : null}
    </div>
  );
}

function describeEvent(event: EventView): { label: string; detail: string } {
  const d = event.data;
  const short = (key: string) => (typeof d[key] === "string" ? shortAddress(d[key] as string) : "—");
  const num = (key: string, decimals = 0) => {
    const value = d[key];
    if (value === null || value === undefined) return "—";
    return decimals > 0
      ? formatToken(String(value), MINT_DECIMALS, { maxFrac: 2 })
      : String(value);
  };
  /* The program counts rounds from zero; every label on screen counts from R1. */
  const roundNo = (key: string) => String(Number(d[key] ?? 0) + 1);

  switch (event.name) {
    case "MemberJoined":
      return { label: "Member joined", detail: `${short("member")} staked round 0 · ${num("stake", 1)} ${MINT_SYMBOL}` };
    case "ContributionMade":
      return {
        label: `Round ${roundNo("round")} contribution`,
        detail: `${short("member")} paid ${num("amount", 1)} ${MINT_SYMBOL} · ${num("round_paid")}/${num("member_count")} funded`,
      };
    case "MemberMarkedLate":
      return {
        label: "Late fee accrued",
        detail: `${short("member")} owes ${num("penalty", 1)} ${MINT_SYMBOL}${d.by_agent ? " · agent" : ""}`,
      };
    case "PayoutExecuted":
      return {
        label: `Round ${roundNo("round")} paid`,
        detail: `${short("recipient")} received ${num("payout", 1)} ${MINT_SYMBOL}${
          Number(d.penalty_withheld ?? 0) > 0 ? ` · ${num("penalty_withheld", 1)} withheld` : ""
        }${d.by_agent ? " · agent" : ""}`,
      };
    case "CircleStarted":
      return { label: "Circle started", detail: "Rotation revealed and verified against the commitment." };
    case "RotationCommitted":
      return { label: "Rotation committed", detail: "sha256(order ‖ salt) published." };
    case "AgentPolicyInitialised":
      return {
        label: "Agent authorised",
        detail: `${short("agent")} · max ${num("max_actions_per_epoch")} action(s) per epoch`,
      };
    case "AgentActionRecorded":
      return { label: "Agent acted", detail: `${short("agent")} · ${num("actions_used")}/${num("max_actions_per_epoch")} used` };
    case "DebtSettled":
      return { label: "Debt settled", detail: `${short("member")} repaid ${num("amount", 1)} ${MINT_SYMBOL}` };
    case "CircleClosed":
      return { label: "Circle closed", detail: `${num("total_paid_out", 1)} ${MINT_SYMBOL} paid out in total` };
    case "CircleCreated":
      return { label: "Circle created", detail: `${num("max_members")} places · ${MINT_SYMBOL}` };
    case "CreditUpdated":
      return { label: "Credit updated", detail: `${short("owner")} · score ${num("score")}/1000` };
    default:
      return { label: event.name, detail: "" };
  }
}

export function Console({ snapshot, showAgent = true }: { snapshot: CircleSnapshot; showAgent?: boolean }) {
  const status = STATUS_COPY[snapshot.status];
  const pot = BigInt(snapshot.contribution) * BigInt(snapshot.memberCount);
  const funded = snapshot.roundPaid;
  const isLastRound = snapshot.memberCount > 0 && snapshot.currentRound + 1 >= snapshot.memberCount;
  const nextRecipient = snapshot.rounds[snapshot.currentRound]
    ? shortAddress(snapshot.rounds[snapshot.currentRound].recipient, 5)
    : null;

  const turnCopy =
    snapshot.status === "forming"
      ? "The order is sealed, and the circle has not started."
      : snapshot.status === "completed"
        ? "Every seat has taken the pot."
        : `${nextRecipient ?? "The next member"} is due ${amount(snapshot.vaultBalance)} ${MINT_SYMBOL}.`;

  return (
    <section className="flex flex-col gap-6">
      {/* header */}
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className={`rounded-full border px-2.5 py-1 font-mono text-[0.65rem] uppercase tracking-[0.12em] ${status.className}`}>
            {status.label}
          </span>
          <a
            href={explorerAddress(snapshot.address)}
            target="_blank"
            rel="noreferrer"
            className="font-mono text-[0.68rem] text-muted underline decoration-line-2 underline-offset-4 hover:text-sand"
          >
            {shortAddress(snapshot.address, 6)}
          </a>
          <span className="font-mono text-[0.68rem] text-muted">
            {snapshot.memberCount}/{snapshot.maxMembers} members · {formatDuration(snapshot.periodSecs)} rounds
          </span>
        </div>
        <h2 className="font-display text-3xl leading-tight sm:text-4xl">{snapshot.name}</h2>
      </header>

      {/* stats */}
      <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
        <Stat
          label="Contribution"
          value={amount(snapshot.contribution)}
          unit={MINT_SYMBOL}
          detail={`${formatPercent(snapshot.lateFeeBps)} late fee`}
        />
        <Stat
          label="This round"
          value={`${funded}/${snapshot.memberCount}`}
          unit="funded"
          detail={snapshot.status === "active" ? `Round ${snapshot.currentRound + 1} of ${snapshot.memberCount}` : "Not started"}
        />
        <Stat
          label="In the vault"
          value={amount(snapshot.vaultBalance)}
          unit={MINT_SYMBOL}
          detail={`Pot ${amount(pot.toString())} · pool ${amount(snapshot.penaltyPool)}`}
        />
        <Stat
          label={isLastRound ? "Final payout" : "Next payout"}
          value={<Countdown deadline={snapshot.nextPayoutTs} className="tnum" />}
          detail={
            snapshot.status === "active"
              ? `${shortAddress(snapshot.rounds[snapshot.currentRound]?.recipient ?? "", 5)} is due`
              : snapshot.status === "forming"
                ? "Waiting for the last member"
                : "Everyone has been paid"
          }
        />
      </div>

      {/* the rotation, drawn as the thing it is */}
      <div className="card flex flex-col items-center gap-6 p-5 sm:flex-row sm:gap-8">
        <RotationRing
          rounds={snapshot.rounds}
          currentRound={snapshot.currentRound}
          status={snapshot.status}
          pot={amount(snapshot.vaultBalance)}
          symbol={MINT_SYMBOL}
          size={188}
        />
        <div className="flex flex-col gap-2.5 sm:max-w-sm">
          <span className="eyebrow">The rotation</span>
          <p className="font-display text-xl leading-snug">{turnCopy}</p>
          <p className="text-[0.82rem] leading-relaxed text-muted">
            The order was committed before anyone paid and revealed at the start, so no member picks when
            they collect. A seat turns jade once that member has been paid, and nothing can move it back.
          </p>
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[1.6fr_1fr]">
        {/* rotation table */}
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <span className="eyebrow">Payout order</span>
            <span className="font-mono text-[0.65rem] text-muted">{formatDate(snapshot.createdAt)}</span>
          </div>
          <ol className="divide-y divide-line">
            {snapshot.members.map((member) => {
              const round = snapshot.rounds[member.index];
              const state = round?.state ?? "upcoming";
              return (
                <li key={member.owner} className="flex items-center gap-3 px-4 py-3">
                  <span className="tnum w-6 shrink-0 font-mono text-[0.7rem] text-muted">{member.index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-mono text-[0.78rem]">{shortAddress(member.owner, 5)}</span>
                      {state === "paid" ? (
                        <span className="rounded-full bg-jade/15 px-1.5 py-0.5 font-mono text-[0.58rem] uppercase tracking-wide text-jade">
                          paid
                        </span>
                      ) : state === "open" ? (
                        <span className="live-dot rounded-full bg-gold px-1.5 py-0.5 font-mono text-[0.58rem] uppercase tracking-wide text-ink">
                          next
                        </span>
                      ) : null}
                      {member.paidThisRound && state === "open" ? (
                        <span className="font-mono text-[0.58rem] uppercase tracking-wide text-jade">funded</span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-3 font-mono text-[0.6rem] text-muted">
                      <span>credit {member.credit ? `${member.credit.score}/1000` : "new"}</span>
                      {BigInt(member.penaltyOwed) > 0n ? (
                        <span className="text-clay">owes {amount(member.penaltyOwed)} {MINT_SYMBOL}</span>
                      ) : null}
                      {BigInt(member.debt) > 0n ? <span className="text-clay">debt {amount(member.debt)}</span> : null}
                      {member.roundsMissed > 0 ? <span>{member.roundsMissed} missed</span> : null}
                    </div>
                  </div>
                  <span className="tnum shrink-0 font-mono text-[0.7rem] text-muted">
                    {state === "paid" ? amount(snapshot.contribution) : "—"}
                  </span>
                </li>
              );
            })}
          </ol>
          {snapshot.members.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted">No members yet.</p>
          ) : null}
        </div>

        {/* right rail */}
        <div className="flex flex-col gap-4">
          {/* A circle only leaves `forming` when its creator locks the order and
              reveals it. Without this panel a circle made in the browser could
              gather members and then never move, which is the one dead end the
              product cannot afford. */}
          {snapshot.status === "forming" ? (
            <StartPanel
              circle={snapshot.address}
              creator={snapshot.creator}
              memberCount={snapshot.memberCount}
              maxMembers={snapshot.maxMembers}
              commitment={snapshot.rotationCommitment}
            />
          ) : null}
          {showAgent ? <AgentPanel circle={snapshot.address} status={snapshot.status} policy={snapshot.policy} /> : null}
          <JoinPanel
            circle={snapshot.address}
            status={snapshot.status}
            members={snapshot.rotation}
            contribution={amount(snapshot.contribution)}
            symbol={MINT_SYMBOL}
          />
          <AssistPanel snapshot={snapshot} />
        </div>
      </div>

      {/* activity */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <span className="eyebrow">On-chain events</span>
          <span className={`font-mono text-[0.65rem] ${snapshot.eventsUnread ? "text-clay" : "text-muted"}`}>
            {snapshot.eventsUnread ? "the cluster refused this read" : "decoded from program logs"}
          </span>
        </div>
        {snapshot.events.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted">
            {snapshot.eventsUnread ? (
              <>
                The cluster did not answer, so this feed is <span className="text-sand">unknown</span> rather than
                empty. The public devnet RPC throttles <code className="font-mono text-[0.72rem]">getSignaturesForAddress</code>{" "}
                hardest of all, and it picks the first page load to do it. Reload.
              </>
            ) : (
              "No events yet. Every state change emits one; the feed fills as the circle runs."
            )}
          </p>
        ) : (
          <ol className="divide-y divide-line">
            {snapshot.events.map((event, index) => {
              const { label, detail } = describeEvent(event);
              return (
                <li key={`${event.signature}-${index}`} className="flex items-start gap-3 px-4 py-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-line-2" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="text-[0.82rem]">{label}</div>
                    <div className="truncate font-mono text-[0.65rem] text-muted">{detail}</div>
                  </div>
                  <a
                    href={explorerTx(event.signature)}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 font-mono text-[0.62rem] text-muted underline decoration-line-2 underline-offset-4 hover:text-sand"
                  >
                    {shortAddress(event.signature, 4)}
                  </a>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <footer className="flex flex-wrap items-center gap-x-6 gap-y-1 font-mono text-[0.65rem] text-muted">
        <span>total contributed {amount(snapshot.totalContributed)} {MINT_SYMBOL}</span>
        <span>total paid out {amount(snapshot.totalPaidOut)} {MINT_SYMBOL}</span>
        <a
          href={explorerAddress(snapshot.vault)}
          target="_blank"
          rel="noreferrer"
          className="underline decoration-line-2 underline-offset-4 hover:text-sand"
        >
          vault
        </a>
        <a
          href={explorerAddress(snapshot.mint)}
          target="_blank"
          rel="noreferrer"
          className="underline decoration-line-2 underline-offset-4 hover:text-sand"
        >
          mint
        </a>
      </footer>
    </section>
  );
}
