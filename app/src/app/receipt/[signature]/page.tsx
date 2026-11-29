import Link from "next/link";
import type { ReactNode } from "react";
import { Keypair } from "@solana/web3.js";

import { CLUSTER, MINT_DECIMALS, MINT_SYMBOL, PROGRAM_ID } from "@/lib/config";
import { formatToken, shortAddress } from "@/lib/format";
import { coder, getConnection } from "@/lib/read";

/**
 * A receipt the app can show for itself.
 *
 * Every signature in this app used to open solscan.io, whose transaction view is a
 * client-side app that waits on its own indexer. On devnet it spins indefinitely
 * without ever rendering an error, which makes a receipt look like a rumour at the
 * exact moment someone is checking whether the payout happened. This page reads the
 * same transaction straight from the cluster and decodes it with the IDL the program
 * ships, so the answer arrives in one request and says what it could not read.
 */

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ signature: string }> };

const solscan = (signature: string) =>
  `https://solscan.io/tx/${signature}${CLUSTER === "mainnet-beta" ? "" : `?cluster=${CLUSTER}`}`;

/** The key the policy names, when this deployment holds it. Server-side only. */
const agentKey = (): string | null => {
  const raw = process.env.AGENT_KEYPAIR;
  if (!raw) return null;
  try {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw) as number[])).publicKey.toBase58();
  } catch {
    return null;
  }
};

/** A BN arrives as an object with toString; an enum as its single variant key. */
const show = (value: unknown): string => {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  if (typeof value === "object") {
    const object = value as Record<string, unknown>;
    if (typeof object.toNumber === "function") return String((object as { toString(): string }).toString());
    const keys = Object.keys(object);
    if (keys.length === 1) return keys[0];
    if (typeof object.toBase58 === "function") return (object as { toBase58(): string }).toBase58();
  }
  return String(value);
};

type Response = NonNullable<Awaited<ReturnType<ReturnType<typeof getConnection>["getTransaction"]>>>;

type Receipt = {
  failed: boolean;
  payer: string | null;
  isAgent: boolean;
  instructions: { program: string; name: string | null; args: string[]; accounts: number }[];
  events: { name: string; data: Record<string, string> }[];
  moved: { owner: string; mint: string; amount: string; positive: boolean; decimals: number }[];
};

/**
 * Turns a transaction into the handful of facts a receipt is allowed to assert.
 *
 * Every field is read defensively: a legacy message carries instruction data as
 * base58 text, a v0 message carries bytes, and a token balance can arrive without
 * a parsed amount. Throwing here would produce the framework's blank error page at
 * the exact moment a receipt is being checked, so the caller catches and says so.
 */
function describe(tx: Response): Receipt {
  const message = tx.transaction.message as unknown as {
    accountKeys?: unknown[];
    staticAccountKeys?: unknown[];
    compiledInstructions?: { programIdIndex: number; accounts?: number[]; data?: unknown }[];
    instructions?: { programIdIndex: number; accounts?: number[]; data?: unknown }[];
  };

  const toKey = (key: unknown): string =>
    typeof key === "string" ? key : String((key as { toBase58?: () => string })?.toBase58?.() ?? "");

  const accountKeys = (message.accountKeys ?? message.staticAccountKeys ?? []).map(toKey);
  const payer = accountKeys[0] ?? null;
  const agent = agentKey();
  const raw = message.compiledInstructions ?? message.instructions ?? [];

  const instructions = raw.map((instruction) => {
    const program = accountKeys[instruction.programIdIndex] ?? "unknown";
    let name: string | null = null;
    let args: string[] = [];
    if (program === PROGRAM_ID) {
      try {
        const data = typeof instruction.data === "string" ? instruction.data : "";
        const decoded = data ? coder.instruction.decode(data, "base58") : null;
        name = decoded?.name ?? null;
        args = decoded ? Object.keys(decoded.data ?? {}) : [];
      } catch {
        name = null;
      }
    }
    return { program, name, args, accounts: instruction.accounts?.length ?? 0 };
  });

  const events: Receipt["events"] = [];
  for (const line of tx.meta?.logMessages ?? []) {
    if (!line.startsWith("Program data: ")) continue;
    try {
      const decoded = coder.events.decode(line) as { name: string; data: Record<string, unknown> } | null;
      if (!decoded) continue;
      const data: Record<string, string> = {};
      for (const [field, value] of Object.entries(decoded.data ?? {})) data[field] = show(value);
      events.push({ name: decoded.name, data });
    } catch {
      // Another program's event on the same transaction. Not ours, not an error.
    }
  }

  const before = new Map<number, bigint>();
  for (const balance of tx.meta?.preTokenBalances ?? []) {
    before.set(balance.accountIndex, BigInt(balance.uiTokenAmount?.amount ?? "0"));
  }
  const moved: Receipt["moved"] = [];
  for (const balance of tx.meta?.postTokenBalances ?? []) {
    const delta = BigInt(balance.uiTokenAmount?.amount ?? "0") - (before.get(balance.accountIndex) ?? 0n);
    if (delta === 0n) continue;
    moved.push({
      owner: balance.owner ?? "unknown",
      mint: balance.mint ?? "",
      // Strings, not bigints: a receipt is text, and bigint has no business crossing
      // the server/client boundary just to be printed.
      amount: (delta < 0n ? -delta : delta).toString(),
      positive: delta > 0n,
      decimals: balance.uiTokenAmount?.decimals ?? 0,
    });
  }

  return {
    failed: tx.meta?.err !== null && tx.meta?.err !== undefined,
    payer,
    isAgent: Boolean(payer && agent && payer === agent),
    instructions,
    events,
    moved,
  };
}

