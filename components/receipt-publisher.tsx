"use client";

import { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Buffer } from "buffer";
import { Transaction, TransactionInstruction, PublicKey } from "@solana/web3.js";
import { memoPayload } from "@/lib/solana/memo";

const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export function ReceiptPublisher({
  reportId,
  sha256,
  network,
}: {
  reportId: string;
  sha256: string;
  network: string;
}) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction, connected } = useWallet();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [explorer, setExplorer] = useState<string | null>(null);

  async function publish() {
    if (!publicKey || !sendTransaction) {
      setMessage("Connect a Solana wallet and approve the memo yourself. Narrative Genesis never asks for a seed phrase.");
      return;
    }
    setPending(true);
    setMessage(null);
    try {
      const memo = memoPayload(reportId, sha256);
      const instruction = new TransactionInstruction({
        programId: MEMO,
        keys: [{ pubkey: publicKey, isSigner: true, isWritable: false }],
        data: Buffer.from(memo, "utf8"),
      });
      const tx = new Transaction().add(instruction);
      const signature = await sendTransaction(tx, connection);
      await connection.confirmTransaction(signature, "confirmed");
      const response = await fetch("/api/receipts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reportId, signature, wallet: publicKey.toBase58() }),
      });
      const body = await response.json();
      if (!body.success) {
        setMessage(body.error);
      } else {
        setExplorer(body.data.explorer);
        setMessage(`Confirmed on ${body.data.network}. Hash ${body.data.hash.slice(0, 16)}…`);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The wallet rejected or failed the transaction.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="panel p-5">
      <p className="kicker">Genesis research receipt</p>
      <h3 className="mt-2 text-lg">Publish this report fingerprint</h3>
      <p className="mt-2 text-sm text-[#91a09f]">
        Network: <span className="num text-[#f0f5f3]">{network}</span>. The memo stores the report id and SHA-256 only.
        You sign it in your wallet.
      </p>
      <p className="num mt-3 break-all text-xs text-[#8be4b4]">{sha256}</p>
      <button className="btn mt-4" type="button" onClick={publish} disabled={pending || !connected}>
        {pending ? "Waiting for confirmation…" : connected ? "Sign receipt" : "Connect a wallet to sign"}
      </button>
      {message ? <p className="mt-3 text-sm text-[#91a09f]">{message}</p> : null}
      {explorer ? (
        <a className="mt-2 inline-block text-sm text-[#8be4b4]" href={explorer} target="_blank" rel="noreferrer">
          View transaction
        </a>
      ) : null}
    </div>
  );
}
