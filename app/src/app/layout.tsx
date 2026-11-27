import type { Metadata, Viewport } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "Imali — a stokvel that cannot be cheated",
  description:
    "Rotating savings circles on Solana. Your first contribution is your stake, and a late fee is deducted from your own payout — so defaulting always costs more than paying.",
  applicationName: "Imali",
  authors: [{ name: "Phumudzo Manenzhe" }],
  keywords: ["Solana", "ROSCA", "stokvel", "savings circle", "DeFi", "Anchor"],
  openGraph: {
    title: "Imali — a stokvel that cannot be cheated",
    description:
      "Rotating savings circles enforced on-chain: stake at join, permissionless payouts, and a credit record you own.",
    type: "website",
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
