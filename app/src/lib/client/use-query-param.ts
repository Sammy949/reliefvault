"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** One query parameter as state, so filters and open panels survive a reload and can be linked. */
export function useQueryParam<T extends string>(key: string, allowed: readonly T[], fallback: T | null) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const raw = params.get(key);
  const value = raw !== null && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
  const set = useCallback(
    (next: T | null) => {
      const q = new URLSearchParams(params.toString());
      if (next === null || next === fallback) q.delete(key);
      else q.set(key, next);
      const s = q.toString();
      router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
    },
    [params, router, pathname, key, fallback],
  );
  return [value, set] as const;
}
