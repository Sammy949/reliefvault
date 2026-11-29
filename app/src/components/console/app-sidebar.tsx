"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CodeGlyph, CounterGlyph, CycleGlyph, OpenRecordGlyph, PassGlyph, PhoneGlyph, StampGlyph, StubGlyph, SwapGlyph, VaultGlyph } from "@/components/rv/glyphs";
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
import { useChain } from "@/lib/client/chain";
import { PARTY_INFO, STAFF, type Staff } from "@/lib/parties";
import { usePendingFor } from "./pending";

const NAV = [
  { href: "/", label: "Overview", icon: VaultGlyph },
  { href: "/ledger", label: "Ledger", icon: StubGlyph },
  { href: "/cycles", label: "Cycles", icon: CycleGlyph, badge: "cycles" as const },
  { href: "/vendors", label: "Vendors", icon: CounterGlyph, badge: "vendors" as const },
  { href: "/recipients", label: "Recipients", icon: PassGlyph },
  { href: "/audit", label: "Audit log", icon: StampGlyph },
];

const SURFACES = [
  { href: "/vendor", label: "Vendor app", icon: PhoneGlyph },
  { href: "/pass/amina", label: "Recipient pass", icon: CodeGlyph },
  { href: "/programme", label: "Public page", icon: OpenRecordGlyph },
];

function initials(name: string) {
  return name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2);
}

function roleLine(s: ReturnType<typeof useChain>["state"], who: Staff) {
  if (who === "admin") return "Org admin · assigns roles";
  const st = s?.staff.find((x) => x.party === who);
  if (!st?.role) return "No role";
  return st.active ? st.role : `${st.role} · revoked`;
}

export function AppSidebar() {
  const pathname = usePathname();
  const { state, actor, setActor } = useChain();
  const pending = usePendingFor();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="px-3 pt-4 pb-2">
        <Link href="/" translate="no" className="flex items-baseline gap-2 rounded-md px-1 outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] group-data-[collapsible=icon]:justify-center">
          <span className="font-display text-[26px] leading-none text-[var(--ink)] group-data-[collapsible=icon]:hidden">ReliefVault</span>
          <span className="hidden font-display text-[22px] leading-none group-data-[collapsible=icon]:inline" aria-hidden>
            R
          </span>
        </Link>
        <p className="px-1 text-[12px] leading-snug text-[var(--ink-soft)] group-data-[collapsible=icon]:hidden">
          Settlement and controls for voucher aid. <span className="font-medium text-[var(--ink)]">Devnet.</span>
        </p>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Console</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV.map((n) => {
                const active = n.href === "/" ? pathname === "/" : pathname.startsWith(n.href);
                const count = n.badge ? pending[n.badge] : 0;
                return (
                  <SidebarMenuItem key={n.href}>
                    <SidebarMenuButton asChild isActive={active} tooltip={n.label}>
                      <Link href={n.href} aria-current={active ? "page" : undefined}>
                        <n.icon />
                        <span>{n.label}</span>
                      </Link>
                    </SidebarMenuButton>
                    {count > 0 && (
                      <SidebarMenuBadge className="tabular-nums text-[var(--forest)]" aria-label={`${count} awaiting you`}>
                        {count}
                      </SidebarMenuBadge>
                    )}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Other surfaces</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {SURFACES.map((n) => (
                <SidebarMenuItem key={n.href}>
                  <SidebarMenuButton asChild tooltip={n.label}>
                    <Link href={n.href}>
                      <n.icon />
                      <span>{n.label}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="pb-3">
        <p className="px-2 text-[11.5px] text-[var(--ink-soft)] group-data-[collapsible=icon]:hidden">Acting as</p>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg" className="bg-[var(--sheet)] data-[state=open]:bg-sidebar-accent" tooltip={`Acting as ${PARTY_INFO[actor].name}`}>
                  <span className="grid size-8 flex-none place-items-center rounded-md bg-[var(--ink)] text-[12px] font-semibold text-[var(--sheet)]">
                    {initials(PARTY_INFO[actor].name)}
                  </span>
                  <span className="grid min-w-0 flex-1 text-left leading-tight">
                    <span className="truncate font-semibold">{PARTY_INFO[actor].name}</span>
                    <span className="truncate text-[12px] text-[var(--ink-soft)]">{roleLine(state, actor)}</span>
                  </span>
                  <SwapGlyph className="ml-auto size-4 text-[var(--ink-soft)]" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" className="w-72">
                <DropdownMenuLabel className="text-[12px] font-normal text-[var(--ink-soft)]">
                  Each person signs with their own key. The program checks the role; the console only explains it.
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  {STAFF.map((s) => (
                    <DropdownMenuItem key={s} onSelect={() => setActor(s)} className="gap-3 py-2" aria-checked={actor === s} role="menuitemradio">
                      <span className="grid size-7 flex-none place-items-center rounded-md bg-[var(--paper-deep)] text-[11px] font-semibold">{initials(PARTY_INFO[s].name)}</span>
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
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
