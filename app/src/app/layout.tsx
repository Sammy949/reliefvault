import type { Metadata, Viewport } from "next";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ChainProvider } from "@/lib/client/chain";
import "./globals.css";

export const metadata: Metadata = {
  title: "ReliefVault · settlement and controls for voucher aid",
  description:
    "ReliefVault holds programme funds on Solana, enforces who may release them, and pays vendors at redemption against one record the donor, NGO and vendor share. Devnet demo.",
  applicationName: "ReliefVault",
};

export const viewport: Viewport = {
  themeColor: "#e7ede3",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <head>
        {/* Gambarino (Fontshare, ITF Free Font License) is served from Fontshare's CDN, not bundled. */}
        <link rel="preconnect" href="https://api.fontshare.com" />
        <link rel="stylesheet" href="https://api.fontshare.com/v2/css?f[]=gambarino@400&display=swap" />
      </head>
      <body>
        <ChainProvider>
          <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
        </ChainProvider>
        <Toaster
          position="bottom-right"
          toastOptions={{
            classNames: {
              success: "[&_[data-title]]:text-[var(--forest)]",
              error: "[&_[data-title]]:text-[var(--brick)]",
              description: "!text-[var(--ink-soft)]",
              actionButton: "!bg-[var(--ink)] !text-[var(--sheet)]",
            },
          }}
        />
      </body>
    </html>
  );
}
