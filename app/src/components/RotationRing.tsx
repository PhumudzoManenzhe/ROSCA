import type { RoundView } from "@/lib/read";

/**
 * The circle, drawn as a circle.
 *
 * A rotating savings circle is a ring of people taking the pot in turn, and the
 * console used to render exactly that as a row of hairlines. This is the same
 * information as a dial: one seat per turn in payout order, filled jade once
 * that turn has been paid, gold on the turn that is due, empty for the ones
 * still to come, with the pot in the middle because that is what every seat is
 * waiting on.
 *
 * It is a server component with no client JavaScript: the state is already in
 * the snapshot, so the only thing this file adds to the page is markup.
 */

type Props = {
  rounds: RoundView[];
  currentRound: number;
  status: "forming" | "active" | "completed";
  /** Already formatted, e.g. "150.00". */
  pot: string;
  symbol: string;
  /** Rendered width in pixels; the drawing itself is a fixed 200-unit viewBox. */
  size?: number;
  showLegend?: boolean;
};

const CENTRE = 100;
const SEAT_RADIUS = 72;
const ARC_RADIUS = 58;
const SEAT = 9;

/** Degrees measured clockwise from twelve o'clock, which is where seat 1 sits. */
const at = (radius: number, degrees: number) => {
  const radians = ((degrees - 90) * Math.PI) / 180;
  return { x: CENTRE + radius * Math.cos(radians), y: CENTRE + radius * Math.sin(radians) };
};

/** A clockwise arc on the dial, used for the segment behind each seat. */
const segment = (start: number, end: number) => {
  const from = at(ARC_RADIUS, start);
  const to = at(ARC_RADIUS, end);
  const largeArc = end - start > 180 ? 1 : 0;
  return `M ${from.x} ${from.y} A ${ARC_RADIUS} ${ARC_RADIUS} 0 ${largeArc} 1 ${to.x} ${to.y}`;
};

const TONE: Record<RoundView["state"], { arc: string; seatFill: string; seatStroke: string; label: string }> = {
  paid: { arc: "var(--color-jade)", seatFill: "var(--color-jade)", seatStroke: "var(--color-jade)", label: "var(--color-ink)" },
  open: {
    arc: "var(--color-gold-fill)",
    seatFill: "var(--color-gold-fill)",
    seatStroke: "var(--color-gold-fill)",
    label: "var(--color-on-gold)",
  },
  upcoming: { arc: "var(--color-line)", seatFill: "var(--color-surface)", seatStroke: "var(--color-line-2)", label: "var(--color-muted)" },
};

export function RotationRing({ rounds, currentRound, status, pot, symbol, size = 232, showLegend = true }: Props) {
  const span = rounds.length > 0 ? 360 / rounds.length : 360;
  // The gap between segments has to make room for the seat that straddles each
  // boundary, so it scales with the seat count instead of staying a fixed slice.
  const gap = Math.min(9, span * 0.18);

  const seats = rounds.map((round, index) => {
    // Seat 1 sits at twelve o'clock and the ring fills clockwise from there,
    // because "numbered clockwise from the top" is how people read a dial.
    const centre = span * index;
    return {
      round,
      centre: at(SEAT_RADIUS, centre),
      arc:
        rounds.length === 1
          ? segment(8, 352)
          : segment(centre - span / 2 + gap, centre + span / 2 - gap),
      tone: TONE[round.state],
    };
  });

  const paid = rounds.filter((round) => round.state === "paid").length;
  const caption =
    rounds.length === 0
      ? "No turns yet: the circle is still gathering members."
      : status === "completed"
        ? `All ${rounds.length} turns paid.`
        : `${paid} of ${rounds.length} turns paid. Turn ${currentRound + 1} is due.`;

  return (
    <figure className="flex flex-col items-center gap-3">
      <div className="relative" style={{ width: size, height: size }}>
        <svg
          viewBox="0 0 200 200"
          width={size}
          height={size}
          role="img"
          aria-label={caption}
          className="overflow-visible"
        >
          {/* The track: what the dial would look like with nothing decided. */}
          <circle
            cx={CENTRE}
            cy={CENTRE}
            r={ARC_RADIUS}
            fill="none"
            stroke="var(--color-line)"
            strokeWidth={1}
            strokeDasharray="2 4"
            opacity={0.9}
          />

          {/* One arc per turn, so a half-finished circle is legible at a glance. */}
          {seats.map((seat, index) =>
            seat.arc ? (
              <path
                key={`arc-${index}`}
                d={seat.arc}
                fill="none"
                stroke={seat.tone.arc}
                strokeWidth={3.5}
                strokeLinecap="round"
                opacity={seat.round.state === "upcoming" ? 0.55 : 1}
              />
            ) : null
          )}

          {/* Two long arcs on a slow turn, rather than a dotted ring: at 1px the
              dots read as rendering noise, at 1.5px as motion. */}
          <g className="ring-orbit">
            <circle
              cx={CENTRE}
              cy={CENTRE}
              r={SEAT_RADIUS + 13}
              fill="none"
              stroke="var(--color-gold)"
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeDasharray="120 147"
              opacity={0.22}
            />
          </g>

          {seats.map((seat, index) => {
            const isCurrent = seat.round.state === "open";
            return (
              <g key={`seat-${index}`}>
                {isCurrent ? (
                  <circle
                    className="seat-beat"
                    cx={seat.centre.x}
                    cy={seat.centre.y}
                    r={SEAT}
                    fill="var(--color-gold-fill)"
                    opacity={0.3}
                  />
                ) : null}
                <circle
                  cx={seat.centre.x}
                  cy={seat.centre.y}
                  r={SEAT}
                  fill={seat.tone.seatFill}
                  stroke={seat.tone.seatStroke}
                  strokeWidth={1}
                />
                <text
                  x={seat.centre.x}
                  y={seat.centre.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={8}
                  fontFamily="var(--font-mono)"
                  fill={seat.tone.label}
                >
                  {index + 1}
                </text>
              </g>
            );
          })}
        </svg>

        {/* The pot lives in the middle as HTML, so its type matches the page
            exactly instead of inheriting SVG text sizing. */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-0.5 text-center">
          <span className="tnum font-display text-[1.45rem] leading-none">{pot}</span>
          <span className="font-mono text-[0.55rem] uppercase tracking-[0.14em] text-muted">{symbol}</span>
          <span className="mt-1 font-mono text-[0.55rem] uppercase tracking-[0.14em] text-muted">in the pot</span>
        </div>
      </div>

      {showLegend ? (
        <figcaption className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 font-mono text-[0.58rem] uppercase tracking-[0.1em] text-muted">
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-jade" aria-hidden /> paid
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-gold-fill" aria-hidden /> due now
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full border border-line-2" aria-hidden /> waiting
          </span>
        </figcaption>
      ) : null}
    </figure>
  );
}