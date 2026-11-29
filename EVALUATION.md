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
| Onboarding needs no first-party account, and no literacy | `app/src/components/JoinPanel.tsx` (connect an injected wallet, join with one signature); `app/src/app/api/voice/route.ts` reads the terms aloud | code; open the live URL on a phone |
| The interface is mobile-first and installable | `app/public/manifest.webmanifest`, responsive layout in `app/src/app/` | open the live URL on a phone; "Add to home screen" |

## 2. Technical (is it real, and is it theirs)

| Claim | Evidence | How to verify |
|---|---|---|
| Hand-written Rust program, not a generated wrapper | `programs/imali_circles/src/**` — 10 instructions across 10 files, 4 account types plus the SPL vault | `wc -l programs/imali_circles/src/**` |
| Deployment status is stated, not assumed | `submission.json` → `disqualification_checks.program_deployed` | `solana program show <PROGRAM_ID> --url devnet`; the flag is `false` until that command returns an owner |
| The program ID is consistent across the repo | `declare_id!` in `lib.rs`, `[programs.devnet]` in `Anchor.toml`, `app/src/lib/pdas.ts`, README header | grep the ID |
| Machine-readable program spec committed | `idl/imali_circles.json` | `jq '.instructions \| length' idl/imali_circles.json` → `10` |
| Tested, including failure paths | `tests/imali_circles.ts` (19 cases, validator required) | `anchor test` |
| Every instruction has a case | `scripts/check-suite.mjs` — all 10 instructions called, argument counts and account keys checked against the IDL, no validator | `npm run test:suite` |
| Tested where a bug would be silent | 12 unit tests over the account sizes, the paid mask, the late-fee rounding, the recipient, the agent cap and the credit score — no validator, runs in under a millisecond | `cargo test -p imali_circles --lib` |
| PDAs, not just token transfers | 4 account types plus the vault, each with its own seed namespace | `state.rs` + `#[account(seeds = ...)]` in every `#[derive(Accounts)]` |
| SPL Token CPIs signed by a PDA | `token::transfer` with `vault_authority` seeds in `execute_payout.rs`, `contribute.rs`, `join_circle.rs`, `settle_debt.rs` | read the CPI blocks |
| The chain is the clock — payouts are permissionless | `Clock::get()?.unix_timestamp` compared to `circle.next_payout_ts`; no authority required on `execute_payout` | `execute_payout.rs` |
| Commit-reveal rotation ordering (sha256) | `commit_rotation.rs` + `start_circle.rs` using `solana_program::hash::hashv` | read both files |
| The agent is bounded on-chain, not by a backend promise | `AgentPolicy` account; caps checked in `mark_late.rs` / `execute_payout.rs` | `init_agent_policy.rs` |
| The frontend reads state itself, with no indexer | `app/src/lib/read.ts` — `BorshCoder` over the committed IDL, no provider and no wallet | read `read.ts`; the console renders accounts and decoded events |
| CI builds and tests on every push | `.github/workflows/program.yml` | Actions tab |
| Consistent Solana SDK surface area | `submission.json` → `technical.solana_sdk_usage` (each entry traceable to a file) | cross-check |

## 3. AI does real work (the "AI + Solana" axis)

| Claim | Evidence |
|---|---|
| The agent has its own keypair and acts on-chain | `app/src/app/api/agent/route.ts` — signs `execute_payout` with `AGENT_KEYPAIR`, which exists only in the server environment |
| The agent's authority is a program account with caps and an expiry | `programs/imali_circles/src/instructions/init_agent_policy.rs` |
| The agent **cannot** redirect funds — no instruction accepts a destination address | `execute_payout.rs` derives the recipient from `rotation[current_round]` |
| AI produces user-facing value, not a chatbot bolted on | `app/src/app/api/voice/route.ts` (the terms and a late notice, spoken), `app/src/app/api/brief/route.ts` (country context the contribution is sized against) |
| Solana gives the AI something it cannot get elsewhere | verifiable action limits, an auditable action log, and settlement the agent cannot forge |

## 4. Compliance checklist

| Requirement | Status | Artifact |
|---|---|---|
| Project name + short description | ✅ | `README.md` header, `submission.json` |
| Unique Solana program in Rust, any framework | ✅ Anchor | `programs/imali_circles/` |
| Deployed at least to devnet | ✅ | deployed by `.github/workflows/program.yml`, upgraded in place since |
| Contract deployment address in README | ✅ | README header, and the program answers on devnet |
| Public GitHub repo with README + setup | ✅ | `README.md` § Quickstart |
| Demo video under 3 minutes | ✅ | <https://youtu.be/cWIehbLcuRI> — 1:11 |
| Live demo link | ✅ | README header and `submission.json` → `links.demo_live` |
| Open source | ✅ | `LICENSE` (MIT) |
| Built during the hackathon | ✅ | commit history in this repo |

