"use client";

import { useCallback, useEffect, useState } from "react";
import type { Transaction } from "@solana/web3.js";

/**
 * The wallet is the login.
 *
 * There is no session, no password and no user record: the address is the identity
 * and the program decides what that address may do. Every screen goes through this
 * module so there is one definition of "connected" rather than one per component.
 */

export type InjectedProvider = {
  publicKey?: { toBase58(): string } | null;
  connect(options?: { onlyIfTrusted?: boolean }): Promise<{ publicKey: { toBase58(): string } }>;
  disconnect?(): Promise<void>;
  signAndSendTransaction(transaction: Transaction): Promise<{ signature: string }>;
};

declare global {
  interface Window {
    solana?: InjectedProvider;
    phantom?: { solana?: InjectedProvider };
  }
}

export const getProvider = (): InjectedProvider | null => {
  if (typeof window === "undefined") return null;
  return window.phantom?.solana ?? window.solana ?? null;
};

export function useWallet() {
  const [address, setAddress] = useState<string | null>(null);
  const [available, setAvailable] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const provider = getProvider();
    setAvailable(provider !== null);
    if (!provider) return;

    // Silent reconnect. `onlyIfTrusted` resolves without prompting when this site
    // was approved before, so a refresh keeps the member recognised instead of
    // dropping them back to "no wallet" with a button to press again.
    provider
      .connect({ onlyIfTrusted: true })
      .then((result) => setAddress(result.publicKey.toBase58()))
      .catch(() => undefined);
  }, []);

  const connect = useCallback(async (): Promise<string | null> => {
    const provider = getProvider();
    if (!provider) {
      setError("No wallet found in this browser. Open this page in Phantom, Solflare or Backpack.");
      return null;
    }
    try {
      const result = await provider.connect();
      const next = result.publicKey.toBase58();
      setAddress(next);
      setError(null);
      return next;
    } catch {
      setError("The wallet declined the connection.");
      return null;
    }
  }, []);

  const disconnect = useCallback(async () => {
    const provider = getProvider();
    try {
      await provider?.disconnect?.();
    } catch {
      // A wallet may refuse to disconnect; forgetting the address is still correct.
    }
    setAddress(null);
  }, []);

  return { address, available, error, connect, disconnect, setError };
}