/** A transaction signature is 64 bytes, which is 86-88 base58 characters. */
const isSignature = (value: string) => /^[1-9A-HJ-NP-Za-km-z]{86,90}$/.test(value);

export async function generateMetadata({ params }: Props) {
  const { signature } = await params;
  return { title: `Receipt ${shortAddress(signature, 6)} · Imali` };
}

export default async function ReceiptPage({ params }: Props) {
  const { signature } = await params;

  if (!isSignature(signature)) {
    return (
      <Shell signature={signature}>
        <Panel tone="clay" title="Not a signature">
          That string is not a valid base58 public key, so no transaction can have it.
        </Panel>
      </Shell>
    );
  }

  let tx: Awaited<ReturnType<ReturnType<typeof getConnection>["getTransaction"]>> = null;
  let unread = false;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      tx = await getConnection().getTransaction(signature, {
        maxSupportedTransactionVersion: 0,
        commitment: "confirmed",
      });
      unread = false;
      if (tx) break;
    } catch {
      unread = true;
    }
    if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 400));
  }

  if (!tx) {
    return (
      <Shell signature={signature}>
        <Panel
          tone={unread ? "clay" : "gold"}
          title={unread ? "The cluster did not answer" : "Not indexed yet"}
        >
          {unread
            ? "The RPC refused the request, so this receipt is unknown rather than empty. Reload in a moment."
            : "The cluster knows no confirmed transaction with this signature yet. If it was just sent, give it a second and reload."}
        </Panel>
      </Shell>
    );
  }

  let view: Receipt;
  try {
    view = describe(tx);
  } catch (error) {
    return (
      <Shell signature={signature}>
        <Panel tone="clay" title="Could not read this transaction">
          {error instanceof Error ? `${error.name}: ${error.message}` : String(error)}
        </Panel>
      </Shell>
    );
  }

  const { failed: didFail, payer, isAgent, instructions: decodedInstructions, events, moved } = view;

  return (
    <Shell signature={signature}>
      <Panel tone={didFail ? "clay" : "jade"} title={didFail ? "The transaction failed" : "The transaction succeeded"}>
        {didFail
          ? "The cluster accepted it and the program returned an error, so nothing moved."
          : "The cluster accepted it and the program returned success."}
      </Panel>

      <section className="mt-6 grid gap-px overflow-hidden rounded border border-line bg-line sm:grid-cols-2">
        <Fact label="Signed and paid for by" value={payer ? shortAddress(payer, 6) : "—"}>
          {isAgent
            ? "This is the agent the circle's policy names."
            : "The first signature on the transaction."}
        </Fact>
        <Fact label="Slot" value={tx.slot.toLocaleString("en-US")}>
          {tx.blockTime ? new Date(tx.blockTime * 1000).toUTCString() : "No block time recorded."}
        </Fact>
        <Fact label="Fee" value={`${(tx.meta?.fee ?? 0) / 1_000_000_000} SOL`}>
          Charged to the signer above, not to the circle.
        </Fact>
        <Fact label="Cluster" value={CLUSTER}>
          Read live from the RPC when you loaded this page.
        </Fact>
      </section>

      <Section title="Instructions" note={`${decodedInstructions.length} on this transaction`}>
        <ol className="divide-y divide-line">
          {decodedInstructions.map((instruction, index) => (
            <li key={`${instruction.program}-${index}`} className="flex flex-col gap-1 px-4 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-mono text-[0.7rem] text-ink">
                  {instruction.name ?? (instruction.program === PROGRAM_ID ? "undecoded" : "invoke")}
                </span>
                <span className="font-mono text-[0.6rem] text-muted">
                  {instruction.program === PROGRAM_ID ? "imali_circles" : shortAddress(instruction.program, 5)}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 font-mono text-[0.6rem] text-muted">
                <span>{instruction.accounts} accounts</span>
                {instruction.program === PROGRAM_ID ? (
                  <span className={instruction.args.length === 0 ? "text-jade" : "text-ink"}>
                    arguments: {instruction.args.length === 0 ? "none" : instruction.args.join(", ")}
                  </span>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      </Section>

      {events.length > 0 ? (
        <Section title="Events the program emitted" note="decoded with the shipped IDL">
          <ul className="divide-y divide-line">
            {events.map((event, index) => (
              <li key={`${event.name}-${index}`} className="px-4 py-3">
                <p className="font-mono text-[0.7rem] text-gold">{event.name}</p>
                <dl className="mt-1.5 grid gap-x-4 gap-y-1 font-mono text-[0.6rem] text-muted sm:grid-cols-2">
                  {Object.entries(event.data).map(([field, value]) => (
                    <div key={field} className="flex flex-wrap items-baseline gap-2">
                      <dt>{field}</dt>
                      <dd className="tnum break-all text-ink">{value}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="What moved" note={`token balances, ${MINT_SYMBOL}`}>
        {moved.length === 0 ? (
          <p className="px-4 py-3 font-mono text-[0.65rem] text-muted">
            No token balance changed hands on this transaction.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {moved.map((entry, index) => (
              <li key={`${entry.owner}-${index}`} className="flex items-baseline justify-between gap-4 px-4 py-3">
                <span className="font-mono text-[0.65rem] text-muted break-all">{shortAddress(entry.owner, 6)}</span>
                <span className={`tnum font-mono text-[0.7rem] ${entry.positive ? "text-jade" : "text-clay"}`}>
                  {entry.positive ? "+" : "−"}
                  {formatToken(entry.amount, entry.decimals)} {MINT_SYMBOL}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <p className="mt-8 font-mono text-[0.6rem] leading-relaxed text-muted">
        Nothing here came from a database: this page fetched the transaction from the {CLUSTER} RPC and decoded it with
        the program&apos;s own IDL. The same transaction on a public explorer:{" "}
        <a href={solscan(signature)} target="_blank" rel="noreferrer" className="underline underline-offset-2 text-ink">
          solscan.io
        </a>
        .
      </p>
    </Shell>
  );
}

function Shell({ signature, children }: { signature: string; children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-14 sm:py-20">
      <Link href="/" className="font-mono text-[0.62rem] uppercase tracking-[0.22em] text-muted hover:text-ink">
        ← imali
      </Link>
      <h1 className="mt-6 font-display text-3xl leading-tight text-ink">Receipt</h1>
      <p className="mt-2 font-mono text-[0.62rem] break-all text-muted">{signature}</p>
      <div className="mt-8">{children}</div>
    </main>
  );
}

function Panel({ tone, title, children }: { tone: "jade" | "clay" | "gold"; title: string; children: ReactNode }) {
  const border = tone === "jade" ? "border-jade/40 bg-jade/10" : tone === "clay" ? "border-clay/40 bg-clay/10" : "border-gold/40 bg-gold/10";
  const text = tone === "jade" ? "text-jade" : tone === "clay" ? "text-clay" : "text-gold";
  return (
    <div className={`rounded border ${border} px-4 py-3`}>
      <p className={`font-mono text-[0.62rem] uppercase tracking-[0.18em] ${text}`}>{title}</p>
      <p className="mt-1.5 text-[0.8rem] leading-relaxed text-ink">{children}</p>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="mt-6 overflow-hidden rounded border border-line">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-2.5">
        <h2 className="font-mono text-[0.62rem] uppercase tracking-[0.18em] text-ink">{title}</h2>
        <span className="font-mono text-[0.58rem] text-muted">{note}</span>
      </header>
      {children}
    </section>
  );
}

function Fact({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <div className="bg-surface px-4 py-3">
      <p className="font-mono text-[0.58rem] uppercase tracking-[0.16em] text-muted">{label}</p>
      <p className="mt-1 font-mono text-[0.72rem] text-ink break-all">{value}</p>
      <p className="mt-1 text-[0.68rem] leading-relaxed text-muted">{children}</p>
    </div>
  );
}