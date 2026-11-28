import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ReliefVault · voucher aid that settles on Solana",
  description:
    "An NGO runs a USDC aid programme, approved vendors redeem vouchers and are paid in one step, and donor, NGO and vendor all see the same redemption record. Devnet demo.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <head>
        {/* Gambarino (Fontshare, ITF Free Font License) is served from Fontshare's CDN, not bundled. */}
        <link rel="preconnect" href="https://api.fontshare.com" />
        <link rel="stylesheet" href="https://api.fontshare.com/v2/css?f[]=gambarino@400&display=swap" />
      </head>
      <body>{children}</body>
    </html>
  );
}
