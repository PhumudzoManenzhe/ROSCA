import { ImageResponse } from "next/og";

/**
 * The card a link renders as.
 *
 * This is the first thing anyone sees when the submission is pasted into the
 * dev3pack dashboard, Discord or a DM, and until now it was a blank grey box.
 * Built with next/og so it costs one prerendered PNG at build time and no
 * runtime work at all.
 */
export const alt = "Imali — a stokvel that cannot be cheated";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#070a08",
          padding: "64px 76px",
          color: "#f4efe6",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 18 }}>
            <span style={{ fontSize: 42, letterSpacing: -1 }}>Imali</span>
            <span style={{ fontSize: 17, letterSpacing: 5, color: "#8d9c94" }}>ROTATING SAVINGS, ENFORCED</span>
          </div>
          <span style={{ fontSize: 17, letterSpacing: 4, color: "#e5b354" }}>DEV3PACK 2026 · DEVNET</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 76, lineHeight: 1.04, letterSpacing: -2 }}>
            <span>A stokvel that</span>
            <span>cannot be cheated.</span>
          </div>
          <div style={{ display: "flex", fontSize: 25, lineHeight: 1.4, color: "#8d9c94", maxWidth: 880 }}>
            Your first contribution is your stake, and a late fee is deducted from your own payout — so defaulting
            always costs more than paying.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid #1f2b25",
            paddingTop: 26,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{ width: 18, height: 18, borderRadius: 9, background: "#e5b354" }} />
            <div style={{ width: 18, height: 18, borderRadius: 9, background: "#46a37f" }} />
            <div style={{ width: 18, height: 18, borderRadius: 9, background: "#8d9c94" }} />
            <span style={{ fontSize: 17, letterSpacing: 3, color: "#8d9c94", marginLeft: 6 }}>
              ONE AT A TIME, IN ORDER
            </span>
          </div>
          <span style={{ fontSize: 19, letterSpacing: 1, color: "#a7b5ad" }}>
            6fQ3yHqhf997pEdVkT2adWQjVnsWBUqsTLrieJ6KfYWk
          </span>
        </div>
      </div>
    ),
    size
  );
}