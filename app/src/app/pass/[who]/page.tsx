import { Suspense } from "react";
import { PassView } from "@/components/mobile/pass-view";
import { RECIPIENTS } from "@/lib/parties";

export function generateStaticParams() {
  return RECIPIENTS.map((who) => ({ who }));
}

async function Resolved({ params }: { params: Promise<{ who: string }> }) {
  const { who } = await params;
  return <PassView who={who} />;
}

export default function PassPage(props: { params: Promise<{ who: string }> }) {
  return (
    <Suspense fallback={<p className="mx-auto max-w-[440px] px-4 py-8 text-[14px] text-[var(--ink-soft)]">Reading the programme from devnet…</p>}>
      <Resolved {...props} />
    </Suspense>
  );
}
