"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { toast } from "sonner";
import type { ActionBody } from "@/app/api/action/route";
import type { AppState } from "@/lib/server/state";
import { ACTION_TITLE, explain } from "@/lib/explain";
import { STAFF, type Staff } from "@/lib/parties";

export type ActResult =
  | { ok: true; signature: string; explorer: string }
  | { ok: false; rejected?: boolean; signature?: string | null; explorer?: string | null; error: string; reason: string };

type Chain = {
  state: AppState | null;
  error: string | null;
  loading: boolean;
  refresh: () => Promise<void>;
  act: (body: ActionBody, opts?: { quiet?: boolean }) => Promise<ActResult>;
  pending: string | null;
  actor: Staff;
  setActor: (s: Staff) => void;
};

const Ctx = createContext<Chain | null>(null);
const POLL_MS = 15_000;
const ACTOR_KEY = "rv.actor";
const DEFAULT_ACTOR: Staff = "manager";
const actorListeners = new Set<() => void>();

function subscribeActor(l: () => void) {
  actorListeners.add(l);
  window.addEventListener("storage", l);
  return () => {
    actorListeners.delete(l);
    window.removeEventListener("storage", l);
  };
}

function readActor(): Staff {
  try {
    const saved = localStorage.getItem(ACTOR_KEY);
    if (saved && (STAFF as readonly string[]).includes(saved)) return saved as Staff;
  } catch {
    // Storage can be blocked; the default actor is fine.
  }
  return DEFAULT_ACTOR;
}

export function ChainProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  // The acting person is a per-viewer convenience kept in localStorage.
  const actor = useSyncExternalStore(subscribeActor, readActor, () => DEFAULT_ACTOR);
  const setActor = useCallback((s: Staff) => {
    try {
      localStorage.setItem(ACTOR_KEY, s);
    } catch {}
    actorListeners.forEach((l) => l());
  }, []);
  const inflight = useRef<Promise<void> | null>(null);

  const refresh = useCallback(() => {
    if (inflight.current) return inflight.current;
    const run = (async () => {
      try {
        const res = await fetch("/api/state", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok || json.error) throw new Error(json.error ?? `HTTP ${res.status}`);
        setState(json);
        setError(null);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        inflight.current = null;
      }
    })();
    inflight.current = run;
    return run;
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, POLL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  const act = useCallback(
    async (body: ActionBody, opts?: { quiet?: boolean }): Promise<ActResult> => {
      setPending(body.action);
      const id = opts?.quiet ? undefined : toast.loading("Sending to devnet…");
      try {
        const res = await fetch("/api/action", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        const json = await res.json();
        const result: ActResult = json.ok ? json : { ...json, reason: explain(json.error ?? "Failed", body.action) };
        if (opts?.quiet) {
          // The caller reports progress itself.
        } else if (result.ok) {
          toast.success(ACTION_TITLE[body.action], {
              id,
              description: "Confirmed on devnet.",
              action: { label: "View tx ↗", onClick: () => window.open(result.explorer, "_blank", "noopener") },
            });
        } else {
          const explorer = result.explorer;
          toast.error(result.rejected ? "Rejected on-chain" : "Not sent", {
            id,
            description: result.reason,
            duration: 9000,
            action: explorer ? { label: "View tx ↗", onClick: () => window.open(explorer, "_blank", "noopener") } : undefined,
          });
        }
        await refresh();
        return result;
      } catch (e) {
        const msg = (e as Error).message;
        toast.error("Couldn't reach the server", { id, description: msg });
        return { ok: false, error: msg, reason: msg };
      } finally {
        setPending(null);
      }
    },
    [refresh],
  );

  const value = useMemo(
    () => ({ state, error, loading: !state && !error, refresh, act, pending, actor, setActor }),
    [state, error, refresh, act, pending, actor, setActor],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useChain() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useChain outside ChainProvider");
  return c;
}
