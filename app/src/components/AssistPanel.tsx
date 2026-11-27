"use client";

import { useState } from "react";

import { DEMO_COUNTRY, MINT_DECIMALS, MINT_SYMBOL } from "@/lib/config";
import { SUPPORTED_COUNTRIES } from "@/lib/context";
import { formatDuration, formatPercent, formatToken } from "@/lib/format";
import type { CircleSnapshot } from "@/lib/read";

type Brief = {
  country: string;
  source: "firecrawl" | "cached";
  items: { title: string; detail: string; url?: string }[];
  note?: string;
};

/**
 * Two things a member needs that a table cannot give them.
 *
 * 1. The terms, spoken. Rotating savings circles are verbal contracts; a member
 *    who cannot read the ledger still needs to hear what they agreed to.
 *    ElevenLabs speaks it, and if this deployment has no key the browser's own
 *    voice takes over so the button never dead-ends.
 * 2. The local cost of money. Firecrawl researches inflation and remittance
 *    costs for the circle's country, because a late fee means something different
 *    at 4% inflation than at 40%.
 */
export function AssistPanel({ snapshot }: { snapshot: CircleSnapshot }) {
  const [country, setCountry] = useState(DEMO_COUNTRY);
  const [brief, setBrief] = useState<Brief | null>(null);
  const [briefPending, setBriefPending] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  const contribution = formatToken(snapshot.contribution, MINT_DECIMALS);
  const pot = formatToken(
    (BigInt(snapshot.contribution) * BigInt(Math.max(snapshot.memberCount, 1))).toString(),
    MINT_DECIMALS
  );

  const terms =
    `${snapshot.name}. ${snapshot.memberCount} members. ` +
    `Each member contributes ${contribution} ${MINT_SYMBOL} every ${formatDuration(snapshot.periodSecs)}. ` +
    `On your turn you receive the whole pot, about ${pot} ${MINT_SYMBOL}. ` +
    `If you miss a round, a fee of ${formatPercent(snapshot.lateFeeBps)} of your contribution is taken out of your own payout. ` +
    `You cannot be paid twice, and nobody can change the order.`;

  async function speak() {
    setSpeaking(true);
    setVoiceNote(null);
    try {
      const response = await fetch("/api/voice", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: terms }),
      });

      if (response.ok) {
        const blob = await response.blob();
        const audio = new Audio(URL.createObjectURL(blob));
        await audio.play();
        return;
      }

      const payload = (await response.json().catch(() => ({}))) as { message?: string };
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        const utterance = new SpeechSynthesisUtterance(terms);
        utterance.rate = 0.95;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
        setVoiceNote("Using the device voice — this deployment has no ElevenLabs key.");
      } else {
        setVoiceNote(payload.message ?? "Voice is unavailable here.");
      }
    } catch {
      setVoiceNote("Could not start playback.");
    } finally {
      setSpeaking(false);
    }
  }

  async function research() {
    setBriefPending(true);
    try {
      const response = await fetch("/api/brief", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ country }),
      });
      setBrief((await response.json()) as Brief);
    } catch {
      setBrief({ country, source: "cached", items: [], note: "Could not reach the research service." });
    } finally {
      setBriefPending(false);
    }
  }

  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between">
        <span className="eyebrow">In plain language</span>
        <span className="font-mono text-[0.6rem] uppercase tracking-[0.12em] text-muted">access + context</span>
      </div>

      <button
        type="button"
        onClick={speak}
        disabled={speaking}
        className="w-full rounded-md border border-line-2 bg-surface-2 px-3 py-2.5 text-left font-mono text-[0.72rem] uppercase tracking-[0.1em] text-sand transition hover:border-sand/40 disabled:opacity-50"
      >
        {speaking ? "speaking…" : "hear the terms"}
      </button>

      {voiceNote ? <p className="font-mono text-[0.62rem] leading-relaxed text-muted">{voiceNote}</p> : null}

      <div className="rule" />

      <label className="flex flex-col gap-1.5">
        <span className="eyebrow">Local cost of money</span>
        <select
          value={country}
          onChange={(event) => setCountry(event.target.value)}
          className="w-full rounded-md border border-line-2 bg-surface-2 px-2.5 py-2 font-mono text-[0.72rem] text-sand outline-none"
        >
          {SUPPORTED_COUNTRIES.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>

      <button
        type="button"
        onClick={research}
        disabled={briefPending}
        className="w-full rounded-md border border-line-2 bg-surface-2 px-3 py-2.5 font-mono text-[0.72rem] uppercase tracking-[0.1em] text-sand transition hover:border-sand/40 disabled:opacity-50"
      >
        {briefPending ? "researching…" : "brief me on this market"}
      </button>

      {brief ? (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[0.6rem] uppercase tracking-[0.12em] text-muted">{brief.country}</span>
            <span
              className={`rounded-full px-1.5 py-0.5 font-mono text-[0.55rem] uppercase tracking-wide ${
                brief.source === "firecrawl" ? "bg-jade/15 text-jade" : "bg-line-2/60 text-muted"
              }`}
            >
              {brief.source === "firecrawl" ? "live" : "cached"}
            </span>
          </div>
          {brief.items.map((item) => (
            <div key={item.title} className="flex flex-col gap-0.5">
              <span className="text-[0.78rem] leading-snug">{item.title}</span>
              <span className="font-mono text-[0.62rem] leading-relaxed text-muted">{item.detail}</span>
              {item.url ? (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-[0.6rem] text-muted underline decoration-line-2 underline-offset-4 hover:text-sand"
                >
                  source
                </a>
              ) : null}
            </div>
          ))}
          {brief.note ? <p className="font-mono text-[0.6rem] leading-relaxed text-muted">{brief.note}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
