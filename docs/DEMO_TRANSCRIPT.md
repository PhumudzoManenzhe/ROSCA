# Demo video — storyboard and transcript (target 2:20)

Video: `<YOUTUBE_URL>` · **Not recorded yet.** Every timestamp below is a plan for the cut, not a
record of one. When it is shot it will be a phone browser against a deployed cluster, and this
line gets the URL.

This transcript exists so the submission can be evaluated without watching the video, and so the
video is shot to a script rather than improvised.

**Every beat below must be a real transaction on the cluster shown.** Nothing here may be mocked, and
nothing is described that the app cannot do. The circle is created by `npm run seed` because this
build has no create-circle form — filming one would mean filming something that does not exist.

---

### 0:00 — 0:16 · The notebook

**On screen:** a stokvel ledger — a paper notebook with names, dates and amounts.
**Voiceover:** "Eleven million South Africans put money into a savings circle every month. The
collecting works. The turn-taking is what breaks: someone collects early and then stops paying,
and the group argues about a notebook."

### 0:16 — 0:30 · Not a crypto idea

**On screen:** four names on a plain background — *chit fund, tanda, arisan, tontine*.
**Voiceover:** "This is a ROSCA — the same financial primitive in every country on earth. India,
Mexico, Indonesia, West Africa. What it has never had is enforcement."

### 0:30 — 0:55 · A circle, created by a script that prints what it did

**On screen:** a terminal running `npm run seed`. Output scrolls: mint created, circle address,
three joins, commitment published, "circle is running".
**Voiceover:** "Three members, fifty dollars each, sixty-second rounds. The script created the
mint, funded three wallets, and joined them. Joining *is* the first contribution — nobody is ever
inside this circle with nothing at risk. Then it published a hash of the payout order and revealed
it. That order is now fixed, and nobody can see it in advance."

### 0:55 — 1:10 · Read from the chain, not from a database

**On screen:** cut to the console. Status pill reads *Running*. Contribution, *3/3 funded*, the
vault balance, the countdown, and the rotation strip R1 R2 R3.
**Voiceover:** "Every number on this screen is decoded from a Circle account and from program
events. There is no indexer and no database between you and the chain — scrub the page and it
re-reads the accounts."

### 1:10 — 1:30 · The payout fires itself

**On screen:** the countdown reaches zero. Tap **let the agent pay the next member**. The panel
shows `paid · <signature>`. The vault figure drops, R1 turns green, and the event feed gains a
`Round 1 paid` row. The signature is tapped open on Explorer.
**Voiceover:** "The round ends and the program pays the next member. The agent signed this
transaction — and it could not choose who it paid. The payout instruction takes no destination
argument at all. The recipient is `rotation[current_round]`, derived inside the program."

### 1:30 — 1:55 · Enforcement

**On screen:** the next round opens, nobody contributes, the deadline passes. Tap **mark an
unpaid member late**. The event feed gains `Late fee accrued · owes 2.50 USDC`, the agent's
counter ticks from 1 to 2 of its cap, and the member's row shows the amount owed.
**Voiceover:** "The agent marks an unpaid member late — and it can only do it after the deadline,
only once per round, and only for a member who has not paid. The fee is not taken now. It is
owed against that member's own payout."

### 1:55 — 2:12 · The part that matters

**On screen:** tap **let the agent pay the next member** again. The same member is the recipient.
The event reads `Round 2 paid · 2.50 withheld`, and the amount that landed is the pot minus the
fee.
**Voiceover:** "She collects this round — and the late fee comes out of it. Defaulting always
costs more than paying. That is the whole protocol, and it needs no collateral and no credit
check."

### 2:12 — 2:20 · End card

**On screen:** the credit line on her row, then the card: `Imali — your savings circle, on-chain.`
Program ID, repo, live URL.
**Voiceover:** "And every round she does pay builds a credit history no bank would have given her."

---

## Shot list / assets

| Asset | Source |
|---|---|
| Notebook footage | phone camera, 5s, vertical |
| `npm run seed` output | terminal recording of the real run, captured after the deploy |
| Console + countdown | screen recording, phone browser |
| Agent payout | screen recording + Explorer tab |
| Mark-late | screen recording, same session |
| Penalised payout | screen recording, same session |

## Rules for the cut

- **Cap is 3:00** on the main track. This cut is 2:20, which leaves room if a beat runs long.
- Record **one continuous session** where possible. A payout and a penalty from different circles
  are harder to defend than a slightly rougher take.
- Show the Explorer at least once with a real signature. A judge clicks links.
- Show the *failure branch* (the penalty), not just the happy path.
- No music bed louder than the voiceover. No text-only slide longer than 3 seconds.
