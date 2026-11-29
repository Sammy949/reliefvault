"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * The ReliefVault mark on its tile, as supplied. Filter and gradient ids are
 * made unique per instance, so several marks on one page don't collide.
 */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  const u = useId().replace(/[^a-zA-Z0-9]/g, "");
  const id = (n: string) => `${n}-${u}`;
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      className={cn("size-8 flex-none", className)}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      <g filter={`url(#${id("tile")})`}>
        <g clipPath={`url(#${id("clip")})`}>
          <rect width="48" height="48" rx="12" fill="#059669" />
          <rect width="48" height="48" fill={`url(#${id("sheen")})`} />
          <g filter={`url(#${id("lift")})`}>
            <path
              d="M30.6 14.0999H7.5L10.8 20.6998H30.6C34.2451 20.6998 37.2 23.6547 37.2 27.2998C37.2 30.9448 34.2451 33.8997 30.6 33.8997C36.0676 33.8997 40.5 29.4674 40.5 23.9998C40.5 18.5322 36.0676 14.0999 30.6 14.0999Z"
              fill={`url(#${id("g1")})`}
            />
            <path
              opacity="0.3"
              d="M23.0871 32.0756C21.99 29.8814 23.5856 27.2998 26.0387 27.2998H30.5992C32.4218 27.2998 33.8992 28.7773 33.8992 30.5998C33.8992 32.4223 32.4218 33.8998 30.5992 33.8998H26.0387C24.7888 33.8998 23.6461 33.1936 23.0871 32.0756Z"
              fill={`url(#${id("g2")})`}
            />
            <path
              opacity="0.6"
              d="M30.6016 20.7002H14.1016L17.4016 27.3002H30.6016C32.4241 27.3002 33.9016 28.7776 33.9016 30.6001C33.9016 32.4227 32.4241 33.9001 30.6016 33.9001C34.2466 33.9001 37.2016 30.9452 37.2016 27.3002C37.2016 23.6551 34.2466 20.7002 30.6016 20.7002Z"
              fill={`url(#${id("g3")})`}
            />
          </g>
        </g>
        <rect x="1" y="1" width="46" height="46" rx="11" stroke={`url(#${id("edge")})`} strokeWidth="2" />
      </g>
      <defs>
        <filter id={id("tile")} x="0" y="-3" width="48" height="54" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feFlood floodOpacity="0" result="BackgroundImageFix" />
          <feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape" />
          <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha" />
          <feOffset dy="-3" />
          <feGaussianBlur stdDeviation="1.5" />
          <feComposite in2="hardAlpha" operator="arithmetic" k2="-1" k3="1" />
          <feColorMatrix type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.1 0" />
          <feBlend mode="normal" in2="shape" result="inner1" />
          <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha" />
          <feOffset dy="3" />
          <feGaussianBlur stdDeviation="1.5" />
          <feComposite in2="hardAlpha" operator="arithmetic" k2="-1" k3="1" />
          <feColorMatrix type="matrix" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.1 0" />
          <feBlend mode="normal" in2="inner1" result="inner2" />
          <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha" />
          <feMorphology radius="1" operator="erode" in="SourceAlpha" result="inner3" />
          <feOffset />
          <feComposite in2="hardAlpha" operator="arithmetic" k2="-1" k3="1" />
          <feColorMatrix type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.2 0" />
          <feBlend mode="normal" in2="inner2" result="inner3" />
        </filter>
        <filter id={id("lift")} x="4.5" y="5.25" width="39" height="42" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feFlood floodOpacity="0" result="BackgroundImageFix" />
          <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha" />
          <feMorphology radius="1.5" operator="erode" in="SourceAlpha" result="drop" />
          <feOffset dy="2.25" />
          <feGaussianBlur stdDeviation="2.25" />
          <feComposite in2="hardAlpha" operator="out" />
          <feColorMatrix type="matrix" values="0 0 0 0 0.141176 0 0 0 0 0.141176 0 0 0 0 0.141176 0 0 0 0.1 0" />
          <feBlend mode="normal" in2="BackgroundImageFix" result="drop" />
          <feBlend mode="normal" in="SourceGraphic" in2="drop" result="shape" />
        </filter>
        <linearGradient id={id("sheen")} x1="24" y1="0" x2="26" y2="48" gradientUnits="userSpaceOnUse">
          <stop stopColor="white" stopOpacity="0" />
          <stop offset="1" stopColor="white" stopOpacity="0.12" />
        </linearGradient>
        <linearGradient id={id("g1")} x1="24" y1="14.0999" x2="24" y2="33.8997" gradientUnits="userSpaceOnUse">
          <stop stopColor="white" stopOpacity="0.8" />
          <stop offset="1" stopColor="white" stopOpacity="0.5" />
        </linearGradient>
        <linearGradient id={id("g2")} x1="27.2992" y1="27.2998" x2="27.2992" y2="33.8998" gradientUnits="userSpaceOnUse">
          <stop stopColor="white" stopOpacity="0.8" />
          <stop offset="1" stopColor="white" stopOpacity="0.5" />
        </linearGradient>
        <linearGradient id={id("g3")} x1="25.6516" y1="20.7002" x2="25.6516" y2="33.9001" gradientUnits="userSpaceOnUse">
          <stop stopColor="white" stopOpacity="0.8" />
          <stop offset="1" stopColor="white" stopOpacity="0.5" />
        </linearGradient>
        <linearGradient id={id("edge")} x1="24" y1="0" x2="24" y2="48" gradientUnits="userSpaceOnUse">
          <stop stopColor="white" stopOpacity="0.12" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <clipPath id={id("clip")}>
          <rect width="48" height="48" rx="12" fill="white" />
        </clipPath>
      </defs>
    </svg>
  );
}

export function Logo({ className, tone = "dark" }: { className?: string; tone?: "dark" | "light" }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)} translate="no">
      <LogoMark />
      <span className={cn("text-[16px] font-semibold", tone === "light" ? "text-[#f3f6f0]" : "text-[var(--ink)]")}>ReliefVault</span>
    </span>
  );
}
