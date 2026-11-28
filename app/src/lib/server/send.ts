import {
  appendTransactionMessageInstructions,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  pipe,
  setTransactionMessageComputeUnitLimit,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  setTransactionMessageLoadedAccountsDataSizeLimit,
  signTransactionMessageWithSigners,
  type Instruction,
  type KeyPairSigner,
  type Signature,
} from "@solana/kit";
import { rpc } from "./rpc";

export type SendResult =
  | { ok: true; signature: Signature }
  | { ok: false; signature: Signature | null; error: string; logs: string[] };

// Fixed limits instead of simulation-based estimation: estimation fails for
// transactions the program rejects, and those must still land on-chain.
const COMPUTE_UNIT_LIMIT = 200_000;
const LOADED_ACCOUNTS_DATA_LIMIT = 4 * 1024 * 1024;

/** Pull Anchor's error name out of program logs, e.g. "AlreadyClaimedThisCycle". */
export function errorFromLogs(logs: readonly string[]): string | null {
  for (const l of logs) {
    const m = l.match(/Error Code: (\w+)/);
    if (m) return m[1];
  }
  for (const l of logs) {
    const m = l.match(/failed: (.+)$/);
    if (m) return m[1];
  }
  return null;
}

async function waitForConfirmation(signature: Signature, timeoutMs = 45_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const { value } = await rpc.getSignatureStatuses([signature]).send();
    const s = value[0];
    if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) {
      return s.err;
    }
    await new Promise((r) => setTimeout(r, 800));
  }
  throw new Error(`Timed out waiting for ${signature}`);
}

/**
 * Simulate, then send. The sponsor pays the fee. If the program rejects the
 * transaction in simulation, it is still sent with preflight skipped so the
 * rejection lands on-chain and can be checked in the explorer.
 */
export async function send(sponsor: KeyPairSigner, instructions: Instruction[]): Promise<SendResult> {
  const { value: latestBlockhash } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const message = pipe(
    createTransactionMessage({ version: 1 }),
    (m) => setTransactionMessageFeePayerSigner(sponsor, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
    (m) => setTransactionMessageComputeUnitLimit(COMPUTE_UNIT_LIMIT, m),
    (m) => setTransactionMessageLoadedAccountsDataSizeLimit(LOADED_ACCOUNTS_DATA_LIMIT, m),
  );
  const tx = await signTransactionMessageWithSigners(message);
  const wire = getBase64EncodedWireTransaction(tx);
  const signature = getSignatureFromTransaction(tx);

  const sim = await rpc
    .simulateTransaction(wire, { encoding: "base64", commitment: "confirmed" })
    .send();
  const simLogs = sim.value.logs ?? [];
  const rejected = sim.value.err !== null;

  try {
    await rpc.sendTransaction(wire, { encoding: "base64", skipPreflight: true, maxRetries: 3n }).send();
  } catch (e) {
    return { ok: false, signature: null, error: (e as Error).message, logs: simLogs };
  }
  const err = await waitForConfirmation(signature);

  if (err === null && !rejected) return { ok: true, signature };
  return {
    ok: false,
    signature,
    error: errorFromLogs(simLogs) ?? JSON.stringify(err ?? sim.value.err, (_, v) => (typeof v === "bigint" ? v.toString() : v)),
    logs: simLogs,
  };
}
