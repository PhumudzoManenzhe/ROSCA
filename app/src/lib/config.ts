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
 * Receipts are served by this app, not by an explorer.
 *
 * Solscan's transaction view is a client-side app that waits on its own indexer. On
 * devnet it spins indefinitely without ever rendering an error, which makes a receipt
 * look like a rumour at the exact moment someone is checking whether a payout landed.
 * /receipt/[signature] reads the same transaction from the configured RPC and decodes
 * it with the program's own IDL, then links out to Solscan for the external view.
 *
 * explorer.solana.com is worse still: its only data source is the public devnet RPC,
 * and when that throttles it hangs with no error at all.
 *
 * Address and program links stay on Solscan: those pages render, and an explorer is
 * the right place to check an account this app did not create.
 */
export const explorerAddress = (address: string) => `https://solscan.io/account/${address}${clusterParam}`;
export const explorerTx = (signature: string) => `/receipt/${signature}`;
export const explorerProgram = () => explorerAddress(PROGRAM_ID);
