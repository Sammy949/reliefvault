import {
  createDefaultRpcTransport,
  createSolanaRpcFromTransport,
  isSolanaError,
  SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR,
  type RpcTransport,
} from "@solana/kit";

export const RPC_URL = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";

/*
 * Every server-side RPC call goes through one queue per instance, so a cold
 * start or a burst of visitors drains at a steady pace instead of spiking past
 * the provider's throughput limit. 429s back off and retry.
 */
const MAX_IN_FLIGHT = 4;
const MIN_GAP_MS = 120; // about 8 requests a second per instance
const RETRIES_ON_429 = 4;

let inFlight = 0;
let lastStart = 0;
const waiting: (() => void)[] = [];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Calls sent since the instance started, for measuring load. */
export const rpcStats = { calls: 0, retried429: 0 };

async function acquire() {
  if (inFlight >= MAX_IN_FLIGHT) await new Promise<void>((r) => waiting.push(r));
  inFlight++;
  const gap = lastStart + MIN_GAP_MS - Date.now();
  lastStart = Math.max(Date.now(), lastStart + MIN_GAP_MS);
  if (gap > 0) await wait(gap);
}

function release() {
  inFlight--;
  waiting.shift()?.();
}

function throttled(inner: RpcTransport): RpcTransport {
  return (async (config: Parameters<RpcTransport>[0]) => {
    for (let attempt = 0; ; attempt++) {
      await acquire();
      try {
        rpcStats.calls++;
        return await inner(config);
      } catch (e) {
        const is429 = isSolanaError(e, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR) && e.context.statusCode === 429;
        if (!is429 || attempt >= RETRIES_ON_429) throw e;
        rpcStats.retried429++;
        // Hold the slot while backing off, so the whole queue slows down.
        await wait(500 * 2 ** attempt + Math.random() * 200);
      } finally {
        release();
      }
    }
  }) as RpcTransport;
}

export const rpc = createSolanaRpcFromTransport(throttled(createDefaultRpcTransport({ url: RPC_URL })));
