# DEPLOY RUNBOOK

Windows-native Anchor builds are painful, and this machine has **Rust but no Solana CLI or
Anchor on PATH**. The current Agave release publishes only macOS and Linux artefacts — its
latest ships `x86_64-unknown-linux-gnu` and two darwin builds, no Windows one — so there is
nothing to install natively. Use the path below.

> **Do not build inside `OneDrive\Desktop`.** OneDrive sync fights file locks from `cargo` and
> Docker, and the resulting errors look like code bugs. Copy the repo to `C:\imali` (or a WSL
> path like `~/imali`) before building.

---

## Path A — Docker (no longer available)

The `solanalabs/anchor` image this runbook used to pull has been unpublished: Docker Hub returns
`object not found` for the repository, and the `solanalabs` namespace no longer lists an `anchor`
repository at all. There is no tag to fall back to, so this path is gone.

## Path B — WSL2 (the one that works, ~20 minutes to set up)

```powershell
wsl --install -d Ubuntu
```

Then inside Ubuntu:

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"   # Solana CLI
cargo install --git https://github.com/coral-xyz/anchor avm --force
avm install 0.31.1 && avm use 0.31.1     # CLI 0.31.1 installs; Cargo.lock builds anchor-lang 0.31.3
```

---

## Deploy sequence

> **What this repository actually does.** None of the paths below can run on the development
> machine: current Agave publishes no Windows binary, there is no room for a WSL2 distro, and the
> Docker image is gone. The deploy therefore happens in `.github/workflows/program.yml`, in the
> `Deploy to devnet` step, on every push to `main`. That step restores the deployer, funds itself
> from the devnet faucet, deploys the first time, then prints the program and its explorer link.
> After that, pushes leave the deployed program alone: replacing its bytes is an explicit act
> (dispatch the workflow with `upgrade: true`), because an upgrade parks the new bytes in a buffer
> account and needs the rent twice over. The sequence below is the same work by hand, for anyone
> with a toolchain.

> The wallet it uses is `keys/devnet-deployer-keypair.json`, a throwaway created for this purpose.
> It is committed because the pipeline has to run unattended and there is nothing behind it but
> devnet SOL: no real funds, no access to anything else. It is the upgrade authority of the devnet
> program — that is the trade, and it is deliberate, not an oversight.

```bash
solana config set --url devnet
solana address                     # your deployer
solana balance

# faucet: the official one is rate limited (~2 SOL/window, GitHub sign-in required).
# Use Helius or QuickNode if the official faucet is dry:
#   https://faucet.helius.dev  |  https://faucet.quicknode.com/solana/devnet

# anchor derives the id from target/deploy/<name>-keypair.json, and target/ is
# ignored, so put the committed keypair where anchor looks before building
mkdir -p target/deploy && cp keys/imali_circles-keypair.json target/deploy/

