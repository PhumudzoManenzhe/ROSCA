# Demo video — storyboard and transcript (target 2:35)

Video: <https://youtu.be/cWIehbLcuRI> · **Recorded and published, 1:11.**

The storyboard and the caption track below describe the full 2:35 composition. The published cut is the
core of it — the hero, the circle's live figures, the agent's free preview, the payout, the vault
dropping to zero, then the second preview and the mark-late — cut down to 1:11 for pace. Timestamps in
this file refer to that full composition, not to the upload.

This transcript exists so the submission can be evaluated without watching the video, and so the video
is shot to a script rather than improvised.

**Every beat below must be a real transaction on the cluster shown.** Nothing is mocked, and nothing is
described that the app cannot do.

---

## Read this before you hit record

**You get one clean payout, and this circle has spent it.** The seeded circle (`2aLByovJ…`) paid round
0 in full — 150.00 — during the recording, which is why the policy now reads `2/4 actions`. The round
advanced, the next one is `0/3`, and the three seeded members are keypairs nobody in the browser holds,
so it can never be funded. The program would still release an unfunded round once grace expires
(`grace_secs` is 0); the agent waits instead. That wait is a beat below, not a fault.

So: **rehearse with the preview button, which costs nothing.** Only press the payout button once, on a
take you intend to keep.

**If a take is spoiled**, the circle is not dead — dispatch the seed workflow with `circle_id: 5`, then
update `NEXT_PUBLIC_DEMO_CIRCLE` to the new address and redeploy. That is about five minutes, and it
costs you the clip you already had.

**The agent is capped at 4 actions an hour.** Payout, mark-late, payout — that is three. Do not press
the decide button while setting up.

**Before recording:** wallet on Devnet · tab 1 the live app · tab 2 `solscan.io/account/6fQ3yHqhf…`
· tab 3 this file · zoom 100% · bookmarks bar hidden · notifications off.

---

## The silent cut (no narration)

Use this if the video will not have a voiceover. It is not the narrated cut with the audio removed —
without a voice to carry the argument the text has to, so the beats are shorter and the caption track
does the explaining. Target 2:28, exactly the length of [`docs/demo-captions.srt`](demo-captions.srt).

Record generously and trim to the caption boundaries afterwards.

| Roughly | Do | Hold |
|---|---|---|
| 0:00 | the hero, top of page, nothing clicked | 5s |
| 0:05 | one slow scroll down to **A circle that is actually running** | 12s — the four figures do the talking |
| 0:17 | nothing — let the page sit on the figures | 25s |
| 0:42 | click **open this circle ↗**; the circle page loads at its top | 6s, then scroll until the agent panel is in frame |
| 0:48 | press **or ask what it would do, without spending an action** | 10s on the reasoning block |
| 0:58 | press **let the agent read the round and decide** | 8s, until `paid · <signature>` and the vault drops |
| 1:06 | click the signature, land on Solscan, hold | 17s |
| 1:23 | back, press **preview** immediately | 9s on `waits · round 1` |
| 1:32 | you may stop here and start a second clip | — |
| 1:40 | press **preview**, then the **gold** button | 12s, until the counter reads `2/4` |
| 1:52 | the payout-order row that turned `paid`, and the footer totals | 36s |

**Do not film the On-chain events card.** On this deployment it prints *"No events yet"* on a circle
with a dozen transactions — the signature listing comes back empty, so the card is wrong rather than
empty. That is a real defect, it is the first thing to fix after submission, and it is kept out of the
footage rather than dressed up.

**Two editing rules.** Cutting the sixty-second wait with a jump and the caption *"One minute later, the
same button"* is honest — you are cutting time, not changing state, and the round number and vault
balance must be visibly identical either side of the cut. Cutting across the payout itself is not: the
viewer has to see the `paid` line arrive in one continuous shot, because that is the claim the video is
making.

**The captions must be visible, not optional.** Two ways:

1. **Clipchamp** (bundled with Windows 11): New video → import the recording → add **Text** for each cue
   from `demo-captions.srt` → **Export** at 1080p. About ten minutes for sixteen cues.
2. **YouTube only**: upload unlisted, then Studio → *Subtitles* → *Add* → *Upload file* → the `.srt`.
   Fastest, but captions are off by default — if you take this route, the submission text must say
   *"the demo is captioned; enable subtitles"*, because a silent video nobody switched captions on for
   is worse than no video at all.

---

## The cut (narrated)

### 0:00 — 0:15 · The notebook

**On screen:** a stokvel ledger — a paper notebook with names, dates and amounts.
**Voiceover:** "Eleven million South Africans put money into a savings circle every month. The
collecting works. The turn-taking is what breaks: someone collects early and then stops paying, and
the group argues about a notebook."

### 0:15 — 0:28 · Not a crypto idea

**On screen:** four names on a plain background — *chit fund, tanda, arisan, tontine*.
**Voiceover:** "This is a ROSCA — the same financial primitive in every country on earth. India,
Mexico, Indonesia, West Africa. What it has never had is enforcement."

### 0:28 — 0:52 · It is reading the chain

**On screen:** the landing page opens on the headline *A stokvel that cannot be cheated*. Hold it for a
beat, then scroll once to **A circle that is running right now**: a ring with one seat per turn, and three
figures read live from the circle — contribution, who has paid this round, the late fee. The pot sits in
the middle of the ring. Click **open this circle ↗** and the page opens at the circle's own top.

