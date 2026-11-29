"use client";

import { useEffect, useRef, useState } from "react";
import { formatAmount, TOKEN_DECIMALS } from "@/lib/config";

const SCALE = 10 ** TOKEN_DECIMALS;

/**
 * A balance that counts to its new value when the chain changes it, so a
 * payment visibly leaves the vault. The first render is the real figure (never
 * a count up from zero), and reduced motion gets the new value at once.
 */
export function AnimatedAmount({ raw, className }: { raw: string; className?: string }) {
  const target = Number(BigInt(raw)) / SCALE;
  const [shown, setShown] = useState(target);
  const from = useRef(target);

  useEffect(() => {
    const start = from.current;
    if (start === target) return;
    from.current = target;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t0 = performance.now();
    const dur = reduce ? 0 : 650;
    let id = 0;
    const tick = (t: number) => {
      const k = dur === 0 ? 1 : Math.min(1, (t - t0) / dur);
      const eased = 1 - Math.pow(2, -10 * k); // exponential ease-out
      setShown(k >= 1 ? target : start + (target - start) * eased);
      if (k < 1) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [target]);

  // Format through the same path as every other amount, from whole micro-units.
  return <span className={className}>{formatAmount(BigInt(Math.round(shown * SCALE)))}</span>;
}
