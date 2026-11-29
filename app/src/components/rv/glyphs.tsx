import type { SVGProps } from "react";

/**
 * ReliefVault's own glyph family, drawn on a 16px grid at a 1.5 stroke with
 * round caps and joins, the same hand as the up-right explorer arrow. Each one
 * comes from the product's world (a vault, a voucher stub, a pass, a stamp)
 * rather than a stock icon pack.
 */
function G({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

/** The vault: a strongbox with its coin slot and dial. */
export function VaultGlyph(p: SVGProps<SVGSVGElement>) {
  return (
    <G {...p}>
      <rect x="2" y="3" width="12" height="10.5" rx="1.8" />
      <path d="M5 6h3.2" />
      <circle cx="10.6" cy="9.2" r="1.6" />
      <path d="M4 13.5v1M12 13.5v1" />
    </G>
  );
}

/** The ledger: a voucher stub with its perforated seam and punched notches. */
export function StubGlyph(p: SVGProps<SVGSVGElement>) {
  return (
    <G {...p}>
      <path d="M2.5 4.2c0-.66.54-1.2 1.2-1.2h4.1a1.2 1.2 0 0 0 2.4 0h2.1c.66 0 1.2.54 1.2 1.2v7.6c0 .66-.54 1.2-1.2 1.2h-2.1a1.2 1.2 0 0 0-2.4 0H3.7c-.66 0-1.2-.54-1.2-1.2z" />
      <path d="M9 6.2v.1M9 8v.1M9 9.8v.1" strokeWidth={1.6} />
      <path d="M4.6 6.4h2M4.6 9.4h1.4" />
    </G>
  );
}

/** Cycles: three arcs of one year, the last one open. */
export function CycleGlyph(p: SVGProps<SVGSVGElement>) {
  return (
    <G {...p}>
      <path d="M8 2.5a5.5 5.5 0 0 1 4.76 2.75" />
      <path d="M13.36 7.4a5.5 5.5 0 0 1-3.1 5.62" />
      <path d="M7.7 13.49A5.5 5.5 0 0 1 3.24 5.25" strokeDasharray="0.1 2.4" />
      <path d="M8 5.6V8l1.7 1.1" />
    </G>
  );
}

/** Vendors: a shop counter under a scalloped awning. */
export function CounterGlyph(p: SVGProps<SVGSVGElement>) {
  return (
    <G {...p}>
      <path d="M2.5 6.2 3.6 3h8.8l1.1 3.2" />
      <path d="M2.5 6.2a1.83 1.83 0 0 0 3.67 0 1.83 1.83 0 0 0 3.66 0 1.83 1.83 0 0 0 3.67 0" />
      <path d="M3.4 8.4V13h9.2V8.4" />
      <path d="M6.6 13v-2.6h2.8V13" />
    </G>
  );
}

/** Recipients: a pass card with its code square. */
export function PassGlyph(p: SVGProps<SVGSVGElement>) {
  return (
    <G {...p}>
      <rect x="2" y="3.5" width="12" height="9" rx="1.6" />
      <rect x="4.2" y="6" width="3.2" height="3.2" rx="0.5" />
      <path d="M9.4 6.6h2.4M9.4 9h1.6" />
    </G>
  );
}

/** Audit log: a rubber stamp and the line it marks. */
export function StampGlyph(p: SVGProps<SVGSVGElement>) {
  return (
    <G {...p}>
      <path d="M6.4 7.2V5.6a1.6 1.6 0 1 1 3.2 0v1.6" />
      <path d="M3.5 9.2c0-1.1.9-2 2-2h5c1.1 0 2 .9 2 2v1.3h-9z" />
      <path d="M2.5 13.2h11" />
    </G>
  );
}

/** Vendor app: a phone at the counter, a stub on its screen. */
export function PhoneGlyph(p: SVGProps<SVGSVGElement>) {
  return (
    <G {...p}>
      <rect x="4.2" y="1.8" width="7.6" height="12.4" rx="1.6" />
      <path d="M6.4 6h3.2M6.4 8.2h3.2" />
      <path d="M7.3 12h1.4" />
    </G>
  );
}

/** Recipient pass: the code itself. */
export function CodeGlyph(p: SVGProps<SVGSVGElement>) {
  return (
    <G {...p}>
      <rect x="2.5" y="2.5" width="4.2" height="4.2" rx="0.7" />
      <rect x="9.3" y="2.5" width="4.2" height="4.2" rx="0.7" />
      <rect x="2.5" y="9.3" width="4.2" height="4.2" rx="0.7" />
      <path d="M9.6 9.6h.1M12.9 9.6v1.6M9.6 12.9h3.3" />
    </G>
  );
}

/** Public page: the record, open to anyone, leaving for the outside. */
export function OpenRecordGlyph(p: SVGProps<SVGSVGElement>) {
  return (
    <G {...p}>
      <path d="M8.6 2.8H3.9c-.6 0-1.1.5-1.1 1.1v8.2c0 .6.5 1.1 1.1 1.1h8.2c.6 0 1.1-.5 1.1-1.1V7.4" />
      <path d="M8 8l5.2-5.2M9.9 2.8h3.3v3.3" />
    </G>
  );
}

/** Download: the record leaving downward onto your desk. */
export function DownloadGlyph(p: SVGProps<SVGSVGElement>) {
  return (
    <G {...p}>
      <path d="M8 2.6v7.2M5 7l3 3 3-3" />
      <path d="M3 12.9h10" />
    </G>
  );
}

/** Switch who is signing: two keys trading places. */
export function SwapGlyph(p: SVGProps<SVGSVGElement>) {
  return (
    <G {...p}>
      <path d="M5.2 6.4 8 3.6l2.8 2.8" />
      <path d="M5.2 9.6 8 12.4l2.8-2.8" />
    </G>
  );
}

/** Approvals waiting on you. */
export function BellGlyph(p: SVGProps<SVGSVGElement>) {
  return (
    <G {...p}>
      <path d="M4.2 10.8V7.4a3.8 3.8 0 0 1 7.6 0v3.4l1.2 1.5H3z" />
      <path d="M6.6 13.6a1.5 1.5 0 0 0 2.8 0" />
    </G>
  );
}

/** Search or jump. */
export function SearchGlyph(p: SVGProps<SVGSVGElement>) {
  return (
    <G {...p}>
      <circle cx="7" cy="7" r="4.25" />
      <path d="m10.2 10.2 3.3 3.3" />
    </G>
  );
}
