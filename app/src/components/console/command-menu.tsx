"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import { useChain } from "@/lib/client/chain";
import { PARTY_INFO, STAFF } from "@/lib/parties";

const PAGES = [
  { href: "/", label: "Overview" },
  { href: "/ledger", label: "Ledger" },
  { href: "/cycles", label: "Cycles" },
  { href: "/vendors", label: "Vendors" },
  { href: "/recipients", label: "Recipients" },
  { href: "/audit", label: "Audit log" },
  { href: "/vendor", label: "Vendor app" },
  { href: "/pass/amina", label: "Recipient pass" },
  { href: "/programme", label: "Public page" },
];

/** ⌘K / Ctrl+K: go anywhere, or switch who is signing. Opens instantly, no animation. */
export function CommandMenu() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { actor, setActor } = useChain();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("rv:palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("rv:palette", onOpen);
    };
  }, []);

  const run = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title="Go to or act as"
      description="Jump to a page or change who is signing."
    >
      <Command className="bg-[var(--sheet)]">
        <CommandInput placeholder="Go to a page or act as someone…" />
        <CommandList>
          <CommandEmpty>Nothing matches.</CommandEmpty>
          <CommandGroup heading="Go to">
            {PAGES.map((p) => (
              <CommandItem
                key={p.href}
                value={`go ${p.label}`}
                onSelect={() => run(() => router.push(p.href))}
              >
                {p.label}
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandGroup heading="Act as">
            {STAFF.map((s) => (
              <CommandItem
                key={s}
                value={`act as ${PARTY_INFO[s].name} ${PARTY_INFO[s].title}`}
                onSelect={() => run(() => setActor(s))}
              >
                {PARTY_INFO[s].name}
                <span className="text-[var(--ink-soft)]">
                  {PARTY_INFO[s].title}
                </span>
                {actor === s && <CommandShortcut>Signing</CommandShortcut>}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
