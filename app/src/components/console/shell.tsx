"use client";

import type { ReactNode } from "react";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { useChain } from "@/lib/client/chain";
import type { AppState, ProgramState } from "@/lib/server/state";
import { TOKEN_SYMBOL } from "@/lib/config";
import { AppSidebar } from "./app-sidebar";
import { CreateProgramme } from "./create-programme";
import { Logo } from "@/components/rv/logo";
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
          <Logo />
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

/** Shaped like the real page (header, stat strip, tabs and search, table), so nothing jumps when data lands. */
export function PageSkeleton() {
  const bar = "rounded-full bg-[var(--paper-deep)]";
  return (
    <div role="status" aria-busy="true" aria-label="Loading">
      <div className="flex items-start justify-between gap-6">
        <div>
          <Skeleton className={`h-6 w-44 ${bar}`} />
          <Skeleton className={`mt-2.5 h-3.5 w-80 max-w-[60vw] ${bar}`} />
        </div>
        <Skeleton className={`hidden h-9 w-44 md:block ${bar}`} />
      </div>
      <div className="mt-8 mb-10 grid grid-cols-2 gap-x-6 gap-y-7 lg:grid-cols-4 lg:gap-x-0 lg:divide-x lg:divide-[var(--rule)]">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="lg:px-6 lg:first:pl-0">
            <Skeleton className={`h-3 w-24 ${bar}`} />
            <Skeleton className={`mt-3.5 h-7 w-16 ${bar}`} />
            <Skeleton className={`mt-3 h-2.5 w-28 ${bar}`} />
          </div>
        ))}
      </div>
      <div className="flex items-end justify-between gap-4 border-b border-[var(--rule)] pb-2.5">
        <div className="flex gap-6">
          {[40, 64, 56].map((w, i) => (
            <Skeleton key={i} className={bar} style={{ width: w, height: 12 }} />
          ))}
        </div>
        <Skeleton className={`hidden h-9 w-64 sm:block ${bar}`} />
      </div>
      <div className="mt-6">
        <Skeleton className="h-10 w-full rounded-xl bg-[var(--sheet)]" />
        {[0, 1, 2, 3, 4].map((r) => (
          <div key={r} className="flex items-center gap-4 border-b border-[var(--rule)] px-4 py-3 last:border-0">
            <Skeleton className="size-10 flex-none rounded-xl bg-[var(--paper-deep)]" />
            <div className="min-w-0 flex-1">
              <Skeleton className={`h-3.5 w-40 ${bar}`} />
              <Skeleton className={`mt-2 h-2.5 w-24 ${bar}`} />
            </div>
            <Skeleton className={`hidden h-6 w-20 md:block ${bar}`} />
            <Skeleton className={`hidden h-3.5 w-24 md:block ${bar}`} />
            <Skeleton className={`h-8 w-20 rounded-xl bg-[var(--paper-deep)]`} />
          </div>
        ))}
      </div>
      <span className="sr-only">Loading the programme…</span>
    </div>
  );
}
