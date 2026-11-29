"use client";

import type { ReactNode } from "react";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { useChain } from "@/lib/client/chain";
import type { AppState, ProgramState } from "@/lib/server/state";
import { TOKEN_SYMBOL } from "@/lib/config";
import { AppSidebar } from "./app-sidebar";
import { CreateProgramme } from "./create-programme";
import { CommandMenu } from "./command-menu";

export function ConsoleShell({ children }: { children: ReactNode }) {
  const { state, error, refresh } = useChain();
  return (
    <SidebarProvider>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <AppSidebar />
      <CommandMenu />
      <SidebarInset className="bg-transparent md:peer-data-[variant=inset]:m-0">
        {/* Phones: the sidebar is a drawer, so the menu button and the demo note live up here. */}
        <div className="sticky top-0 z-10 flex h-12 items-center gap-3 border-b border-[var(--rule)] bg-[var(--paper)]/95 px-4 md:hidden">
          <SidebarTrigger className="-ml-1.5" aria-label="Open navigation" />
          <span className="font-display text-[19px]" translate="no">
            ReliefVault
          </span>
          <span className="ml-auto text-[12px] text-[var(--ink-soft)]">Devnet demo · {TOKEN_SYMBOL}</span>
        </div>
        {error && (
          <div role="alert" className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md bg-[var(--brick-tint)] px-4 py-2.5 text-[14px] md:mx-8">
            <span>
              Couldn&apos;t read the chain: {error}. {state ? "Showing the last good read; " : ""}retrying every few seconds.
            </span>
            <button onClick={() => refresh()} className="font-medium underline underline-offset-2 hover:text-[var(--brick)]">
              Try again now
            </button>
          </div>
        )}
        <div id="main" tabIndex={-1} className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 outline-none md:px-10 md:pt-9">
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}

/** Renders children only once a programme exists; otherwise loading or the create flow. */
export function WithProgramme({ children }: { children: (s: AppState & { program: ProgramState }) => ReactNode }) {
  const { state } = useChain();
  if (!state) return <PageSkeleton />;
  if (!state.program) return <CreateProgramme />;
  return <>{children(state as AppState & { program: ProgramState })}</>;
}

export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Reading the programme from devnet…">
      <Skeleton className="h-9 w-56 bg-[var(--paper-deep)]" />
      <Skeleton className="mt-3 h-4 w-[28rem] max-w-full bg-[var(--paper-deep)]" />
      <div className="mt-10 overflow-hidden rounded-md bg-[var(--sheet)]">
        <div className="flex gap-6 border-b border-[var(--rule)] px-5 py-3">
          {[24, 16, 20, 14, 18].map((w, i) => (
            <Skeleton key={i} className="h-3 bg-[var(--paper-deep)]" style={{ width: `${w}%` }} />
          ))}
        </div>
        {[0, 1, 2, 3, 4].map((r) => (
          <div key={r} className="flex items-center gap-6 border-b border-[var(--rule)] px-5 py-4 last:border-0">
            {[24, 16, 20, 14, 18].map((w, i) => (
              <Skeleton key={i} className="h-3.5 bg-[var(--paper-deep)]" style={{ width: `${w - (r % 2) * 3}%` }} />
            ))}
          </div>
        ))}
      </div>
      <p className="sr-only">Reading the programme from devnet…</p>
    </div>
  );
}
