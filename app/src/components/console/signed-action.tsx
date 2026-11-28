"use client";

import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { useChain } from "@/lib/client/chain";
import { predict } from "@/lib/explain";
import { PARTY_INFO } from "@/lib/parties";
import { Predict } from "@/components/rv/primitives";
import type { ActionBody } from "@/app/api/action/route";

/**
 * A button that signs as the acting person. If the program is going to reject
 * it, the reason shows underneath before you click, but the button still
 * sends: the chain decides, the console explains.
 */
export function SignedAction({
  body,
  label,
  variant = "default",
  size = "default",
  showSigner = true,
  className,
}: {
  body: ActionBody;
  label: string;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  showSigner?: boolean;
  className?: string;
}) {
  const { state, act, actor, pending } = useChain();
  if (!state) return null;
  const warn = predict(state, actor, body);
  const first = PARTY_INFO[actor].name.split(" ")[0];
  return (
    <div className={className}>
      <Button
        variant={warn ? "outline" : variant}
        size={size}
        disabled={pending !== null}
        onClick={() => act(body)}
        className={warn ? "border-[var(--brick)]/40 text-[var(--ink)] hover:bg-[var(--brick-tint)]" : undefined}
      >
        {pending === body.action ? "Sending…" : label}
        {showSigner && <span className="font-normal opacity-70">as {first}</span>}
      </Button>
      <Predict text={warn} />
    </div>
  );
}
