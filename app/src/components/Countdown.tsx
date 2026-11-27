"use client";

import { useEffect, useState } from "react";

import { formatCountdown } from "@/lib/format";

/**
 * Ticks against a deadline that was read on the server.
 *
 * The first render is deliberately a placeholder: rendering a wall-clock value
 * during hydration would differ from the server's render and React would warn.
 */
export function Countdown({ deadline, className = "" }: { deadline: number; className?: string }) {
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    if (!deadline) return;

    const tick = () => setRemaining(Math.max(0, deadline - Math.floor(Date.now() / 1000)));
    tick();
    const handle = window.setInterval(tick, 1000);
    return () => window.clearInterval(handle);
  }, [deadline]);

  if (!deadline) return <span className={className}>—</span>;

  const due = remaining !== null && remaining <= 0;

  return (
    <span className={`${className} ${due ? "text-gold" : ""}`}>
      {remaining === null ? "--:--" : due ? "due now" : formatCountdown(remaining)}
    </span>
  );
}
