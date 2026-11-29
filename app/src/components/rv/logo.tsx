import { cn } from "@/lib/utils";

/**
 * The ReliefVault mark: a vault door seen face-on, its dial set at the top so
 * it also reads as a lock that is closed until the right hands open it.
 * Two tones from the palette: sage door, ink dial.
 */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8 flex-none", className)} role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      <rect width="32" height="32" rx="9" fill="#8fae95" />
      <rect x="5.5" y="5.5" width="21" height="21" rx="5.5" fill="none" stroke="#15201a" strokeWidth="1.6" opacity=".35" />
      <circle cx="16" cy="16" r="6.2" fill="none" stroke="#15201a" strokeWidth="2" />
      <path d="M16 9.8v2.4M16 19.8v2.4M9.8 16h2.4M19.8 16h2.4" stroke="#15201a" strokeWidth="2" strokeLinecap="round" />
      <circle cx="16" cy="16" r="1.7" fill="#15201a" />
    </svg>
  );
}

export function Logo({ className, tone = "dark" }: { className?: string; tone?: "dark" | "light" }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)} translate="no">
      <LogoMark />
      <span className={cn("text-[16px] font-semibold tracking-[-0.02em]", tone === "light" ? "text-[#f3f6f0]" : "text-[var(--ink)]")}>ReliefVault</span>
    </span>
  );
}
