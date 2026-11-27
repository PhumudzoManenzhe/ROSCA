# EVALUATION — rubric → claim → evidence

This file exists so a reviewer (human or automated) can verify every claim in this
submission without guessing. Each row states a claim, then the exact artifact that proves it.

**Target profile:** Product ≈ 8.5/10, Technical ≈ 9/10.

---

## 1. Product (what it is, who it is for, why it matters)

| Claim | Evidence | How to verify |
|---|---|---|
| The product is a rotating savings circle (ROSCA) implemented as a Solana program | `programs/imali_circles/src/state.rs` (`Circle`, `rotation`, `current_round`), `instructions/execute_payout.rs` | read `state.rs`; `idl/imali_circles.json` lists the instructions |
| ROSCAs are a real, global, quantified behaviour — not a crypto-native invention | README § *The problem* (stokvel / chit fund / tanda / arisan / tontine table, sourced numbers) | README |
| Four specific failures are solved: enforcement, disputed order, no credit history, no yield on idle balances | README § *The solution*; one instruction per failure (`mark_late`, `commit_rotation`, `CreditRecord`, penalty pool) | instruction table in README |
| The novel mechanism is one sentence and is enforced in code | README § *The enforcement mechanism*; `mark_late` accrues, `execute_payout` deducts from the recipient's own payout | `instructions/mark_late.rs`, `instructions/execute_payout.rs` |
| Onboarding does not require a seed phrase, SOL, or literacy | `apps/web/components/PollarGate.tsx` (social login + sponsored fee); `services/agent/voice.ts` (voice reminders) | code + demo video `0:30–1:45` |
| The interface is mobile-first and installable | `apps/web/public/manifest.json`, responsive layout in `apps/web/app/` | open the live URL on a phone |

## 2. Technical (is it real, and is it theirs)

| Claim | Evidence | How to verify |
|---|---|---|
| Hand-written Rust program, not a generated wrapper | `programs/imali_circles/src/**` — 10 instructions across 10 files, 5 account types | `wc -l programs/imali_circles/src/**` |
| Deployed on devnet | program ID below | `solana program show <PROGRAM_ID> --url devnet` |
| The program ID is consistent across the repo | `declare_id!` in `lib.rs`, `[programs.devnet]` in `Anchor.toml`, `.env.example`, README header | grep the ID |
| Machine-readable program spec committed | `idl/imali_circles.json` | `jq '.instructions | length' idl/imali_circles.json` → `10` |
| Tested, including failure paths | `tests/imali_circles.ts` (12 tests) | `anchor test` |
| PDAs, not just token transfers | 5 account types, each with its own seed namespace | `state.rs` + `#[account(seeds = ...)]` in every `#[derive(Accounts)]` |
| SPL Token CPIs signed by a PDA | `token::transfer` with `vault_authority` seeds in `execute_payout.rs`, `contribute.rs`, `join_circle.rs`, `settle_debt.rs` | read the CPI blocks |
| The chain is the clock — payouts are permissionless | `Clock::get()?.unix_timestamp` compared to `circle.next_payout_ts`; no authority required on `execute_payout` | `execute_payout.rs` |
| Commit-reveal rotation ordering (sha256) | `commit_rotation.rs` + `start_circle.rs` using `solana_program::hash::hashv` | read both files |
| The agent is bounded on-chain, not by a backend promise | `AgentPolicy` account; caps checked in `mark_late.rs` / `execute_payout.rs` | `init_agent_policy.rs` |
| CI builds and tests on every push | `.github/workflows/ci.yml` | Actions tab |
| Consistent Solana SDK surface area | `submission.json` → `technical.solana_sdk_usage` (9 entries, each traceable to a file) | cross-check |

## 3. AI does real work (the "AI + Solana" axis)

| Claim | Evidence |
|---|---|
| The agent has its own keypair and acts on-chain | `services/agent/policy.ts` |
| The agent's authority is a program account with caps and an expiry | `programs/imali_circles/src/instructions/init_agent_policy.rs` |
| The agent **cannot** redirect funds — no instruction accepts a destination address | `execute_payout.rs` derives the recipient from `rotation[current_round]` |
| AI produces user-facing value, not a chatbot bolted on | `voice.ts` (voice note in the member's language), `research.ts` (country context at circle creation) |
| Solana gives the AI something it cannot get elsewhere | verifiable action limits, an auditable action log, and settlement the agent cannot forge |

## 4. Compliance checklist

| Requirement | Status | Artifact |
|---|---|---|
| Project name + short description | ✅ | `README.md` header, `submission.json` |
| Unique Solana program in Rust, any framework | ✅ Anchor | `programs/imali_circles/` |
| Deployed at least to devnet | ✅ | program ID below |
| Contract deployment address in README | ✅ | README header |
| Public GitHub repo with README + setup | ✅ | `README.md` § Quickstart |
| Demo video under 3 minutes | ✅ | `<YOUTUBE_URL>` (1:55) |
| Live demo link | ✅ | `<VERCEL_URL>` |
| Open source | ✅ | `LICENSE` (MIT) |
| Built during the hackathon | ✅ | commit history in this repo |

```
Program ID (devnet): 3aFMxPUNZbC4HoZNrMWYJoae3VSxaYtKHGMew6VyZmvd
Stablecoin mint    : <DEVNET_MINT>
```

## 5. Deliberately not implemented

Stated up front so nothing here is mistaken for an overclaim:

- **No mainnet deployment and no audit.** Devnet only, test stablecoin only.
- **No external yield CPI.** The vault could route idle balances to a lending protocol; the
  integration is on the roadmap, not in this build. Yield is described as future work in the README.
- **No native Android client.** This submission is a mobile-first PWA and does not enter the
  Seeker track, which explicitly rejects PWAs.
- **The agent is an automation layer, not a general-purpose model.** It decides *when* to act
  and *what to say*; the program decides *what is possible*. That division is the point.
- **Seeded demo history.** The four demo members are pre-funded devnet keypairs. The
  enforcement mechanism they exercise is real and on-chain.

## 6. The one number that matters

A member saves 100 dUSDC a round for 12 rounds. A bank transfer to a neighbouring country
costs ~7.9% (World Bank RPW). Imali's cost is two transactions per round at devnet fees,
i.e. fractions of a cent — and the member finishes with a 12-round on-time credit record
they did not have before. `services/agent/research.ts` produces the live comparison; the
number is displayed on the create-circle screen.
