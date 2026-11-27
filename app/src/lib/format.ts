/** Display formatting. No dependencies, safe on the server and the client. */

/** `1200000n` at 6 decimals → `"1.20"`. Integer maths only, so large balances stay exact. */
export function formatToken(
  raw: string | bigint | number,
  decimals: number,
  { maxFrac = 2, minFrac = 2 }: { maxFrac?: number; minFrac?: number } = {}
): string {
  let value: bigint;
  try {
    value = typeof raw === "bigint" ? raw : BigInt(String(raw));
  } catch {
    return "—";
  }

  const negative = value < 0n;
  const abs = negative ? -value : value;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const fraction = abs % base;

  let frac = fraction.toString().padStart(decimals, "0").slice(0, maxFrac);
  while (frac.length > minFrac && frac.endsWith("0")) frac = frac.slice(0, -1);

  const grouped = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${grouped}${frac ? `.${frac}` : ""}`;
}

export function shortAddress(address: string, size = 4): string {
  if (!address || address.length <= size * 2 + 1) return address;
  return `${address.slice(0, size)}…${address.slice(-size)}`;
}

/** Seconds → `mm:ss`, or `h:mm:ss` past an hour. */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

export function formatDuration(seconds: number): string {
  if (seconds % 604800 === 0 && seconds >= 604800) {
    const w = seconds / 604800;
    return w === 1 ? "1 week" : `${w} weeks`;
  }
  if (seconds % 86400 === 0 && seconds >= 86400) {
    const d = seconds / 86400;
    return d === 1 ? "1 day" : `${d} days`;
  }
  if (seconds % 3600 === 0 && seconds >= 3600) {
    const h = seconds / 3600;
    return h === 1 ? "1 hour" : `${h} hours`;
  }
  if (seconds >= 60 && seconds % 60 === 0) {
    const m = seconds / 60;
    return m === 1 ? "1 minute" : `${m} minutes`;
  }
  return `${seconds}s`;
}

/** Unix seconds → `12 Mar`, or `12 Mar 2025` when it is not this year. */
export function formatDate(unixSeconds: number): string {
  if (!unixSeconds) return "—";
  const date = new Date(unixSeconds * 1000);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

export function formatPercent(bps: number): string {
  const pct = bps / 100;
  return `${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;
}
