"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname } from "next/navigation";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  BellGlyph,
  CodeGlyph,
  CounterGlyph,
  CycleGlyph,
  OpenRecordGlyph,
  PassGlyph,
  PhoneGlyph,
  StampGlyph,
  StubGlyph,
  SwapGlyph,
  VaultGlyph,
} from "@/components/rv/glyphs";
import { Arrow } from "@/components/rv/primitives";
import { LogoMark } from "@/components/rv/logo";
import { useChain } from "@/lib/client/chain";
import { PARTY_INFO, STAFF, type Staff } from "@/lib/parties";
import { TOKEN_SYMBOL } from "@/lib/config";
import { usePendingFor } from "./pending";

type NavItem = { href: string; label: string; icon: typeof VaultGlyph; badge?: "cycles" | "vendors" };

const CONSOLE: NavItem[] = [
  { href: "/", label: "Overview", icon: VaultGlyph },
  { href: "/ledger", label: "Ledger", icon: StubGlyph },
  { href: "/cycles", label: "Cycles", icon: CycleGlyph, badge: "cycles" },
  { href: "/vendors", label: "Vendors", icon: CounterGlyph, badge: "vendors" },
  { href: "/recipients", label: "Recipients", icon: PassGlyph },
  { href: "/audit", label: "Audit log", icon: StampGlyph },
];

const COUNTER: NavItem[] = [
  { href: "/vendor", label: "Vendor app", icon: PhoneGlyph },
  { href: "/pass/amina", label: "Recipient pass", icon: CodeGlyph },
  { href: "/programme", label: "Public page", icon: OpenRecordGlyph },
];

/** Glance's panel glyph: a window with its side panel and an arrow out or in. */
function PanelIcon({ dir }: { dir: "open" | "close" }) {
  return (
    <svg viewBox="0 0 24 24" className="size-[17px]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M9 3v18" />
      <path d={dir === "close" ? "m16 15-3-3 3-3" : "m14 9 3 3-3 3"} />
    </svg>
  );
}

function initials(name: string) {
  return name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2);
}

function roleLine(s: ReturnType<typeof useChain>["state"], who: Staff) {
  if (who === "admin") return "Org admin";
  const st = s?.staff.find((x) => x.party === who);
  if (!st?.role) return "No role";
  return st.active ? st.role : `${st.role}, revoked`;
}

