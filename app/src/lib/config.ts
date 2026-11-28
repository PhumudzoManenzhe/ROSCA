/**
 * Deployment configuration. Strings only — this module is imported by client
 * components, so it must not pull in `@solana/web3.js`.
 */

export const PROGRAM_ID = process.env.NEXT_PUBLIC_PROGRAM_ID ?? "6fQ3yHqhf997pEdVkT2adWQjVnsWBUqsTLrieJ6KfYWk";

export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? "https://api.devnet.solana.com";

export const CLUSTER = (process.env.NEXT_PUBLIC_CLUSTER ?? "devnet") as "devnet" | "mainnet-beta" | "localnet";

/**
 * The circle the landing page opens. Seeded by `scripts/seed-demo.mjs`.
 * When this is empty the app still runs; it explains what to seed instead of
 * pretending to have data.
 */
export const DEMO_CIRCLE = (process.env.NEXT_PUBLIC_DEMO_CIRCLE ?? "").trim();

export const MINT_SYMBOL = process.env.NEXT_PUBLIC_MINT_SYMBOL ?? "USDC";
export const MINT_DECIMALS = Number(process.env.NEXT_PUBLIC_MINT_DECIMALS ?? 6);

/** Country whose context the Firecrawl brief is written for. */
export const DEMO_COUNTRY = process.env.NEXT_PUBLIC_DEMO_COUNTRY ?? "South Africa";

export const REPO_URL = "https://github.com/PhumudzoManenzhe/ROSCA";

const clusterParam = CLUSTER === "mainnet-beta" ? "" : `?cluster=${CLUSTER}`;

/**
 * Solscan, not explorer.solana.com.
 *
 * The official explorer is a heavy single-page app whose only data source is the
 * public devnet RPC, and when that RPC throttles it spins without ever showing an
 * error - which it did, repeatedly, on the machine that built this. Solscan runs
 * its own indexer, so a receipt opens the first time it is clicked.
 */
export const explorerAddress = (address: string) => `https://solscan.io/account/${address}${clusterParam}`;
export const explorerTx = (signature: string) => `https://solscan.io/tx/${signature}${clusterParam}`;
export const explorerProgram = () => explorerAddress(PROGRAM_ID);
