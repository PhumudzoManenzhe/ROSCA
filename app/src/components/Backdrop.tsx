/**
 * The page's ground.
 *
 * Three layers, in order: a warm wash falling from the top-left, the product's
 * own shape — concentric rings — drawn many times larger than the viewport so
 * only a few arcs are ever clipped into view at the bottom-right, and the grain
 * that sits on top of both (rendered separately in the layout).
 *
 * The rings are deliberately off-centre and oversized: a small tidy graphic in
 * the middle of the page would be an illustration, and this is a ground. Its
 * job is that a screenshot of the app has warmth in it, not another thing to
 * read. Nothing here carries meaning, so nothing here is announced.
 */
export function Backdrop() {
  return (
    <div className="backdrop" aria-hidden>
      <div className="backdrop-wash" />
      <svg className="backdrop-rings" viewBox="0 0 1000 1000" aria-hidden focusable="false">
        {/**
          Sixty ticks, long every fifth, sitting outside the dashed ring: the
          bezel of a dial. It is the one detail that makes the corner look
          engraved on purpose rather than a circle left lying about, and at 10
          percent it never asks to be looked at.
        */}
        {Array.from({ length: 60 }, (_, index) => {
          const radians = ((index * 6 - 90) * Math.PI) / 180;
          const long = index % 5 === 0;
          const inner = 404;
          const outer = inner + (long ? 15 : 7);
          return (
            <line
              key={`tick-${index}`}
              x1={500 + inner * Math.cos(radians)}
              y1={500 + inner * Math.sin(radians)}
              x2={500 + outer * Math.cos(radians)}
              y2={500 + outer * Math.sin(radians)}
              stroke="var(--color-gold)"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
              opacity={long ? 0.16 : 0.09}
            />
          );
        })}

        {/*
          Three radii, three weights: a solid inner ring, a dashed middle one
          that echoes the dial's seats, and a barely-there outer one. Strokes are
          non-scaling so they stay 1px whether the ring is 34rem or 78rem wide.
        */}
        <circle
          cx="500"
          cy="500"
          r="286"
          fill="none"
          stroke="var(--color-gold)"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
          opacity="0.18"
        />
        <circle
          cx="500"
          cy="500"
          r="382"
          fill="none"
          stroke="var(--color-gold)"
          strokeWidth="1"
          strokeDasharray="2 11"
          vectorEffect="non-scaling-stroke"
          opacity="0.15"
        />
        <circle
          cx="500"
          cy="500"
          r="468"
          fill="none"
          stroke="var(--color-gold)"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
          opacity="0.08"
        />
      </svg>
    </div>
  );
}