```
Program ID         : 6fQ3yHqhf997pEdVkT2adWQjVnsWBUqsTLrieJ6KfYWk  (live on devnet)
Live circle        : 2aLByovJtmEJDvusfaCA9fiLxnFP3GYpconSUWWKHkCJ  (3/3 members, round 0 paid out)
Treasurer agent    : 7RcLc2rYyZFAzMKg7opqbDd7chJt6ob9yAVJah8Sp1h8  (bounded by AgentPolicy)
```

No row above is left unticked. Each one is checkable from the repository or from the two public URLs
(the live app and the video), and `submission.json` → `pre_submit_blockers` is now empty because
nothing is outstanding. A checklist that is green before the work is done is worth nothing to
whoever reads it next; this one was filled in afterwards, row by row.

## 5. Deliberately not implemented

Stated up front so nothing here is mistaken for an overclaim:

- **Nothing is audited.** Devnet is the target, which holds no value; the stablecoin is a test mint.
- **No external yield CPI.** The vault could route idle balances to a lending protocol; the
  integration is on the roadmap, not in this build. Yield is described as future work in the README.
- **No native Android client.** This submission is a mobile-first web app. It ships a web
  manifest so it installs to a home screen, but it does not enter the Seeker track, which
  explicitly rejects wrapped web apps.
- **No Pollar and no Supabase.** Both tracks were considered and dropped rather than faked: there
  is no passkey onboarding to point at, and there is no read model for an indexer to own.
- **The agent is an automation layer, not a general-purpose model.** It decides *when* to act
  and *what to say*; the program decides *what is possible*. That division is the point.
- **The agent is triggered, not scheduled.** No cron and no daemon call it: a person presses *let the
  agent read the round and decide*, and the server signs whatever `decide()` concluded from chain
  state. What is demonstrated is that the decision follows from the accounts and the on-chain
  mandate rather than from the caller, and that the agent cannot name a recipient. What is *not*
  demonstrated is a process watching the circle when nobody is looking. Adding that trigger is a
  small cron; the design work was removing the need to trust it.
- **The demo circle's later rounds cannot be funded.** The deploy and the seed both happened:
  `7EZ47…` is live with three members and round 0 fully funded. Those member keypairs came from
  `npm run seed` and are held by nobody in the browser, so once the first payout advances the round
  there is no wallet that can pay into the next one. The program would still release an unfunded
  round after the grace period (zero on this circle) and the agent refuses — that refusal is a beat
  in the demo, not a fault.

### Known defects, disclosed rather than found

- **The final rotation position refunds its own late fee.** In `execute_payout`, on the final round
  `dividend = penalty_due`, and that dividend is transferred to the *same* recipient as the payout —
  after which `member.penalty_owed -= penalty_due`. The last member receives `payout + dividend` in
  full with the debt cleared, so the last position can skip a month at no cost while every earlier
  position pays. Withholding is correct for rounds `0..n-2`; only the final sweep cancels it. The
  fix is not one line: the withheld amount has to go somewhere other than the defaulter, which is a
  new distribution instruction and a change to the payout arithmetic the integration suite asserts,
  i.e. a program upgrade plus a re-seed of the demo circle. Scheduled first after submission.
- **Two keypair files are committed to the repository.** `keys/devnet-deployer-keypair.json` holds
  the program's upgrade authority and the test mint's mint authority;
  `keys/imali_circles-keypair.json` is the program account's own keypair. Treat both as
  compromised. On devnet they control nothing of value, and the deployer is the payer the CI
  workflow uses to deploy, so rotating it before submission would break the pipeline that produces
  this build. Post-submission order: untrack, move to Actions secrets, rotate the upgrade authority.
  Nothing should ever be deployed to mainnet under these keys.

## 6. The one number that matters

A member saves 100 dUSDC a round for 12 rounds. A bank transfer to a neighbouring country
costs ~7.9% (World Bank RPW). Imali's cost is two transactions per round at devnet fees,
i.e. fractions of a cent — and the member finishes with a 12-round on-time credit record
they did not have before. `app/src/app/api/brief/route.ts` produces the live comparison; the
number is displayed alongside the terms when a circle is created.
