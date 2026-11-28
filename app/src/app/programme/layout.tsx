import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Programme · ReliefVault",
  description: "Public totals for the programme: funded, issued, redeemed, refunded. No personal data.",
};

export default function ProgrammeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