anchor build
anchor deploy --provider.cluster devnet
anchor keys list                   # must print 6fQ3yHqhf997pEdVkT2adWQjVnsWBUqsTLrieJ6KfYWk
```

### Program rent math (why the faucet matters)

A program account must be rent-exempt, and the deposit scales with binary size. A trimmed Anchor
program is typically a few SOL; a bloated one can be much worse. Two rules:

1. **Develop against `solana-test-validator`.** Deploy to devnet exactly twice: once tonight
   (the empty scaffold, so a real program id exists early) and once after Gate A.
2. **Do not add dependencies you do not use.** Every crate that lands in the `.so` costs rent.

### The program id is fixed, and it lives in the repository

The id is not discovered at deploy time. `keys/imali_circles-keypair.json` is committed, so
this machine, a fresh clone and the CI runner all build the same address:

```
6fQ3yHqhf997pEdVkT2adWQjVnsWBUqsTLrieJ6KfYWk
```

Anchor derives the id from `target/deploy/imali_circles-keypair.json` and, when that file is
absent, generates a new keypair instead — producing an address that cannot match
`declare_id!`, after which every instruction fails `check_id` at runtime. That is the failure
the CI step "Restore the program keypair" exists to prevent; locally, copy the file in first.

A committed *program* keypair is not a committed upgrade authority. The authority stays the
deployer wallet in `~/.config/solana/id.json`; the program keypair only fixes the address.

If the id is ever rotated, `anchor keys sync` rewrites `declare_id!` and `Anchor.toml`, but ten
files carry it by hand, and the grep below is the check:

- `programs/imali_circles/src/lib.rs`, `Anchor.toml`
- `idl/imali_circles.json` (authored by `anchor build`), and `scripts/synth-idl.mjs`, which checks it
- `.env.example`, `app/.env.example`, `app/src/lib/config.ts`
- `README.md`, `EVALUATION.md`, `submission.json`

After a deploy lands, delete the "declared; see Status" caveat in the README header and the
matching line in `EVALUATION.md` — a deploy is what makes those sentences false.

Grep to prove consistency before submitting:

```bash
grep -r "6fQ3yHqhf" . --exclude-dir=node_modules --exclude-dir=target
```

### Seed the demo circle

The web app has no database, so "demo data" means real accounts. `npm run seed` creates the mint,
three member wallets, the circle, the three joins that fund round 0, the agent policy, and the
commit-reveal that starts the clock — then reads the result back off the chain and prints it.

Run it from CI rather than a laptop, because a laptop on this project cannot reach devnet:

```text
Actions -> seed -> Run workflow          # ~2 minutes, no SBF toolchain involved
```

That workflow is `.github/workflows/seed.yml`, separate from `program` on purpose: seeding needs
node and the committed IDL, not rustc, so a lockfile problem cannot block it, and it is
`workflow_dispatch` only because creating the same circle twice fails on an existing account.
Pass a different `circle_id` to seed a second, independent circle.

The run leaves a `demo-circle-<id>` artifact containing `seed.log`, the member keypairs, and
`.demo/agent.json`. The member keypairs are the secrets that can sign joins and contributions, so
they travel as an artifact into an ignored directory, never as a commit. Import one into Phantom to
sign as a member during the demo. `agent.json` is the key the circle's `AgentPolicy` names: it is
what the deployed app needs as `AGENT_KEYPAIR`, and the only key that can act on that circle. The
workflow generates it per run, funds it with 0.05 SOL so it can pay its own fees, and never writes
it to the log.

One trap, hit once and now guarded: `actions/upload-artifact@v4` **skips every dot-prefixed path by
default**, so `.demo/` did not travel at all on the first successful run and the only copy of the
agent key was discarded with the runner. The step sets `include-hidden-files: true`, and
`if-no-files-found: error` so a repeat is a red step rather than a warning nobody reads.

### Point the app at it

Three variables, and the **type** matters as much as the value:

```bash
NEXT_PUBLIC_DEMO_CIRCLE=7EZ47VyJVxorkZSu336Az4sTeG1QgnfB9C6UV61QMxQq   # Type = Config
AGENT_KEYPAIR='[...]'      # Type = Secret, contents of .demo/agent.json
FAUCET_KEYPAIR='[...]'     # Type = Secret, contents of keys/devnet-deployer-keypair.json
```

- Vercel refuses to save a `NEXT_PUBLIC_*` name as a Secret ("Remove the public framework prefix"),
  and a saved Secret cannot be converted in place because secrets are write-only. Delete and re-add
  it as **Config**.
- `NEXT_PUBLIC_*` values are inlined at **build** time, so set them before the deploy that should
  use them. Editing an env var does not change a deployment that already built.
- `FAUCET_KEYPAIR` is the mint authority, which the seeder sets to the payer — the committed deployer
  key. Without it `/api/faucet` answers 501 and a stranger cannot take a seat.

By hand, the same script is `npm run seed`; `RPC_URL` and `DEMO_CIRCLE_ID` override the defaults.

### Check that the three of them arrived

```bash
curl -s https://<deployment>/api/health | jq
```

`/api/health` answers one question: is this build wired to the cluster, the circle and the agent
key that it was meant to be. It returns the program id, the RPC it is using, the current slot, the
demo circle's status and round, the **public** half of the agent and faucet keys, and a
`healthy` flag that is true only when the cluster answers, the circle reads and the agent key
loaded. A 503 means at least one of those is missing, and the field that is `null` says which.

This exists because the three failures look identical from the UI: a missing
`NEXT_PUBLIC_DEMO_CIRCLE` shows "no circle configured", a stale build shows the previous circle,
and an unreachable RPC shows neither. Here they are three different fields.

### Fund the demo wallets (only if seeding by hand)

The seeder funds its own member wallets from the payer. A manual demo with different wallets needs
the same treatment — about 0.02 SOL each, plus token accounts:

```bash
solana transfer <DEMO_WALLET_i> 0.02 --allow-uncontrolled-risky-fund-transfers
spl-token create-account <MINT> --owner <DEMO_WALLET_i>
spl-token mint <MINT> 200 --recipient <DEMO_WALLET_i>
```

### Publish the IDL

```bash
npm run idl        # copies target/idl + target/types into ./idl and ./types, which ARE committed
```

The committed IDL is the artifact a technical reviewer reads first. Regenerate it after any
change to an instruction signature, or the client and the program will drift.

---

## Pre-deploy checklist

- [ ] `anchor build` clean, no warnings that indicate unused accounts
- [ ] `cargo test -p imali_circles --lib` green — 12 unit tests, no validator needed
- [ ] `anchor test` green — 19 cases
- [ ] `anchor deploy` on devnet, id copied
- [ ] `anchor keys sync` run, then grep for consistency (command above)
- [ ] `npm run idl` committed
- [ ] `/api/health` returns `healthy: true` on the deployment
- [ ] mint created, funded, documented
- [ ] 6 demo wallets funded, ATAs pre-created
- [ ] Explorer link resolves for the program id
