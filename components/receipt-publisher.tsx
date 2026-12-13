"use client";

import { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Buffer } from "buffer";
import { PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { memoPayload } from "@/lib/solana/memo";
import { formatTime } from "@/lib/format";

const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export type StoredReceipt = {
  id: string;
  status: string;
  explorer_url: string | null;
  transaction_signature: string | null;
  network: string;
  wallet_address: string | null;
  created_at: string;
};

function short(value: string | null | undefined) {
  if (!value) return "—";
  if (value.length <= 14) return value;
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

export function ReceiptPublisher({
  reportId,
  sha256,
  network,
  preparedAt,
  receipt,
  verified = null,
  chainNote = null,
  canSign = true,
  fingerprintMatches = null,
}: {
  reportId: string;
  sha256: string;
  network: string;
  preparedAt?: string | null;
  receipt?: StoredReceipt | null;
  verified?: boolean | null;
  chainNote?: string | null;
  canSign?: boolean;
  fingerprintMatches?: boolean | null;
}) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction, connected } = useWallet();
  const { setVisible } = useWalletModal();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [live, setLive] = useState<StoredReceipt | null>(null);
  const current = live ?? receipt ?? null;
  const signature = current?.transaction_signature ?? null;
  const explorer = current?.explorer_url ?? null;
  const confirmed = current?.status === "confirmed" && Boolean(signature);
  const failed = current?.status === "failed" || current?.status === "mismatch";

  async function publish() {
    if (!publicKey || !sendTransaction) {
      setVisible(true);
      setMessage("Approve the memo in your wallet. Narrative Genesis never asks for a seed phrase.");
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
      const signed = await sendTransaction(tx, connection);
      setMessage("Submitted. Waiting for the cluster to confirm the memo.");
      await connection.confirmTransaction(signed, "confirmed");
      const response = await fetch("/api/receipts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reportId, signature: signed, wallet: publicKey.toBase58() }),
      });
      const body = await response.json();
      if (!body.success) {
        setMessage(body.error);
      } else {
        setLive({
          id: body.data.id,
          status: body.data.status,
          explorer_url: body.data.explorer,
          transaction_signature: signed,
          network: body.data.network,
          wallet_address: publicKey.toBase58(),
          created_at: new Date().toISOString(),
        });
        setMessage(`Confirmed on ${body.data.network}.`);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The wallet rejected or failed the transaction.");
    } finally {
      setPending(false);
    }
  }

  const steps = [
    {
      n: "1",
      title: "Fingerprint",
      state: fingerprintMatches === true ? "Matches" : fingerprintMatches === false ? "Mismatch" : "Ready",
      tone: (fingerprintMatches === false ? "rose" : "mint") as "mint" | "rose",
      body:
        fingerprintMatches === true
          ? "A fresh SHA-256 of the canonical report equals the stored hash. This checks the fingerprint. It is not a Solana transaction."
          : fingerprintMatches === false
            ? "A fresh SHA-256 does not equal the stored hash. Do not sign this report."
            : "The report's SHA-256 is ready to put in a memo.",
      detail: short(sha256),
      when: preparedAt ? formatTime(preparedAt) : null,
    },
    {
      n: "2",
      title: "Wallet signature",
      state: pending ? "Waiting" : signature ? "Signed" : "Needs you",
      tone: (signature ? "mint" : "amber") as "mint" | "amber",
      body: "You approve an SPL Memo in your own wallet. The app never sees a seed phrase.",
      detail: current?.wallet_address ? short(current.wallet_address) : connected && publicKey ? short(publicKey.toBase58()) : "No wallet connected",
      when: signature ? formatTime(current?.created_at) : null,
    },
    {
      n: "3",
      title: "On-chain memo",
      state: pending ? "Confirming" : confirmed ? "Confirmed" : failed ? "Not a match" : "Not sent",
      tone: (confirmed ? "mint" : failed ? "rose" : "amber") as "mint" | "amber" | "rose",
      body: `One Memo instruction on ${current?.network ?? network}. It carries the report id and the fingerprint.`,
      detail: signature ? short(signature) : "No signature yet",
      when: signature ? formatTime(current?.created_at) : null,
    },
    {
      n: "4",
      title: "Public check",
      state: verified === true ? "Match" : verified === false ? "Mismatch" : signature ? "Stored" : "After signing",
      tone: (verified === true ? "mint" : verified === false ? "rose" : "amber") as "mint" | "amber" | "rose",
      body: "Anyone can recompute the SHA-256 and compare it with the memo.",
      detail: verified === true ? "Memo matches this report" : verified === false ? "Memo does not match" : "Check runs after a confirmed memo",
      when: null,
    },
  ];

  const overall = verified === true ? "Memo matches" : verified === false ? "Memo does not match" : confirmed ? "Confirmed" : pending ? "Waiting" : "Unsigned";

  return (
    <section id="receipts" className="panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <p className="kicker">Genesis Research Receipts</p>
          <h2 className="mt-2 text-xl font-medium">A wallet signs the fingerprint. Solana stores the memo.</h2>
          <p className="mt-2 text-sm leading-6 text-[#91a09f]">
            This is not a payment and not a token transfer. Your wallet signs one SPL Memo containing the report id and its SHA-256.
            Narrative Genesis never asks for a private key. The Explorer link appears only after that transaction is confirmed.
          </p>
        </div>
        <div className="rounded-2xl border border-[#273238] bg-[#0d1316] px-4 py-3 text-right">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#91a09f]">Status</p>
          <p className={`mt-1 text-sm font-medium ${confirmed || verified === true ? "text-[#8be4b4]" : failed || verified === false ? "text-[#f17d7d]" : "text-[#f3bd69]"}`}>
            {overall}
          </p>
          <p className="mt-1 text-[11px] text-[#91a09f]">{current?.network ?? network}</p>
        </div>
      </div>

      <ol className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {steps.map((step) => (
          <li key={step.n} className="rounded-2xl border border-[#273238] bg-[#0d1316] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="num text-xs text-[#91a09f]">{step.n}</span>
              <span className={`pill ${step.tone}`}>{step.state}</span>
            </div>
            <h3 className="mt-3 text-sm font-medium">{step.title}</h3>
            <p className="mt-2 text-[11px] leading-4 text-[#91a09f]">{step.body}</p>
            <p className="num mt-3 break-all text-xs text-[#f0f5f3]">{step.detail}</p>
            {step.when ? <p className="mt-1 text-[11px] text-[#91a09f]">{step.when}</p> : null}
          </li>
        ))}
      </ol>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {canSign && !confirmed ? (
          <button className="btn solid" type="button" onClick={publish} disabled={pending}>
            {pending ? "Waiting for confirmation…" : connected ? "Sign receipt" : "Select wallet to sign"}
          </button>
        ) : null}
        {explorer ? (
          <a className="btn" href={explorer} target="_blank" rel="noreferrer">
            Open in Solana Explorer
          </a>
        ) : (
          <span className="text-xs text-[#91a09f]">No Explorer link yet. It is created with the confirmed signature.</span>
        )}
        {current?.id ? (
          <a className="text-sm text-[#8be4b4]" href={`/receipts/${current.id}`}>
            Open receipt record
          </a>
        ) : null}
      </div>
      <p className="num mt-3 break-all text-[11px] text-[#8be4b4]">{sha256}</p>
      {message ? <p className="mt-2 text-sm text-[#c5d0ce]">{message}</p> : null}
      {chainNote ? <p className="mt-2 text-xs text-[#f3bd69]">{chainNote}</p> : null}
    </section>
  );
}
