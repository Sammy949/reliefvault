"use client";

import Link from "next/link";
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
import { useChain } from "@/lib/client/chain";
import { liveCycle } from "@/lib/cycles";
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

function NavGroup({ label, items }: { label: string; items: NavItem[] }) {
  const pathname = usePathname();
  const pending = usePendingFor();
  return (
    <SidebarGroup>
      <SidebarGroupLabel className="text-[11px] font-medium tracking-[0.04em] text-[var(--sidebar-foreground)]/55">{label}</SidebarGroupLabel>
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
    </SidebarGroup>
  );
}

export function AppSidebar() {
  const { state, actor, setActor } = useChain();
  const pending = usePendingFor();
  const waiting = pending.cycles + pending.vendors;
  const { state: open } = useSidebar();
  const p = state?.program;
  const live = state && p ? liveCycle(state.cycles, p, state.now) : undefined;

  return (
    <Sidebar collapsible="icon" className="border-r-0">
      <SidebarHeader className="gap-4 px-4 pt-5 pb-2">
        <Link
          href="/"
          translate="no"
          className="flex items-center gap-2.5 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-[var(--sidebar-ring)] group-data-[collapsible=icon]:justify-center"
        >
          <span className="grid size-8 flex-none place-items-center rounded-lg bg-[#f3f6f0] text-[var(--ink)]">
            <VaultGlyph className="size-[18px]" />
          </span>
          <span className="min-w-0 group-data-[collapsible=icon]:hidden">
            <span className="block font-display text-[21px] leading-none text-[#f3f6f0]">ReliefVault</span>
            <span className="mt-1 block text-[11.5px] text-[var(--sidebar-foreground)]/65">Voucher aid · Solana devnet</span>
          </span>
        </Link>

        {/* The programme card: whose money this is and where the cycle stands. */}
        <div className="rounded-xl bg-[var(--sidebar-accent)]/60 px-3 py-2.5 group-data-[collapsible=icon]:hidden">
          <p className="truncate text-[13.5px] font-medium text-[#f3f6f0]">Relief NGO</p>
          <p className="mt-0.5 truncate text-[12px] text-[var(--sidebar-foreground)]/70">
            {!state
              ? "Reading devnet…"
              : !p
                ? "Voucher programme · not created yet"
                : p.closed
                  ? "Closed"
                  : live
                    ? `Voucher programme · cycle ${live.index} open`
                    : `Voucher programme · no cycle open`}
          </p>
        </div>
      </SidebarHeader>

      <SidebarContent className="px-1">
        <NavGroup label="Console" items={CONSOLE} />
        <NavGroup label="At the counter" items={COUNTER} />
      </SidebarContent>

      <SidebarFooter className="gap-2 px-3 pb-4">
        {open === "expanded" && (
          <div className="rounded-xl bg-[linear-gradient(160deg,#2e5a44,#1d3a2c)] p-3.5 text-[12.5px] leading-snug text-[#e6efe2]">
            <p className="font-medium text-[#f3f6f0]">This is a devnet demo</p>
            <p className="mt-1 text-[#e6efe2]/80">Test {TOKEN_SYMBOL}, not USDC. Demo keys are held by this server; a sponsor pays every fee.</p>
            <Link
              href="/vendor"
              className="mt-3 flex h-9 items-center justify-between rounded-full bg-[#f3f6f0] pr-1.5 pl-3.5 text-[13px] font-medium text-[var(--ink)] transition-colors hover:bg-white"
            >
              Open the vendor app
              <span className="grid size-6 place-items-center rounded-full bg-[var(--ink)] text-[#f3f6f0]">
                <Arrow />
              </span>
            </Link>
          </div>
        )}

        <div className="flex items-stretch gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl bg-[var(--sidebar-accent)]/60 px-2.5 py-2 text-left outline-none transition-colors hover:bg-[var(--sidebar-accent)] focus-visible:ring-2 focus-visible:ring-[var(--sidebar-ring)] group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-1">
                <span className="grid size-8 flex-none place-items-center rounded-full bg-[#8fae95] text-[12px] font-semibold text-[var(--ink)]">{initials(PARTY_INFO[actor].name)}</span>
                <span className="grid min-w-0 flex-1 leading-tight group-data-[collapsible=icon]:hidden">
                  <span className="truncate text-[13.5px] font-medium text-[#f3f6f0]">{PARTY_INFO[actor].name}</span>
                  <span className="truncate text-[11.5px] text-[var(--sidebar-foreground)]/70">{roleLine(state, actor)}</span>
                </span>
                <SwapGlyph className="size-4 flex-none text-[var(--sidebar-foreground)]/60 group-data-[collapsible=icon]:hidden" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="w-72">
              <DropdownMenuLabel className="text-[12px] font-normal text-[var(--ink-soft)]">
                Each person signs with their own key. The program checks the role; the console only explains it.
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
