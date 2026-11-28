import { RELIEFVAULT_PROGRAM_ADDRESS } from "@/generated/reliefvault";

export const CLUSTER = "devnet" as const;
export const PROGRAM_ID = RELIEFVAULT_PROGRAM_ADDRESS;
export const TOKEN_DECIMALS = 6;
export const TOKEN_SYMBOL = "dUSDC";

export function explorerTx(signature: string) {
  return `https://explorer.solana.com/tx/${signature}?cluster=${CLUSTER}`;
}

export function explorerAddress(address: string) {
  return `https://explorer.solana.com/address/${address}?cluster=${CLUSTER}`;
}

export function formatAmount(raw: bigint | number | string) {
  const v = BigInt(raw);
  const whole = v / 10n ** BigInt(TOKEN_DECIMALS);
  const frac = (v % 10n ** BigInt(TOKEN_DECIMALS)).toString().padStart(TOKEN_DECIMALS, "0").replace(/0+$/, "");
  return frac ? `${whole.toLocaleString("en-US")}.${frac}` : whole.toLocaleString("en-US");
}

export function toRaw(amount: number) {
  return BigInt(Math.round(amount * 10 ** TOKEN_DECIMALS));
}

export function short(address: string) {
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}
