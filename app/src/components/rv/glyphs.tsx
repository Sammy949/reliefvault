"use client";

import type { ComponentType } from "react";
import {
  Bell,
  CalendarDots,
  CaretUpDown,
  DownloadSimple,
  Globe,
  IdentificationCard,
  MagnifyingGlass,
  QrCode,
  Receipt,
  Stamp,
  Storefront,
  DeviceMobile,
  Vault,
  type IconProps,
} from "@phosphor-icons/react";

/**
 * The app's icons, from Phosphor (the set GrowALE and dlaxpress use), behind
 * product names so call sites read as what they mean. Regular weight
 * everywhere; size comes from the className.
 */
type Props = { className?: string; weight?: IconProps["weight"] };

function wrap(Icon: ComponentType<IconProps>) {
  function Glyph({ className, weight = "regular" }: Props) {
    return <Icon className={className} weight={weight} aria-hidden="true" focusable="false" />;
  }
  return Glyph;
}

export const VaultGlyph = wrap(Vault);
export const StubGlyph = wrap(Receipt);
export const CycleGlyph = wrap(CalendarDots);
export const CounterGlyph = wrap(Storefront);
export const PassGlyph = wrap(IdentificationCard);
export const StampGlyph = wrap(Stamp);
export const PhoneGlyph = wrap(DeviceMobile);
export const CodeGlyph = wrap(QrCode);
export const OpenRecordGlyph = wrap(Globe);
export const DownloadGlyph = wrap(DownloadSimple);
export const SwapGlyph = wrap(CaretUpDown);
export const BellGlyph = wrap(Bell);
export const SearchGlyph = wrap(MagnifyingGlass);
