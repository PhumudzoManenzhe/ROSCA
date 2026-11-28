# Demo video — storyboard and transcript (target 2:40)

Video: `<VIDEO_URL>` · **Not recorded yet.** Every timestamp below is a plan for the cut, not a
record of one. When it is shot it will be a phone browser against the devnet deployment, and this
line gets the URL.

This transcript exists so the submission can be evaluated without watching the video, and so the
video is shot to a script rather than improvised.

**Every beat below must be a real transaction on the cluster shown.** Nothing is mocked, and
nothing is described that the app cannot do. The one thing to watch: the payout beat in step 5
consumes round 1 of the seeded circle, so if the take goes wrong, dispatch the seed workflow with
`circle: 3` — the next free id — and update `NEXT_PUBLIC_DEMO_CIRCLE` before shooting again. The
clip already on devnet is the one to film first.

---

### 0:00 — 0:18 · The notebook

**On screen:** a stokvel ledger — a paper notebook with names, dates and amounts.
**Voiceover:** "Eleven million South Africans put money into a savings circle every month. The
collecting works. The turn-taking is what breaks: someone collects early and then stops paying,
and the group argues about a notebook."

### 0:18 — 0:32 · Not a crypto idea

**On screen:** four names on a plain background — *chit fund, tanda, arisan, tontine*.
**Voiceover:** "This is a ROSCA — the same financial primitive in every country on earth. India,
Mexico, Indonesia, West Africa. What it has never had is enforcement."

### 0:32 — 0:58 · It is reading the chain

**On screen:** the landing page. `3/3 funded`, `Round 1 of 3`, the vault balance, the rotation
strip R1 R2 R3, the agent panel with `expires 5 Dec`. Scroll to the event feed, then tap the
program address in the footer and hold on Explorer showing the executable.
**Voiceover:** "This page is the circle. Every figure is decoded from an account on Solana — the
funding, the vault balance, the payout order, the agent's policy. There is no database behind it,
so there is nothing that can disagree with the chain."

### 0:58 — 1:30 · A circle, started in a browser

**On screen:** tap `start`. The form: *Sunday stokvel*, 50, 3 members, 1 day. Tap **create the
circle**. The wallet prompt, one signature. The app lands on `/circle/<new address>` — an account
that did not exist ninety seconds earlier.
**Voiceover:** "A circle that exists only because someone made it. One signature created the
circle, its vault, and the agent's policy. The vault has no key — the program signs every outflow.
And the payout order is a hash committed before anyone has demonstrated anything."

### 1:30 — 1:55 · Becoming a member

**On screen:** tap **get devnet SOL + test USDC** — a fresh wallet gets `sent 0.05 SOL and test tokens`. Tap
**join**. Wallet prompts, one signature. The seat count goes to 1 of 3 and the new member appears
in the rotation.
**Voiceover:** "Joining stakes the first contribution in the same transaction that creates the
membership. Nobody is ever inside a circle with nothing at risk — that is the entire enforcement
mechanism, and it is one instruction."

### 1:55 — 2:22 · The agent pays, and cannot choose who

**On screen:** back on the seeded circle. Tap **let the agent pay the next member**. The panel
shows `paid · <signature>`; the vault figure drops; R1 turns green; the event feed gains `Round 1
paid`. Tap the signature open on Explorer.
**Voiceover:** "The agent signed this. It holds a keypair, it pays fees, it acts on a timer — and
it could not choose who it paid. The payout instruction takes no destination argument at all. The
recipient is derived inside the program from the rotation, or the transaction fails."

### 2:22 — 2:32 · The fee is not a threat, it is arithmetic

**On screen:** tap **mark an unpaid member late**. The event reads `Late fee accrued · owes 2.50
USDC`, the agent's counter ticks from 1 to 2 of its cap, and the member's row shows what they owe.
**Voiceover:** "A miss is recorded against that member's own future payout — not against the
group's. Defaulting always costs more than paying, and it needs no collateral and no credit check."

### 2:32 — 2:40 · End card

**On screen:** the rotation strip, then the card: `Imali — your savings circle, on-chain.` Program
ID, repo, live URL.
**Voiceover:** "And every round she does pay builds a credit history no bank would have given her."

---

## Shot list / assets

| Asset | Source |
|---|---|
| Notebook footage | phone camera, 5s, vertical |
| Console, top to footer | screen recording, desktop or phone browser |
| Explorer, program account | screen recording, one hold |
| Create circle | screen recording + wallet prompt, same session |
| Faucet + join | screen recording, same session |
| Agent payout | screen recording + Explorer tab for the signature |
| Mark-late | screen recording, same session |

## Rules for the cut

- **Cap is 3:00** on the main track. This cut is 2:40, which leaves room if a beat runs long.
- Record **one continuous session**. A payout and a penalty from different circles are harder to
  defend than a slightly rougher take.
- Show the Explorer at least once with a real signature. A judge clicks links.
- Show the *failure branch* (the penalty), not just the happy path.
- No music bed louder than the voiceover. No text-only slide longer than 3 seconds.
- If the wallet prompting on camera feels slow, cut the waiting and keep the confirmation. Do not
  cut the fact that a wallet signed.
