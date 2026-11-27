# PLAN — Imali

Execution plan for a 2-person, ~34-hour sprint ending **Sun 29 Nov, 07:00 UTC** (09:00 SAST).
Submit target: **Sun 03:00 UTC** (4h buffer).

---

## Objective

Top score on the AI Judge Leaderboard. Field average is **7.9/20**, with technical scores of
**2.7–3.0/10** because most entries are AI-generated frontends with no real program.

**Target: Product 8.5 + Technical 9.0 = 17.5/20.**

> **The one rule:** when the clock runs short, cut features. Never cut evidence.

## Not building (do not reopen)

Seeker / native Android (PWAs are explicitly rejected) · external yield CPI · forfeit auctions ·
DAO governance · tokenized membership · multi-circle aggregation · push notifications ·
Byte game · i18n framework · mainnet deployment.

**Invariants:** one repo, one program, one video (1:55), one live URL.

---

## Phase schedule

| Phase | Window (UTC) | Deliverable | Done when |
|---|---|---|---|
| **P0 Foundation** | Fri 17:00–23:00 | Public repo, MIT LICENSE, README, `submission.json`, `EVALUATION.md`, Anchor workspace, **empty program deployed**, devnet mint, treasury + 6 demo wallets funded, private RPC | Program ID on Explorer; repo public with ≥5 commits |
| *Sleep* | Fri 23:00–04:30 | — | Non-negotiable |
| **P1 Program core** | Sat 04:30–10:30 | All 10 instructions, 5 account types, events, local tests green | `anchor test` passes |
| **⛔ Gate A** | Sat 10:30 | — | see gates |
| **P2 Deploy** | Sat 10:30–13:30 | Failure-path tests, **final deploy**, IDL committed, ID + mint in README, agent policy | Explorer links resolve |
| **P3 Frontend core** | Sat 13:30–18:00 | Circle screen, create, invite link, join, contribute, payout, Explorer links, demo presets | full circle completes in browser |
| **⛔ Gate B** | Sat 18:00 | — | see gates |
| **P4 Agent + sponsors** | Sat 18:00–21:00 | Agent policy path, ElevenLabs voice, Firecrawl country context, activity feed | all three visible in-app |
| **P5 Pollar** | Sat 21:00–23:00 | Social login + sponsored contribution | **⛔ Gate C** |
| **P6 Video** | Sat 23:00–01:00 | 1:55 cut assembled from footage captured all day | uploaded, linked in README |
| **P7 Indexer** | Sun 01:00–02:00 | Anchor events → Supabase | only if A/B/C green |
| **P8 Docs + submit** | Sun 02:00–03:00 | README/EVALUATION/transcript finalized, audit, **submit** | 20-point audit passes |

## Gates

**Gate A — Sat 10:30 UTC.** Program compiles, deploys, and `anchor test` is green.
*Fail:* freeze the instruction set at whatever is tested, deploy it, halve the frontend.
**No new instructions after this gate.**

**Gate B — Sat 18:00 UTC.** Five members join → contributions land → payout fires to the
correct member → Explorer links resolve.
*Fail:* drop Pollar and Firecrawl, keep ElevenLabs, go straight to video.

**Gate C — Sat 23:00 UTC.** Pollar login + one sponsored contribution executes on devnet.
*Pass:* declare the track. *Fail:* remove the tag and the code path from the demo. No extensions.

---

## Ownership

| | Agent A | Agent B |
|---|---|---|
| Owns | Rust program, tests, deploy, agent service | PWA, wallet flows, Supabase, video |
| Builds against | — | committed `idl/imali_circles.json`, not the deploy |
| Hard freeze | Sat 13:30 UTC | Sun 03:00 UTC |

---

## Submission artifacts

| Artifact | Owner | Why |
|---|---|---|
| `README.md` (14 sections) | B | primary scored object |
| `LICENSE` (MIT) | A | "must be open-source" |
| `submission.json` | B | machine-readable manifest |
| `EVALUATION.md` | B | rubric → claim → evidence |
| `docs/DEMO_TRANSCRIPT.md` | B | **the judge cannot watch video** |
| `idl/imali_circles.json` | A | highest-signal technical artifact |
| `tests/imali_circles.ts` | A | + passing output pasted into README |
| `.github/workflows/ci.yml` | A | build + test on push |
| `.env.example` | B | reproducible setup |

---

## Risk register

| Risk | Trigger | Mitigation |
|---|---|---|
| No local Rust/Anchor toolchain | now | build inside Docker (`solanalabs/anchor`) or WSL2 — see `docs/DEPLOY.md` |
| Faucet / program-rent shortfall | anytime | one treasury wallet, develop on `solana-test-validator`, deploy exactly twice |
| Program not green at Gate A | Sat 10:30 | freeze instruction set, ship tested subset |
| Pollar SDK unusable | 2h cap | drop the tag instantly |
| Indexer down during judging | random | app reads chain state directly; Supabase is cache only |
| Demo wallets lack ATA rent | Sat | `init_if_needed` associated accounts, 0.1 SOL per wallet |
| Video unfinished | Sun 01:00 | capture footage continuously; assemble from clips |
| Claimed-but-missing integration | audit | `EVALUATION.md` § 2 checked line by line |

---

## Pre-submit audit (all must pass)

☐ repo public ☐ MIT LICENSE ☐ program ID in README **and** `declare_id!` **and** `Anchor.toml`
☐ mint documented ☐ `idl/` committed ☐ `anchor test` output pasted ☐ ≥8 commits inside the hack
window ☐ README has all 14 sections ☐ `submission.json` valid JSON ☐ `EVALUATION.md` complete
☐ video ≤2:00 and the link plays ☐ transcript committed ☐ live URL works on a phone and a laptop
☐ every declared track has a file path ☐ no claimed integration without code ☐ `.env.example`
present ☐ setup reproduces ☐ Explorer links resolve ☐ **submitted before 03:00 UTC**
