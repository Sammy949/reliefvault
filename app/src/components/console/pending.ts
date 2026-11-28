"use client";

import { useChain } from "@/lib/client/chain";

/** What is waiting on the signed-in person: cycles and vendors they may approve. */
export function usePendingFor() {
  const { state, actor } = useChain();
  if (!state) return { cycles: 0, vendors: 0 };
  const me = state.staff.find((s) => s.party === actor);
  if (!me || me.role !== "Finance" || !me.active) return { cycles: 0, vendors: 0 };
  const addr = state.parties[actor].address;
  return {
    cycles: state.cycles.filter((c) => c.status === "Planned" && c.plannedBy !== addr).length,
    vendors: state.vendors.filter((v) => v.status === "Proposed" && v.proposedBy !== addr).length,
  };
}
