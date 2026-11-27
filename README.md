# Imali — your savings circle, on-chain

**Imali turns rotating savings circles into a Solana program.** Contributions, payout order and late-payment enforcement all live in a hand-written Rust program, so a group of people who have never met can save together without trusting a treasurer, and every member walks away with a portable on-chain credit record.

```
Program ID          : 6fQ3yHqhf997pEdVkT2adWQjVnsWBUqsTLrieJ6KfYWk   (deployed on devnet)
Stablecoin mint     : created per deployment by `npm run seed`
Live demo (web)     : <VERCEL_URL>         <!-- replace after first deploy -->
Demo video          : <YOUTUBE_URL>        <!-- replace before submitting -->
IDL                 : ./idl/imali_circles.json
```

> **Status:** on devnet. The program is live at
> [6fQ3y…KfYWk](https://explorer.solana.com/address/6fQ3yHqhf997pEdVkT2adWQjVnsWBUqsTLrieJ6KfYWk?cluster=devnet),
> built and deployed by `.github/workflows/program.yml` on pushes to `main`. The nineteen-case
> integration suite runs against a local validator on that same run (19 passing, 0 failing); the
> twelve unit tests need only rustc, and the thirteenth reported is Anchor's own `test_id`. Still
> missing, and claimed nowhere: the seeded demo circle the web app reads, the live demo URL and the
> video. `submission.json` carries the flags that describe this, and they are the single source of
> truth — not this paragraph.

---

## Contents

- [The problem](#the-problem)
- [The solution](#the-solution)
- [The enforcement mechanism](#the-enforcement-mechanism-one-sentence)
- [Why Solana](#why-solana)
- [Architecture](#architecture)
- [On-chain design](#on-chain-design)
- [Quickstart](#quickstart)
- [Testing](#testing)
- [Track integrations](#track-integrations)
- [Demo](#demo)
- [Repo layout](#repo-layout)
- [Security notes](#security-notes)
- [Roadmap](#roadmap)

---

## The problem

A **stokvel** is a rotating savings and credit association (ROSCA): *n* people each contribute a fixed amount every period, and each period one member takes the whole pot, until everyone has had a turn. It is the oldest financial product on earth and it is still the most widely used one in the world's informal economies.

| Region | Local name | Scale |
|---|---|---|
| South Africa | stokvel | ~810,000 circles, ~11M members, ~R50bn/yr (FinScope SA) |
| India | chit fund | among the largest formalised ROSCA markets globally |
| Mexico / LatAm | tanda | household-level credit access, mostly unbanked |
| Indonesia | arisan | tens of millions of participants |
| West Africa | tontine / susu | the primary savings vehicle outside banking |

Meanwhile roughly **1.3 billion adults remain unbanked** (World Bank Global Findex), and sending money across a border still costs an average of **~7.9% in Sub-Saharan Africa** against a global average near 6.3% (World Bank Remittance Prices Worldwide).

All of that money moves the same way it did fifty years ago: **cash, a notebook, and a WhatsApp group.** That produces four failures that no amount of goodwill fixes:

1. **Enforcement is social, so it fails.** One member stops paying and the rotation stalls. The group either absorbs the loss or dissolves. There is no collateral, no contract and no recourse — the only mechanism is shame.
2. **The order is disputed, and treasurers are trusted absolutely.** Who gets paid first is decided verbally. Treasurers physically hold the pot. When someone disappears with it, there is nothing to recover and nobody to appeal to.
3. **Faithful savers build no credit history.** A member who pays on time for five years still has no credit file and cannot borrow a cent from a bank.
4. **The pot earns nothing.** Between rounds the money sits in a shoebox while inflation eats it.

These are not edge cases. They are the defining features of the system that most of the world saves inside.

## The solution

Imali is the on-chain state machine for a ROSCA, plus an autonomous treasurer agent that enforces the rules and a credit record that members keep forever.

- **The vault is a PDA.** Nobody holds the pot. Contributions go into a program-owned token account whose only possible outflow is the deterministic rotation payout.
- **Payout order is committed before the circle starts.** The creator publishes `sha256(order ‖ salt)`. When the circle starts the salt is revealed and the on-chain program verifies the hash. The creator cannot reshuffle the queue after seeing who is reliable.
- **Late members pay out of their own payout.** This is the core mechanism — see below.
- **Every member earns a soulbound credit record** (`CreditRecord`) that accumulates rounds paid, on-time streaks and completed circles across every circle they join. It is not a receipt in a notebook; it is a verifiable credit history.
- **A bounded agent does the unpaid labour.** Treasurers chase people on WhatsApp for free. Imali's agent sends a voice note in the member's own language, marks the late payment on-chain, and executes the payout on schedule — with on-chain caps on every action it takes.

The product surface is a mobile-first web client that ships a web manifest, so it can be added to a
home screen — it is a web app, not a wrapped native one. Onboarding connects the browser's injected
wallet directly, with no adapter package, so a member needs SOL for fees and the circle's token.
There is **no** social login, **no** sponsored fee and **no** fiat ramp: the Pollar passkey path is
the obvious next integration and is deliberately not claimed here. `submission.json` records it as
`not_claimed_reason`.

## The enforcement mechanism (one sentence)

> **Your first contribution is your stake, and your late fee is deducted from your own future payout — so defaulting always costs more than paying.**

That single rule removes the need for collateral, credit checks or a trusted treasurer. It is implemented in `mark_late` (penalty accrual) and `execute_payout` (deduction), and it is the reason this protocol works for members with no bank account and no savings.

## Why Solana

The rules here are enforced at a frequency and granularity that does not work anywhere else:

- **Sub-cent fees make a weekly R200 contribution economic.** A circle that pays rent on every contribution and every payout is not a viable product on a chain that costs $2/tx.
- **The chain is the clock.** Round deadlines come from the `Clock` sysvar, not from a cron job run by the operator. `execute_payout` is permissionless precisely because the program — not a server — decides when the round is over.
- **Composability.** The vault is a standard SPL token account, so idle-round balances and accumulated penalties can be routed into yield later without changing the contribution path.
- **The credit record is portable.** A `CreditRecord` PDA owned by a program can be read by any lending protocol. This is the piece that turns an informal savings history into something a lender can price.

## Architecture

```
┌──────────────────────────────────────────────────────────────┐
│  Next.js web client (mobile-first, installable)              │
│  · injected wallet provider (no adapter package)             │
│  · server-built transactions, signed in the browser          │
└───────────────┬──────────────────────────────────────────────┘
                │ Anchor client (IDL-driven)
┌───────────────▼──────────────────────────────────────────────┐
│  imali_circles program (Rust / Anchor)                       │
│                                                              │
│  Circle ──── Member ──── Vault (SPL token account, PDA-owned) │
│     │           │                                            │
│     └── CreditRecord (soulbound, per wallet)                 │
│     └── AgentPolicy  (caps what the agent can do, on-chain)  │
└───────────────┬──────────────────────────────────────────────┘
                │ events
┌───────────────▼──────────────┐   ┌──────────────────────────┐
│  Supabase (not built)        │   │  Agent service (Node)    │
│  events would land here;     │   │  · own keypair + policy  │
│  the app decodes chain       │   │  · ElevenLabs voice note │
│  state directly, so no       │   │  · Firecrawl country     │
│  cache can go stale          │   │    context research      │
└──────────────────────────────┘   └──────────────────────────┘
```

**Design rule:** Supabase is a cache, never the source of truth. If the indexer is down, every screen still renders from chain state.

## On-chain design

### Accounts

| Account | Seeds | Purpose |
|---|---|---|
| `Circle` | `["circle", creator, circle_id_le]` | Config, rotation order, round state, penalty pool |
| `Member` | `["member", circle, owner]` | Per-member round bitmap, penalties, debt |
| `Vault` | SPL token account, authority = `["vault", circle]` | Holds every contribution until the payout |
| `CreditRecord` | `["credit", owner]` | Soulbound, cross-circle savings history |
| `AgentPolicy` | `["policy", circle]` | Agent pubkey, action caps, allowed actions |

`Member.paid_mask` is a bitmap of which rounds a member has paid — double-payment rejection is a bitwise test, not a list scan.

### Instructions

| Instruction | Signer | What it does |
|---|---|---|
| `create_circle` | anyone | Creates `Circle` + vault PDA, validates parameters |
| `join_circle` | member | Creates `Member`, **deposits the round-0 contribution as stake** |
| `commit_rotation` | creator | Publishes `sha256(order ‖ salt)` while forming |
| `start_circle` | creator | Reveals salt, verifies commitment, activates the circle |
| `contribute` | member | Pays the current round into the vault |
| `mark_late` | creator or agent | Accrues the penalty against a member's own future payout |
| `execute_payout` | **permissionless** | Pays `rotation[current_round]`; deducts accrued penalty |
| `settle_debt` | member | Clears a penalty that was accrued after that member was paid |
| `init_agent_policy` | creator | Registers the agent key and its on-chain caps |
| `close_circle` | creator | Closes the vault after completion, reclaims rent |

### Why the agent cannot steal

There is **no instruction in this program that accepts a destination address**. `execute_payout` derives its recipient from `circle.rotation[circle.current_round]`. The agent's key can only *trigger* deterministic actions, and `AgentPolicy` caps how many times per epoch and when the authorisation expires. The agent is bounded on-chain, not by a backend promise.

## Quickstart

Requires: Rust, Solana CLI, Anchor 0.31, Node 20+.

```bash
git clone <YOUR_REPO_URL> imali && cd imali
npm install
```

```bash
# 1. build the program
anchor build

# 2. point the local config at devnet
solana config set --url devnet
solana-keygen new --no-bip39-passphrase   # only if you have no keypair
solana airdrop 2                          # repeat, or use the Helius/QuickNode faucet

# 3. deploy
anchor deploy --provider.cluster devnet

# 4. sync the program id into declare_id!, Anchor.toml and the app
anchor keys sync

# 5. publish the IDL for the app + judges
npm run idl

# 6. tests (local validator)
anchor test
```

One thing here looks like a bug and is not. `idl/imali_circles.json` names fields in
`snake_case` (`member_count`), because that is what `anchor build` emits — the IDL mirrors the
Rust. Anchor's `Program` namespace camel-cases it for you, which is why the tests read
`state.memberCount`. `app/src/lib/read.ts` deliberately bypasses `Program` and drives
`BorshCoder` directly, so it must use the raw `snake_case` names. Converting either side would
break it.

Then run the app against a real circle:

```bash
cd app && npm install && cd ..
npm run seed        # creates a mint, 3 funded members, a circle; funds round 0; starts it
npm --prefix app run dev
```

`npm run seed` prints the circle address and the `NEXT_PUBLIC_DEMO_CIRCLE=…` line to paste into
`app/.env.local`. It needs a funded payer keypair (`ANCHOR_WALLET`, or `~/.config/solana/id.json`).

The app reads its configuration from `app/.env.example`:

| Variable | Required | What it does |
|---|---|---|
| `NEXT_PUBLIC_PROGRAM_ID` | yes | the deployed program |
| `NEXT_PUBLIC_RPC_URL` | yes | cluster endpoint |
| `NEXT_PUBLIC_DEMO_CIRCLE` | yes for the console | the circle the landing page opens |
| `AGENT_KEYPAIR` | for the agent | server-only secret-key array; without it `/api/agent` answers 501 |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` | no | spoken terms; without them the UI uses the device voice |
| `FIRECRAWL_API_KEY` | no | live country research; without it a committed brief is served |

Every one of those integrations degrades in place. There is no state where a button silently does
nothing.

## Testing

Two layers, because they fail differently.

### The mechanism, with no validator

```bash
cargo test -p imali_circles --lib
```

Twelve tests that need only `rustc` — no validator, no SBF toolchain, no network —
finishing in under a millisecond. They cover the arithmetic where a bug is silent
rather than loud: an account sized four bytes short, a fee rounded the wrong way,
a payout landing on the member after the one the round names. This is the layer CI
gates on, and the output below is a real run:

```text
running 13 tests
test credit::tests::a_circle_completed_is_worth_a_hundred ... ok
test credit::tests::a_miss_costs_more_than_an_on_time_round_earns ... ok
test credit::tests::a_wallet_with_no_history_scores_zero ... ok
test credit::tests::an_on_time_round_is_worth_the_streak_plus_the_round ... ok
test credit::tests::the_score_is_clamped_at_both_ends ... ok
test instructions::start_circle::tests::reordering_the_queue_changes_the_commitment ... ok
test instructions::start_circle::tests::the_digest_is_sha256_over_the_keys_then_the_salt ... ok
test state::tests::account_sizes_are_what_anchor_actually_writes ... ok
test state::tests::an_agent_is_bounded_by_its_policy ... ok
test state::tests::the_late_fee_is_a_basis_point_share_rounded_down ... ok
test state::tests::the_paid_mask_answers_for_every_round_exactly_once ... ok
test state::tests::the_recipient_is_whoever_the_round_points_at_and_nobody_after ... ok
test test_id ... ok

test result: ok. 13 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

The thirteenth is Anchor's own `test_id`, which checks the declared program id.

### The suite, checked without running it

```bash
npm run test:suite
```

`scripts/check-suite.mjs` reads `tests/imali_circles.ts` and the committed IDL and agrees
that all ten instructions are called, each with the right number of arguments and the right
account keys. It cannot know whether the program behaves — that is the next layer's job — but
it runs in a second, and it catches the mistakes that would otherwise be found twenty minutes
into a CI build.

### The lockfile, checked against the SBF compiler

```bash
npm run test:toolchain
```

`scripts/check-sbf-editions.mjs` reads `Cargo.lock` with `--locked` and fails if any crate in it
needs an edition, or a rustc, newer than the SBF toolchain's own compiler. That ceiling matters
because the toolchain is not the Rust on your PATH: it ships its own, and at the time of writing
that is 1.84, which cannot parse a manifest declaring `edition = "2024"`. The build then stops
before compiling a line of our code, with an error that names a crate you have never heard of.

Nothing here asks for such a crate. They arrive through caret requirements buried inside
anchor's tree — `blake3` under `solana-program`, `toml_edit` under `borsh-derive`, `zeroize`
under `solana-zk-sdk`, `ahash` under `borsh` — and each of those resolves to its newest release,
several of which have since opted into edition 2024. `Cargo.lock` holds the newest versions that
still build; this check fails in a second if a `cargo update` moves them.

### The whole lifecycle, against a validator

```bash
anchor test
```

`tests/imali_circles.ts`, nineteen cases. This layer starts a validator, deploys the
program and drives real transactions through it, so it is the one that exercises
the CPI into SPL Token, the PDA signatures and the `Clock` deadlines against the
actual runtime rather than against my reading of it:

| # | Case |
|---|---|
| 1 | creates a circle with a program-owned vault |
| 2 | rejects a period below the floor and a late fee above the cap |
| 3 | stakes the round-0 contribution at join |
| 4 | rejects joining a circle that has already started |
| 5 | rejects a rotation reveal that does not match the commitment |
| 6 | rejects starting without a commitment |
| 7 | starts with the revealed order and opens the round clock |
| 8 | rejects a second contribution for the same round |
| 9 | rejects a payout before the round deadline |
| 10 | rejects a payout to anyone but `rotation[current_round]` |
| 11 | pays the rotation in order, permissionlessly, with no destination argument |
| 12 | rejects a second payout to the same member |
| 13 | accrues a late fee and refuses to mark the same round twice |
| 14 | deducts the accrued penalty from the defaulter's own payout |
| 15 | registers an agent policy and enforces the per-epoch action cap |
| 16 | rejects an agent signer that does not match the policy |
| 17 | builds a portable on-chain credit history from contributions |
| 18 | turns a late fee into collectable debt once the payout is spent |
| 19 | closes a completed circle and hands the rent back |

This suite needs a Solana validator and the Anchor CLI, so its output is not
reproduced here: it has not been run in the development environment yet. The
command above produces it, and CI runs it on every push.

## Track integrations

Every integration below has a path, and every path exists. Nothing is claimed that is not in the
code.

| Track | Integration | Where | What it actually does |
|---|---|---|---|
| **Solana / Best App Overall** | Rust program, 10 instructions, 4 account types, PDAs, SPL CPIs, `Clock` sysvar, `sha256` commitment | `programs/imali_circles/src/` | The entire product |
| **Best DeFi** | Program-owned vault, penalty pool, soulbound credit record | `execute_payout.rs`, `state.rs` | Value moves only along a program-determined path |
| **Best Agentic App** | Agent keypair gated on-chain by `AgentPolicy`; the server that drives it | `instructions/init_agent_policy.rs`, `app/src/app/api/agent/route.ts` | An autonomous treasurer that provably cannot choose who it pays |
| **ElevenLabs** | Spoken terms for a member who cannot read the screen | `app/src/app/api/voice/route.ts` | `eleven_multilingual_v2`; falls back to the device voice when absent |
| **Firecrawl** | Country context — inflation, remittance corridors, local ROSCA practice | `app/src/app/api/brief/route.ts`, `app/src/lib/context.ts` | Live research at query time; seven committed briefs as the fallback |

**Deliberately not claimed.** Pollar and Supabase tracks were considered and dropped rather than
faked. Onboarding uses an injected wallet directly, so there is no Pollar passkey flow to point at.
And the console reads accounts and decoded events straight from the cluster — there is no read model
for an indexer to own, which is the property this design is actually selling. Claiming either
without the code would be worse than not entering.

## Demo

- **Video:** `<YOUTUBE_URL>`
- **Transcript with timestamps:** [`docs/DEMO_TRANSCRIPT.md`](docs/DEMO_TRANSCRIPT.md)
- **Live app:** `<VERCEL_URL>`

Demo path: `npm run seed` creates a three-member circle and funds round 0 → the console shows the
round as fully funded with the deadline counting down → the agent cranks the payout, and the
recipient is whatever the rotation says, not whatever the caller chose → one member is marked late,
their penalty accrues against their own future payout → the credit record updates. Every number on
screen is decoded from an account or an event.

## Repo layout

```
.
├── programs/imali_circles/     # the Solana program (Rust)
│   └── src/
│       ├── lib.rs              # entrypoint + instruction dispatch
│       ├── state.rs            # Circle, Member, CreditRecord, AgentPolicy
│       ├── constants.rs        # seeds, limits, exact account sizes
│       ├── errors.rs           # 30 custom error codes
│       ├── events.rs           # emitted events (the console's history feed)
│       ├── credit.rs           # credit-record scoring
│       └── instructions/       # one file per instruction
├── tests/imali_circles.ts      # Anchor test suite (happy + failure paths)
├── idl/imali_circles.json      # committed IDL (machine-readable program spec)
├── scripts/
│   ├── synth-idl.mjs           # checks the IDL against the source + account sizes
│   ├── publish-idl.mjs         # copies `anchor build` output into idl/ and types/
│   └── seed-demo.mjs           # seeds a running circle on a live cluster
├── app/                        # Next.js 15 web client
│   └── src/
│       ├── app/                # landing page, circle console, API routes
│       ├── components/         # console, join/agent/assist panels
│       └── lib/                # PDA derivation, account decoding, formatting
├── .github/workflows/          # fmt, clippy, build, IDL drift check, tests
├── docs/                       # transcript, deploy runbook
├── EVALUATION.md               # rubric → claim → evidence
└── submission.json             # machine-readable project manifest
```

## Security notes

- No instruction accepts an arbitrary destination address; all outflows are derived from `rotation[current_round]`.
- All arithmetic on balances uses checked math; overflow returns `MathOverflow`.
- The vault authority is a PDA with no other signer, so only the program can move vault funds.
- `mark_late` is idempotent per round (`last_marked_round`), preventing penalty spam.
- Rotation order is commitment-verified, so the creator cannot reorder members post-hoc.
- **Not audited, and not deployed.** This is a hackathon build intended for devnet; it must not hold real value anywhere.

## Roadmap

1. **First** — deploy to devnet: one program, one test mint, manual close.
2. **Next** — idle-round vault balances routed to a lending protocol via CPI; the penalty pool becomes a member dividend.
3. **Then** — `CreditRecord` exposed as a read-only lending oracle so external protocols can underwrite members.
4. **Later** — circle templates per region, multi-mint support, Seeker-native client on the dApp Store.

## Team

Two-person team. Program, tests and agent: *<you>*. Web client, integrations and demo: *<partner>*.

## License

MIT — see [LICENSE](LICENSE).
