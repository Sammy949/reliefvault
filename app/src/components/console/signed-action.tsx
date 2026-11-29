"use client";

import { useId, useState, type ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useChain } from "@/lib/client/chain";
import { predict } from "@/lib/explain";
import { PARTY_INFO } from "@/lib/parties";
import { Predict } from "@/components/rv/primitives";
import { cn } from "@/lib/utils";
import type { ActionBody } from "@/app/api/action/route";

export type Confirm = { title: string; body: string; action: string };

function Cross() {
  return (
    <svg viewBox="0 0 10 10" className="size-2.5 flex-none text-[var(--brick)]" aria-hidden="true">
      <path d="M2.4 2.4 7.6 7.6M7.6 2.4 2.4 7.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/**
 * A button that signs as the acting person. If the program is going to reject
 * it, the reason shows before you click (inline, or in a tooltip when compact),
 * but the button still sends: the chain decides, the console explains.
 * Irreversible actions pass `confirm` and ask once before sending.
 */
export function SignedAction({
  body,
  label,
  variant = "default",
  size = "default",
  compact = false,
  showSigner = !compact,
  confirm,
  className,
}: {
  body: ActionBody;
  label: string;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  /** For table rows: no inline warning text, no signer suffix. */
  compact?: boolean;
  showSigner?: boolean;
  confirm?: Confirm;
  className?: string;
}) {
  const { state, act, actor, pending } = useChain();
  const [asking, setAsking] = useState(false);
  const descId = useId();
  if (!state) return null;
  const warn = predict(state, actor, body);
  const first = PARTY_INFO[actor].name.split(" ")[0];
  const busy = pending !== null;
  // A doomed attempt needs no confirmation: nothing will change.
  const send = () => (confirm && !warn ? setAsking(true) : act(body));

  const button = (
    <Button
      variant={warn ? "outline" : variant}
      size={size}
      disabled={busy}
      onClick={send}
      aria-describedby={warn ? descId : undefined}
      className={cn(warn && "border-[var(--brick)]/35 text-[var(--ink)] hover:bg-[var(--brick-tint)]")}
    >
      {warn && compact && <Cross />}
      {pending === body.action ? "Sending…" : label}
      {showSigner && <span className="font-normal opacity-70">as {first}</span>}
    </Button>
  );

  return (
    <div className={className}>
      {warn && compact ? (
        <Tooltip>
          <TooltipTrigger asChild>{button}</TooltipTrigger>
          <TooltipContent side="left" className="max-w-[280px] text-[12px] leading-snug">
            {warn} Sent anyway, so the rejection lands on-chain.
          </TooltipContent>
        </Tooltip>
      ) : (
        button
      )}
      {warn && (compact ? <span id={descId} className="sr-only">{warn}</span> : <div id={descId}><Predict text={warn} /></div>)}

      {confirm && (
        <Dialog open={asking} onOpenChange={setAsking}>
          <DialogContent className="bg-[var(--sheet)] sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="text-[20px] font-semibold tracking-[-0.015em]">{confirm.title}</DialogTitle>
              <DialogDescription className="text-[14px] leading-relaxed text-[var(--ink-soft)]">{confirm.body}</DialogDescription>
            </DialogHeader>
            <p className="text-[13px] text-[var(--ink-soft)]">Signed by {PARTY_INFO[actor].name}. Recorded on-chain and final.</p>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="ghost" autoFocus>
                  Keep it
                </Button>
              </DialogClose>
              <Button
                className="bg-[var(--brick)] hover:bg-[var(--ink)]"
                disabled={busy}
                onClick={async () => {
                  setAsking(false);
                  await act(body);
                }}
              >
                {confirm.action}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

/**
 * One line, once per page, saying who is signing and what this role cannot do
 * here, instead of repeating a warning on every row.
 */
export function ActingNote({ need, verb }: { need: string; verb: string }) {
  const { state, actor } = useChain();
  if (!state) return null;
  const me = state.staff.find((x) => x.party === actor);
  const role = actor === "admin" ? "Org admin" : (me?.role ?? "No role");
  const ok = me?.active && me.role === need;
  const who = need === "Finance" ? "Finance" : `a ${need.toLowerCase()}`;
  return (
    <p className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-[var(--sheet)] px-4 py-2.5 text-[13px] text-[var(--ink-soft)]">
      <span className="font-medium text-[var(--ink)]">{PARTY_INFO[actor].name}</span>
      <span>
        · {role}
        {me?.role && !me.active ? ", revoked" : ""}
      </span>
      <span className={ok ? "" : "text-[var(--brick)]"}>{ok ? `· can ${verb}` : `· only ${who} can ${verb}. Try it to see the rejection.`}</span>
    </p>
  );
}
