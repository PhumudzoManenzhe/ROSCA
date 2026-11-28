import type { Metadata, Viewport } from "next";

import "./globals.css";

/**
 * metadataBase is what lets a relative Open Graph path resolve to an absolute
 * URL. Without it Next warns at build time and the preview image is dropped.
 */
const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://rosca-git-main-phumudzo-manenzhe.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: "Imali — a stokvel that cannot be cheated",
  description:
    "Rotating savings circles on Solana. Your first contribution is your stake, and a late fee is deducted from your own payout — so defaulting always costs more than paying.",
  applicationName: "Imali",
  authors: [{ name: "Phumudzo Manenzhe" }],
  keywords: ["Solana", "ROSCA", "stokvel", "savings circle", "DeFi", "Anchor"],
  // The ring mark ships in public/, but Next only serves an icon that metadata
  // names (or one placed at src/app/icon.*). Nothing named it, so every tab and
  // bookmark fell back to the browser's blank page glyph.
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    shortcut: ["/icon.svg"],
    apple: [{ url: "/icon.svg" }],
  },
  manifest: "/manifest.webmanifest",
  openGraph: {
    title: "Imali — a stokvel that cannot be cheated",
    description:
      "Rotating savings circles enforced on-chain: stake at join, permissionless payouts, and a credit record you own.",
    siteName: "Imali",
    type: "website",
    url: SITE,
  },
  twitter: {
    card: "summary_large_image",
    title: "Imali — a stokvel that cannot be cheated",
    description:
      "Rotating savings circles enforced on-chain: stake at join, permissionless payouts, and a credit record you own.",
  },
};

export const viewport: Viewport = {
  themeColor: "#070a08",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="grain" aria-hidden />
        <div className="relative z-10 min-h-screen">{children}</div>
      </body>
    </html>
  );
}
