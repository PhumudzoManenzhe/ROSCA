# Demo video — transcript (1:55)

Video: `<YOUTUBE_URL>` · Recorded on a phone browser, mobile-first PWA.

This transcript exists so the submission can be evaluated without watching the video.
Timestamps refer to the published cut.

---

### 0:00 — 0:15 · The notebook
**On screen:** a stokvel ledger — a paper notebook with names, dates and amounts.
**Voiceover:** "R50 billion a year moves through 810,000 savings circles in South Africa.
On paper. Over WhatsApp. With a treasurer who physically holds the cash."

### 0:15 — 0:25 · Not a crypto product
**On screen:** four flags — India, Mexico, Indonesia, West Africa — with the local names
*chit fund, tanda, arisan, tontine*.
**Voiceover:** "This isn't a crypto idea. It's a ROSCA — the same financial primitive in every
country on earth. What it has never had is enforcement."

### 0:25 — 0:40 · Create, with live country context
**On screen:** the create-circle screen. Fields filled from the "demo mode" preset: 5 members,
100 dUSDC, 60-second rounds. A **Firecrawl** context panel populates with live FX and the local
remittance cost.
**Voiceover:** "One contribution, five members, sixty-second rounds. Before the circle exists,
the agent researches the local economy — and shows what a bank transfer would have cost: 7.9%."

### 0:40 — 0:50 · Onboarding that a real member can finish
**On screen:** an invite link opened on a second phone. **Pollar** social login → wallet
provisioned → no seed phrase, no SOL purchase.
**Voiceover:** "Members join from a link. Social login, sponsored fees, and a ramp to cash out
to a bank. No seed phrase. No SOL."

### 0:50 — 1:10 · Money that nobody holds
**On screen:** four more members join; five contributions land in the vault; the dashboard shows
the pot and the countdown. The Explorer link is tapped and shows the program's vault account.
**Voiceover:** "Every contribution goes into a program-owned account. Nobody holds the pot —
not the creator, not us. The program can only move it one way." *(Explorer: 5 transactions.)*

### 1:10 — 1:25 · The payout fires itself
**On screen:** countdown hits zero. `execute_payout` is called by the agent's key. The vault
balance drops; the recipient's token account increases. Rotation position 1 of 5.
**Voiceover:** "The round ends and the program pays the next member in the rotation. There is no
instruction anywhere that accepts a destination address — the recipient is derived from the
rotation. So the agent cannot redirect a cent." *(Explorer: payout transaction.)*

### 1:25 — 1:45 · Enforcement, in the member's own language
**On screen:** member 4 misses the deadline. The agent calls `mark_late`. An **ElevenLabs**
voice note plays in TshiVenda. The penalty pill shows the accrued amount.
**Voiceover:** "Member four is late. The agent sends a voice note in her own language — because
a third of this market reads poorly. Then it marks the penalty on-chain. Note what it is not
allowed to do: the pill on screen shows the on-chain policy — two of three actions used."

### 1:45 — 1:55 · The part that matters
**On screen:** the payout to member 4 is `pot − penalty`. Then the credit passport screen:
six on-time rounds, score, and a "unlocks a micro-loan at twelve rounds" marker.
**Voiceover:** "Her late fee comes out of her own payout. Defaulting always costs more than
paying — that's the whole protocol. And when she finishes twelve rounds, she owns a credit
history no bank would have given her."

**End card:** `Imali — your savings circle, on-chain.` Program ID, repo, live URL.

---

## Shot list / assets

| Asset | Source |
|---|---|
| Notebook footage | phone camera, 5s, vertical |
| Create + Firecrawl panel | screen recording, phone browser |
| Second phone joining | phone camera over-the-shoulder |
| Explorer transactions | screen recording, 2 clips |
| Payout + penalty | screen recording |
| Voice note playback | screen recording with audio |
| Credit passport | screen recording, 3s |

## Rules for the cut

- **1:55 hard cap.** Pollar's track allows 2:00; the main track allows 3:00. One cut satisfies both.
- Show the Explorer at least twice. Judges click links; seeing them on screen pre-sells credibility.
- Show one *failure* branch (the penalty), not just the happy path.
- No music bed louder than voiceover. No text-only slides longer than 3 seconds.