function NavGroup({ label, items, collapsible = false }: { label: string; items: NavItem[]; collapsible?: boolean }) {
  const pathname = usePathname();
  const pending = usePendingFor();
  const here = items.some((n) => {
    const root = n.href.split("/").slice(0, 2).join("/");
    return pathname === root || pathname.startsWith(`${root}/`);
  });
  const [open, setOpen] = useState(false);
  const shown = !collapsible || open || here;
  const list = (
      <SidebarGroupContent>
        <SidebarMenu className="gap-0.5">
          {items.map((n) => {
            const root = n.href.split("/").slice(0, 2).join("/") || "/";
            // Match whole path segments, so /vendor does not light up on /vendors.
            const active = root === "/" ? pathname === "/" : pathname === root || pathname.startsWith(`${root}/`);
            const count = n.badge ? pending[n.badge] : 0;
            return (
              <SidebarMenuItem key={n.href}>
                <SidebarMenuButton
                  asChild
                  isActive={active}
                  tooltip={n.label}
                  className="h-9 rounded-lg text-[14px] text-[var(--sidebar-foreground)] hover:bg-[var(--sidebar-accent)]/70 hover:text-[var(--sidebar-accent-foreground)] data-[active=true]:bg-[var(--sidebar-accent)] data-[active=true]:font-medium data-[active=true]:text-[var(--sidebar-accent-foreground)]"
                >
                  <Link href={n.href} aria-current={active ? "page" : undefined}>
                    <n.icon className="size-4" />
                    <span>{n.label}</span>
                  </Link>
                </SidebarMenuButton>
                {count > 0 && (
                  <SidebarMenuBadge className="rounded-full bg-[#8fae95] px-1.5 text-[11px] font-semibold tabular-nums text-[var(--ink)]" aria-label={`${count} awaiting you`}>
                    {count}
                  </SidebarMenuBadge>
                )}
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
  );
  if (!collapsible) {
    return (
      <SidebarGroup>
        <SidebarGroupLabel className="text-[11px] font-medium tracking-[0.04em] text-[var(--sidebar-foreground)]/55">{label}</SidebarGroupLabel>
        {list}
      </SidebarGroup>
    );
  }
  return (
    <SidebarGroup>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={shown}
        disabled={here}
        className="flex h-8 w-full items-center justify-between rounded-lg px-2 text-[11px] font-medium tracking-[0.04em] text-[var(--sidebar-foreground)]/55 outline-none hover:text-[var(--sidebar-foreground)] focus-visible:ring-2 focus-visible:ring-[var(--sidebar-ring)] disabled:cursor-default group-data-[collapsible=icon]:hidden"
      >
        {label}
        <svg viewBox="0 0 16 16" className={`size-3.5 transition-transform duration-150 ${shown ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4.5 6.5 8 10l3.5-3.5" />
        </svg>
      </button>
      {/* In the icon rail the group is always shown, so its icons stay reachable. */}
      <div className={shown ? "" : "hidden group-data-[collapsible=icon]:block"}>{list}</div>
    </SidebarGroup>
  );
}

export function AppSidebar() {
  const { state, actor, setActor } = useChain();
  const pending = usePendingFor();
  const waiting = pending.cycles + pending.vendors;
  const { state: open, toggleSidebar } = useSidebar();

  return (
    <Sidebar collapsible="icon" className="border-r-0">
      <SidebarHeader className="px-3 pt-4 pb-3 group-data-[collapsible=icon]:px-2 group-data-[collapsible=icon]:pt-3">
        {open === "expanded" ? (
          // Open: the brand on the left, a quiet hide control on the right (glance).
          <div className="flex items-center justify-between gap-2">
            <Link
              href="/"
              translate="no"
              aria-label="ReliefVault overview"
              className="flex min-w-0 items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[var(--sidebar-ring)]"
            >
              <LogoMark />
              <span className="min-w-0">
                <span className="block text-[16px] leading-tight font-semibold text-[#f3f6f0]">ReliefVault</span>
                <span className="block text-[12px] leading-tight text-[var(--sidebar-foreground)]/60">Voucher aid on Solana</span>
              </span>
            </Link>
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Hide sidebar"
              title="Hide sidebar (Ctrl B)"
              className="grid size-7 flex-none place-items-center rounded-lg text-[var(--sidebar-foreground)]/60 outline-none transition-colors hover:bg-[var(--sidebar-accent)] hover:text-[#f3f6f0] focus-visible:ring-2 focus-visible:ring-[var(--sidebar-ring)]"
            >
              <PanelIcon dir="close" />
            </button>
          </div>
        ) : (
          // Collapsed: the mark sits where the brand was, and on hover or focus
          // becomes the control it really is (glance).
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label="Show sidebar"
            title="Show sidebar (Ctrl B)"
            className="group/open mx-auto grid size-9 place-items-center rounded-[9px] text-[var(--sidebar-foreground)] outline-none transition-colors hover:bg-[var(--sidebar-accent)] focus-visible:bg-[var(--sidebar-accent)] focus-visible:ring-2 focus-visible:ring-[var(--sidebar-ring)]"
          >
            <LogoMark className="size-[26px] group-hover/open:hidden group-focus-visible/open:hidden" />
            <span className="hidden group-hover/open:block group-focus-visible/open:block">
              <PanelIcon dir="open" />
            </span>
          </button>
        )}
      </SidebarHeader>

      <SidebarContent className="px-1 group-data-[collapsible=icon]:px-0">
        <NavGroup label="Console" items={CONSOLE} />
        <div aria-hidden="true" className="mx-auto hidden h-px w-5 rounded-full bg-[var(--sidebar-border)] group-data-[collapsible=icon]:block" />
        <NavGroup label="At the counter" items={COUNTER} collapsible />
      </SidebarContent>

      <SidebarFooter className="gap-2 px-3 pb-4 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:px-2">
        {open === "expanded" && (
          <div className="rounded-xl bg-[linear-gradient(160deg,#2e5a44,#1d3a2c)] p-3.5 text-[12px] leading-snug text-[#e6efe2]">
            <p className="font-medium text-[#f3f6f0]">Devnet demo</p>
            <p className="mt-1 text-[#e6efe2]/80">Test {TOKEN_SYMBOL}. Keys held by this server; fees sponsored.</p>
            <Link
              href="/vendor"
              className="mt-3 flex h-9 items-center justify-between rounded-full bg-[#f3f6f0] pr-1.5 pl-3.5 text-[13px] font-medium text-[var(--ink)] transition-colors hover:bg-white"
            >
              Open vendor app
              <span className="grid size-6 place-items-center rounded-full bg-[var(--ink)] text-[#f3f6f0]">
                <Arrow />
              </span>
            </Link>
          </div>
        )}

        <div className="flex items-stretch gap-2 group-data-[collapsible=icon]:justify-center">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl bg-[var(--sidebar-accent)]/60 px-2.5 py-2 text-left outline-none transition-colors hover:bg-[var(--sidebar-accent)] focus-visible:ring-2 focus-visible:ring-[var(--sidebar-ring)] group-data-[collapsible=icon]:size-9 group-data-[collapsible=icon]:flex-none group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:p-0">
                <span className="grid size-8 flex-none place-items-center rounded-full bg-[#8fae95] text-[12px] font-semibold text-[var(--ink)]">{initials(PARTY_INFO[actor].name)}</span>
                <span className="grid min-w-0 flex-1 leading-tight group-data-[collapsible=icon]:hidden">
                  <span className="truncate text-[13px] font-medium text-[#f3f6f0]">{PARTY_INFO[actor].name}</span>
                  <span className="truncate text-[12px] text-[var(--sidebar-foreground)]/70">{roleLine(state, actor)}</span>
                </span>
                <SwapGlyph className="size-4 flex-none text-[var(--sidebar-foreground)]/60 group-data-[collapsible=icon]:hidden" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="w-72">
              <DropdownMenuLabel className="text-[12px] font-normal text-[var(--ink-soft)]">
                Each person signs with their own key.
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                {STAFF.map((s) => (
                  <DropdownMenuItem key={s} onSelect={() => setActor(s)} className="gap-3 py-2" aria-checked={actor === s} role="menuitemradio">
                    <span className="grid size-7 flex-none place-items-center rounded-full bg-[var(--paper-deep)] text-[11px] font-semibold">{initials(PARTY_INFO[s].name)}</span>
                    <span className="grid min-w-0 leading-tight">
                      <span className="font-medium">{PARTY_INFO[s].name}</span>
                      <span className="text-[12px] text-[var(--ink-soft)]">{roleLine(state, s)}</span>
                    </span>
                    {actor === s && <span className="ml-auto text-[12px] text-[var(--forest)]">Signing</span>}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          <Link
            href={pending.cycles ? "/cycles" : pending.vendors ? "/vendors" : "/"}
            aria-label={waiting ? `${waiting} approvals waiting on you` : "Nothing waiting on you"}
            className="relative grid w-11 flex-none place-items-center rounded-xl bg-[var(--sidebar-accent)]/60 text-[var(--sidebar-foreground)] outline-none transition-colors hover:bg-[var(--sidebar-accent)] focus-visible:ring-2 focus-visible:ring-[var(--sidebar-ring)] group-data-[collapsible=icon]:hidden"
          >
            <BellGlyph className="size-[18px]" />
            {waiting > 0 && (
              <span className="absolute top-2 right-2 grid size-4 place-items-center rounded-full bg-[#8fae95] text-[10px] font-bold tabular-nums text-[var(--ink)]">{waiting}</span>
            )}
          </Link>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