Hold on `3/3 funded`, `Round 1 of 3`, the vault balance, the ring with seat 1 filled gold because that turn
is due now, and scroll until the agent panel with `expires` and `0/4 actions` is in frame. Scroll on to the
event feed and stop on the decoded events. Do not open Solscan yet.
**Voiceover:** "This page is the circle. Every figure is decoded from an account on Solana — the
funding, the vault balance, the payout order, the agent's policy and its remaining budget. There is no
database behind it, so there is nothing that can disagree with the chain."

### 0:52 — 1:05 · The agent reads the round

**On screen:** press **"or ask what it would do, without spending an action"**. The reasoning block
appears: *pays the next member · round 0* — "Round 0 is fully funded — every one of the 3 members has
contributed and the deadline passed 10h ago."
**Voiceover:** "I have not told it what to do. It read the round and worked it out: the round is fully
funded, the deadline has passed, so the honest action is to release it. This call signs nothing. It
costs no action from its budget."

### 1:05 — 1:25 · It pays, and cannot choose who

**On screen:** press **"let the agent read the round and decide"**. It signs. `paid · <signature>`
appears in jade. The vault figure drops, seat 1 of the ring turns jade behind it, the event feed gains the payout.
**Voiceover:** "The agent signed this. It holds its own keypair, it paid the fee itself, and it could
not choose who it paid — the payout instruction takes no destination argument at all. The recipient is
derived inside the program from the rotation, or the transaction fails."

### 1:25 — 1:42 · Nothing to argue with

**On screen:** click the signature, land on Solscan, hold on the transaction and the program's
instruction list. Come back.
**Voiceover:** "One transaction, on a program anyone can read, with an instruction that has no payee
field. The circle's own accounts are the record — which is why next month's argument cannot happen."

### 1:42 — 1:58 · It will not pay early

Press **"or ask what it would do"** *immediately* — the new round's deadline is still a minute away, so
the agent is not yet allowed to do anything but wait.
**On screen:** the block returns `waits · round 1` — "Round 1 is open for another 41s. Nothing is late
and the program rejects a payout before the deadline."
**Voiceover:** "The round has advanced and it will not touch it, because the clock says it is too early.
This is the same agent that just paid — the rule is in the state, not in a schedule."

### 1:58 — 2:22 · The clock changes its answer

Let the countdown reach zero. Press **"or ask what it would do"** again — the same button, the same
circle, a different question's answer.
**On screen:** the block now reads `marks a member late · round 1`, naming a member **whose payout is
still ahead of them**. Then press **"let the agent read the round and decide"** — the chain accepts it,
the event reads the penalty accrued, and the agent's counter ticks to `2/4`.
**Voiceover:** "One minute later, same button, different decision — because the state changed, not the
program. It picks a member whose payout is still ahead of them, so the fee comes out of money they have
not collected yet. Nothing is at risk but their own future payout. No collateral, no credit check, and
defaulting always costs more than paying."

### 2:22 — 2:35 · End card

**On screen:** the ring, then the card: `Imali — your savings circle, on-chain.` Program ID,
repo, live URL.
**Voiceover:** "And every round she does pay builds a credit history no bank would have given her."

---

## Rehearsal, then one continuous take

1. Open the app, confirm `3/3 funded` and `0/4 actions`.
2. Press **preview**. Read the reason out loud. Press preview again — same answer, budget still `0/4`.
   That is the proof it is free.
3. Only now start recording, and follow the cut above.
4. After the payout, do not touch anything until the round-1 countdown passes 60 seconds.

**What not to press:** the payout button more than once, or anything at all while the screen shows
`cap reached for this epoch`.

## Optional inserts, if you have room

| Insert | Where | Why |
|---|---|---|
| `/circles` directory, 3 seconds, no wallet | after 1:25 | proves a circle is something anyone can create and browse, not one hand-made account |
| Create a circle on camera (~20s) | replaces the Solscan hold | the strongest "this is a real app" claim, but the slowest to film: a wallet prompt and a faucet call on screen |
| `GET /api/agent?circle=…` in a browser tab | after 0:52 | the same reasoning as JSON — evidence an automated judge can fetch without a browser |

## Shot list / assets

| Asset | Source |
|---|---|
| Notebook footage | phone camera, 5s, vertical |
| Console, top to event feed | screen recording, desktop |
| Preview reasoning block | screen recording (free — repeatable) |
| Agent payout + signature | screen recording, **one take only** |
| Solscan transaction | screen recording, one hold |
| Wait / refusal block | screen recording (free) |
| Mark-late | screen recording, same session |
| End card | static slide |

## Rules for the cut

- **Cap is 3:00** on the main track. This cut is 2:35, which leaves room if a beat runs long.
- Record **one continuous session**. A payout and a penalty from different circles are harder to
  defend than a slightly rougher take.
- Show Solscan at least once with a real signature. A judge clicks links.
- Show the *refusal*, not just the happy path. It is the only claim in this video that a competitor
  cannot make by pressing a button.
- No music bed louder than the voiceover. No text-only slide longer than 3 seconds.
- If the wallet prompting on camera feels slow, cut the waiting and keep the confirmation. Do not cut
  the fact that a wallet signed.