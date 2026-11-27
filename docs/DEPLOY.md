# DEPLOY RUNBOOK

Windows-native Anchor builds are painful, and this machine currently has **no Rust, Solana CLI
or Anchor on PATH**. Do not spend the hackathon installing toolchains by hand — use one of the
two paths below.

> **Do not build inside `OneDrive\Desktop`.** OneDrive sync fights file locks from `cargo` and
> Docker, and the resulting errors look like code bugs. Copy the repo to `C:\imali` (or a WSL
> path like `~/imali`) before building.

---

## Path A — Docker (fastest if Docker Desktop is already installed)

```powershell
# from C:\imali  (a copy of the repo, NOT the OneDrive folder)
docker run --rm -it -v "${PWD}:/work" -w /work solanalabs/anchor:0.31.1 bash
```

Inside the container:

```bash
anchor --version          # must match anchor-lang in programs/imali_circles/Cargo.toml
anchor build
anchor test
```

If the tag does not exist, list what is available:

```bash
docker search solanalabs/anchor
docker pull solanalabs/anchor:latest
```

**Deploying from the container** needs your keypair mounted. Generate one once, keep it out of git:

```bash
solana-keygen new --no-bip39-passphrase -o /root/.config/solana/id.json
```

Then mount `C:\Users\<you>\.config\solana` into `/root/.config/solana` on the run command, so the
keypair survives container restarts.

## Path B — WSL2 (better long-term, ~20 minutes to set up)

```powershell
wsl --install -d Ubuntu
```

Then inside Ubuntu:

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"   # Solana CLI
cargo install --git https://github.com/coral-xyz/anchor avm --force
avm install 0.31.1 && avm use 0.31.1
```

---

## Deploy sequence

```bash
solana config set --url devnet
solana address                     # your deployer
solana balance

# faucet: the official one is rate limited (~2 SOL/window, GitHub sign-in required).
# Use Helius or QuickNode if the official faucet is dry:
#   https://faucet.helius.dev  |  https://faucet.quicknode.com/solana/devnet

anchor build
anchor deploy --provider.cluster devnet
anchor keys list                   # copy the program id
```

### Program rent math (why the faucet matters)

A program account must be rent-exempt, and the deposit scales with binary size. A trimmed Anchor
program is typically a few SOL; a bloated one can be much worse. Two rules:

1. **Develop against `solana-test-validator`.** Deploy to devnet exactly twice: once tonight
   (the empty scaffold, so a real program id exists early) and once after Gate A.
2. **Do not add dependencies you do not use.** Every crate that lands in the `.so` costs rent.

### Pin the program id everywhere

`anchor deploy` prints an id. If it differs from `declare_id!`, run:

```bash
anchor keys sync
```

That rewrites `declare_id!` and `Anchor.toml`. Then update **all four** places by hand:

- `programs/imali_circles/src/lib.rs` → `declare_id!(...)`
- `Anchor.toml` → `[programs.devnet]`
- `.env.example` and `.env.local` → `PROGRAM_ID`
- `README.md` header + `EVALUATION.md` § 4 → the `Program ID` line, and delete its
  "declared; not yet deployed" caveat — the deploy is what makes that sentence false

Grep to prove consistency before submitting:

```bash
grep -r "3aFMxPUNZ" . --exclude-dir=node_modules --exclude-dir=target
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
