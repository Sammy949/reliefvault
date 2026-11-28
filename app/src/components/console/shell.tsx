"use client";

import type { ReactNode } from "react";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { useChain } from "@/lib/client/chain";
import type { AppState, ProgramState } from "@/lib/server/state";
import { AddressLink } from "@/components/rv/primitives";
import { TOKEN_SYMBOL } from "@/lib/config";
import { AppSidebar } from "./app-sidebar";
import { CreateProgramme } from "./create-programme";

export function ConsoleShell({ children }: { children: ReactNode }) {
  const { state, error } = useChain();
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="bg-transparent">
        <div className="sticky top-0 z-10 flex h-12 items-center gap-3 border-b border-[var(--rule)] bg-[var(--paper)]/90 px-4 backdrop-blur-[2px] md:px-8">
          <SidebarTrigger className="-ml-1.5" />
          <p className="min-w-0 truncate text-[12.5px] text-[var(--ink-soft)]">
            Devnet demo · test stablecoin ({TOKEN_SYMBOL}), not USDC · demo keys held by this server · a sponsor pays every fee
          </p>
          {state && (
            <span className="ml-auto hidden items-center gap-2 text-[12.5px] text-[var(--ink-soft)] md:flex">
              Program <AddressLink address={state.programId} />
            </span>
          )}
        </div>
        {error && (
          <div role="alert" className="mx-4 mt-4 rounded-md bg-[var(--brick-tint)] px-4 py-2.5 text-[14px] md:mx-8">
            Couldn&apos;t read the chain: {error}. Retrying every few seconds.
          </div>
        )}
        <div className="mx-auto w-full max-w-[1180px] px-4 pt-8 pb-24 md:px-8">{children}</div>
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
    <div aria-busy="true" aria-label="Reading the programme from devnet">
      <Skeleton className="h-9 w-64 bg-[var(--paper-deep)]" />
      <Skeleton className="mt-3 h-4 w-96 max-w-full bg-[var(--paper-deep)]" />
      <div className="mt-10 grid gap-3">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-16 w-full bg-[var(--paper-deep)]" />
        ))}
      </div>
    </div>
  );
}
