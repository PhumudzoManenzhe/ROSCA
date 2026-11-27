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

### Devnet test stablecoin

Do not hunt for a devnet USDC faucet. Mint your own — it costs seconds and removes a failure mode
from your demo:

```bash
spl-token create-token --decimals 6          # -> <MINT>
spl-token create-account <MINT>
spl-token mint <MINT> 1000000
```

Put `<MINT>` into `.env.local` and the README.

### Fund the demo wallets

```bash
# one treasury wallet, funded once from Helius/QuickNode
solana transfer <DEMO_WALLET_i> 0.15 --allow-uncontrolled-risky-fund-transfers
```

Six wallets at ~0.15 SOL covers transaction fees and ATA rent for a full demo. Pre-create the
associated token accounts once so nothing fails live:

```bash
spl-token create-account <MINT> --owner <DEMO_WALLET_i>
spl-token mint <MINT> 500 --recipient <DEMO_WALLET_i>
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
- [ ] mint created, funded, documented
- [ ] 6 demo wallets funded, ATAs pre-created
- [ ] Explorer link resolves for the program id
