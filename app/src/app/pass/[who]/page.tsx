import { Suspense } from "react";
import { PassCaption, PassView } from "@/components/mobile/pass-view";
import { PhoneStage } from "@/components/mobile/phone-frame";
import { RECIPIENTS } from "@/lib/parties";

export function generateStaticParams() {
  return RECIPIENTS.map((who) => ({ who }));
}

async function Resolved({ params }: { params: Promise<{ who: string }> }) {
  const { who } = await params;
  return (
    <PhoneStage
      title="Recipient pass"
      lede="What a recipient carries: their voucher balance, a claim button for the open cycle, and a code the vendor scans."
      tips={[
        "Claim the open cycle, then try again: the second claim is rejected on-chain.",
        "Tap the code to show it full screen. Activity has a printable wallet card for people without a smartphone.",
        "Real deployments need key custody and recovery; this demo holds keys on the server.",
      ]}
      label="Recipient pass, running live"
      extra={<PassCaption who={who} />}
    >
      <PassView who={who} />
    </PhoneStage>
  );
}

export default function PassPage(props: { params: Promise<{ who: string }> }) {
  return (
    <Suspense fallback={<p className="mx-auto max-w-[440px] px-4 py-8 text-[14px] text-[var(--ink-soft)]">Reading the programme from devnet…</p>}>
      <Resolved {...props} />
    </Suspense>
  );
}
