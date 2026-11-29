"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Logo } from "@/components/rv/logo";

/** iPhone 15-class screen in points, drawn at real size and scaled to fit (after GrowALE's PhoneFrame). */
const SCREEN = { w: 393, h: 852 };
const BEZEL = 12;
const EDGE = 3;
const DEVICE = { w: SCREEN.w + 2 * (BEZEL + EDGE), h: SCREEN.h + 2 * (BEZEL + EDGE) };

function useDeviceScale(reserveY: number) {
  const [scale, setScale] = useState(0.8);
  useEffect(() => {
    const fit = () => setScale(Math.min(0.9, (window.innerHeight - reserveY) / DEVICE.h));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [reserveY]);
  return Math.max(scale, 0.5);
}

/** Status bar marks drawn like iOS: cell signal, Wi-Fi, battery. */
function StatusIcons() {
  return (
    <span className="flex items-center gap-[5px] text-[var(--ink)]">
      <svg width="18" height="11" viewBox="0 0 18 11" fill="currentColor"><rect x="0" y="7" width="3" height="4" rx="0.8" /><rect x="5" y="5" width="3" height="6" rx="0.8" /><rect x="10" y="2.5" width="3" height="8.5" rx="0.8" /><rect x="15" y="0" width="3" height="11" rx="0.8" /></svg>
      <svg width="16" height="11" viewBox="0 0 16 11" fill="currentColor"><path d="M8 2.3c2.3 0 4.4.9 6 2.4l1.1-1.2A10.2 10.2 0 0 0 8 .7 10.2 10.2 0 0 0 .9 3.5L2 4.7a8.6 8.6 0 0 1 6-2.4Z" /><path d="M8 5.4c1.4 0 2.6.5 3.6 1.4l1.1-1.2A7 7 0 0 0 8 3.8a7 7 0 0 0-4.7 1.8l1.1 1.2c1-.9 2.2-1.4 3.6-1.4Z" /><path d="M8 8.4c.6 0 1.1.2 1.5.6L8 10.7 6.5 9c.4-.4.9-.6 1.5-.6Z" /></svg>
      <svg width="27" height="12" viewBox="0 0 27 12" fill="none"><rect x="0.5" y="0.5" width="23" height="11" rx="3.5" stroke="currentColor" opacity="0.4" /><rect x="2" y="2" width="20" height="8" rx="2" fill="currentColor" /><path d="M25 4v4c.8-.3 1.3-1.1 1.3-2S25.8 4.3 25 4Z" fill="currentColor" opacity="0.45" /></svg>
    </span>
  );
}

/**
 * A live iPhone: metal edge, bezel, side buttons, Dynamic Island, status bar
 * and home indicator, with the real app running inside at a true phone width.
 */
export function PhoneFrame({ children, label }: { children: ReactNode; label: string }) {
  const scale = useDeviceScale(96);
  const button = "absolute w-[4px] bg-[#3a3a3c] max-md:hidden";
  return (
    <div style={{ width: DEVICE.w * scale, height: DEVICE.h * scale }} className="flex-none max-md:contents">
      <div className="relative origin-top-left max-md:contents" style={{ width: DEVICE.w, height: DEVICE.h, transform: `scale(${scale})` }}>
        <span aria-hidden className={`${button} -left-[3px] top-[150px] h-[34px] rounded-l-[2px]`} />
        <span aria-hidden className={`${button} -left-[3px] top-[212px] h-[64px] rounded-l-[2px]`} />
        <span aria-hidden className={`${button} -left-[3px] top-[290px] h-[64px] rounded-l-[2px]`} />
        <span aria-hidden className={`${button} -right-[3px] top-[240px] h-[100px] rounded-r-[2px]`} />
        <div
          className="size-full rounded-[70px] shadow-[0_2px_8px_rgba(0,0,0,0.2),0_30px_60px_-30px_rgba(15,29,24,0.45)] max-md:contents"
          style={{ padding: EDGE, background: "linear-gradient(150deg, #6b6b70 0%, #2c2c2f 28%, #1c1c1e 55%, #3f3f43 82%, #6a6a6e 100%)" }}
        >
          <div className="size-full rounded-[67px] bg-black max-md:contents" style={{ padding: BEZEL }}>
            <div className="relative size-full overflow-hidden rounded-[55px] bg-[var(--paper)] max-md:contents">
              <div aria-hidden className="absolute inset-x-0 top-0 z-10 flex h-[54px] max-md:hidden items-center justify-between bg-[var(--paper)] pt-[6px] pr-[34px] pl-[48px]">
                <span className="text-[17px] font-semibold tracking-[-0.02em] text-[var(--ink)]">9:41</span>
                <StatusIcons />
              </div>
              <span aria-hidden className="absolute top-[11px] left-1/2 z-20 h-[37px] w-[126px] -translate-x-1/2 rounded-full bg-black max-md:hidden" />
              {/* The app itself, live: it scrolls between the status bar and the home indicator. */}
              <div role="region" aria-label={label} className="phone-screen absolute inset-x-0 top-[54px] bottom-0 overflow-x-hidden overflow-y-auto [scrollbar-width:none] max-md:static max-md:overflow-visible">
                {children}
              </div>
              <span aria-hidden className="pointer-events-none absolute bottom-[8px] max-md:hidden left-1/2 z-20 h-[5px] w-[140px] -translate-x-1/2 rounded-full bg-[var(--ink)]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Desktop: a short caption beside the live phone. Phones: just the app,
 * full screen, because a phone drawn inside a phone helps nobody.
 */
export function PhoneStage({
  title,
  lede,
  tips,
  label,
  extra,
  children,
}: {
  title: string;
  lede: string;
  tips: string[];
  label: string;
  /** Desktop-only demo controls under the tips (e.g. the counter switch). */
  extra?: ReactNode;
  children: ReactNode;
}) {
  // One tree at every size: on phones the stage and the device dissolve (CSS
  // display: contents), so the app runs full screen with no flash or remount.
  return (
    <div className="min-h-dvh bg-[var(--paper)]">
      <div className="mx-auto flex min-h-dvh max-w-[1100px] items-center justify-center gap-16 px-10 py-12 max-md:block max-md:min-h-0 max-md:p-0">
        <aside className="w-[340px] flex-none max-md:hidden">
          <Link href="/" className="inline-block rounded-lg" aria-label="Back to the console">
            <Logo />
          </Link>
          <h1 className="mt-10 text-[22px] leading-tight font-semibold tracking-[-0.01em]">{title}</h1>
          <p className="mt-2 text-[14px] leading-relaxed text-[var(--ink-soft)]">{lede}</p>
          <ul className="mt-6 space-y-3">
            {tips.map((t) => (
              <li key={t} className="flex gap-3 text-[13px] leading-relaxed text-[var(--ink-soft)]">
                <span aria-hidden className="mt-[7px] size-1.5 flex-none rounded-full bg-[var(--forest)]" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
          {extra}
          <Link href="/" className="mt-8 inline-flex h-9 items-center rounded-xl bg-[var(--sheet)] px-3.5 text-[13px] font-medium text-[var(--ink)] transition-colors hover:bg-white">
            Back to the console
          </Link>
        </aside>
        <PhoneFrame label={label}>{children}</PhoneFrame>
      </div>
    </div>
  );
}
