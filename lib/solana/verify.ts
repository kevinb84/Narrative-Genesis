import { Connection } from "@solana/web3.js";
import { canonicalize, sha256Hex } from "@/lib/solana/hash";

const MEMO_PROGRAM = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

export function solanaConfig() {
  const network = process.env.NEXT_PUBLIC_SOLANA_NETWORK || "devnet";
  const rpc =
    process.env.NEXT_PUBLIC_SOLANA_RPC_URL ||
    (network === "mainnet-beta" ? "https://api.mainnet-beta.solana.com" : "https://api.devnet.solana.com");
  return { network, rpc };
}

export function explorerTx(signature: string, network = solanaConfig().network): string {
  if (network === "mainnet-beta" || network === "mainnet") {
    return `https://explorer.solana.com/tx/${signature}`;
  }
  return `https://explorer.solana.com/tx/${signature}?cluster=${network}`;
}

export async function inspectMemoTransaction(signature: string): Promise<{
  confirmed: boolean;
  memo: string | null;
  error: string | null;
}> {
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature)) {
    return { confirmed: false, memo: null, error: "That signature is not a Solana transaction signature." };
  }
  const connection = new Connection(solanaConfig().rpc, "confirmed");
  const tx = await connection.getTransaction(signature, {
    commitment: "confirmed",
    maxSupportedTransactionVersion: 0,
  });
  if (!tx) return { confirmed: false, memo: null, error: "Transaction not found or not confirmed yet." };
  if (tx.meta?.err) return { confirmed: false, memo: null, error: "The transaction failed on Solana." };

  const message = tx.transaction.message as {
    staticAccountKeys?: { toBase58(): string }[];
    accountKeys?: { toBase58(): string }[];
    compiledInstructions?: { programIdIndex: number; data: Uint8Array }[];
    instructions?: { programIdIndex: number; data: Uint8Array }[];
  };
  const accountKeys = message.staticAccountKeys ?? message.accountKeys ?? [];
  const instructions = message.compiledInstructions ?? message.instructions ?? [];

  for (const instruction of instructions) {
    const program = accountKeys[instruction.programIdIndex]?.toBase58();
    if (program !== MEMO_PROGRAM) continue;
    const data = Buffer.from(instruction.data).toString("utf8");
    return { confirmed: true, memo: data, error: null };
  }
  return { confirmed: true, memo: null, error: "Confirmed transaction has no Memo Program instruction." };
}

export function verifyCanonical(canonical: unknown, storedHash: string, memo: string | null) {
  const recomputed = sha256Hex(canonicalize(canonical));
  let memoHash: string | null = null;
  let memoReportId: string | null = null;
  let memoError: string | null = null;
  if (memo) {
    try {
      const parsed = JSON.parse(memo) as { sha256?: string; report_id?: string; app?: string };
      memoHash = parsed.sha256 ?? null;
      memoReportId = parsed.report_id ?? null;
      if (parsed.app !== "narrative-genesis") memoError = "Memo app id is not narrative-genesis.";
    } catch {
      memoError = "Memo is not the expected JSON receipt.";
    }
  }
  const hashMatchesStored = recomputed === storedHash;
  const hashMatchesMemo = memoHash === recomputed;
  return {
    recomputed,
    hashMatchesStored,
    hashMatchesMemo,
    memoHash,
    memoReportId,
    memoError,
    verified: hashMatchesStored && hashMatchesMemo && !memoError,
  };
}
