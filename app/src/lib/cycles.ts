import type { CycleState, ProgramState } from "@/lib/server/state";

export type Phase = "Planned" | "Scheduled" | "Open" | "In grace" | "Ended" | "Closed";

/** Where a cycle stands right now. Claims and redemptions run until closes + grace. */
export function phase(c: CycleState, p: ProgramState, now: number): Phase {
  if (c.status === "Closed") return "Closed";
  if (c.status === "Planned") return "Planned";
  if (now < c.opensTs) return "Scheduled";
  if (now < c.closesTs) return "Open";
  if (now < c.closesTs + p.grace) return "In grace";
  return "Ended";
}

/** The newest approved cycle that is open or in grace, if any. */
export function liveCycle(cycles: CycleState[], p: ProgramState, now: number) {
  return [...cycles].reverse().find((c) => {
    const ph = phase(c, p, now);
    return ph === "Open" || ph === "In grace";
  });
}

export function windowText(c: CycleState, p: ProgramState) {
  const f = (t: number) => new Date(t * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const grace = p.grace >= 3600 ? `${Math.round(p.grace / 3600)} h` : `${Math.round(p.grace / 60)} min`;
  return `${f(c.opensTs)} – ${f(c.closesTs)}, then ${grace} grace`;
}

export function duration(secs: number) {
  if (secs <= 0) return "now";
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  return `${Math.max(1, m)} min`;
}
