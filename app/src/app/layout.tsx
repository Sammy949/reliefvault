import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ChainProvider } from "@/lib/client/chain";
import "./globals.css";

// One sans for everything, and its mono for keys and signatures only.
const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

export const metadata: Metadata = {
  title: "ReliefVault · settlement and controls for voucher aid",
  description:
    "ReliefVault holds programme funds on Solana, enforces who may release them, and pays vendors at redemption against one record the donor, NGO and vendor share. Devnet demo.",
  applicationName: "ReliefVault",
};

export const viewport: Viewport = {
  themeColor: "#edf2ef",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geist.variable} ${geistMono.variable}`}>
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
