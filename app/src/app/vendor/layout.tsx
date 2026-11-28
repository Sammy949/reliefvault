import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Vendor · ReliefVault",
  description: "Counter screen for approved vendors: scan a pass, take a voucher payment, see payouts.",
};

export default function VendorLayout({ children }: { children: React.ReactNode }) {
  return children;
}
