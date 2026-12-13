import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { get } from "@/lib/db";
import { getReport } from "@/lib/db/read";
import { formatTime } from "@/lib/format";
import { ReceiptPublisher } from "@/components/receipt-publisher";
import { memoPayload } from "@/lib/solana/memo";
import { inspectMemoTransaction, verifyCanonical } from "@/lib/solana/verify";

export const dynamic = "force-dynamic";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-2 border-b border-[#273238] py-4 sm:grid-cols-[220px_1fr]">
      <dt className="text-sm text-[#91a09f]">{label}</dt>
      <dd className="min-w-0 text-sm">{children}</dd>
    </div>
  );
}

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const receipt = await get<{
    id: string;
    report_id: string;
    content_hash: string;
    transaction_signature: string | null;
    network: string;
    wallet_address: string | null;
    explorer_url: string | null;
    status: string;
    created_at: string;
  }>(`SELECT * FROM solana_receipts WHERE id = ?`, [id]);
  if (!receipt) notFound();
  const report = await getReport(receipt.report_id);
  const canonical = report ? (report.full_report as { canonical?: unknown }).canonical : null;
  let result: ReturnType<typeof verifyCanonical> | null = null;
  let chainError: string | null = null;
  if (canonical && receipt.transaction_signature) {
    const chain = await inspectMemoTransaction(receipt.transaction_signature);
    chainError = chain.error;
    result = verifyCanonical(canonical, receipt.content_hash, chain.memo);
  }
  const verified = Boolean(result?.verified && !chainError && result.memoReportId === receipt.report_id);
  const memo = memoPayload(receipt.report_id, receipt.content_hash);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="kicker">Research verification</p>
          <h1 className="mt-2 text-3xl font-medium">Receipt details</h1>
        </div>
        <span className={`pill ${verified ? "mint" : "amber"}`}>{verified ? "Verified" : receipt.transaction_signature ? "Not verified" : "Awaiting signature"}</span>
      </header>
      <ReceiptPublisher
        reportId={receipt.report_id}
        sha256={receipt.content_hash}
        network={receipt.network}
        preparedAt={report?.generated_at}
        receipt={receipt}
        verified={receipt.transaction_signature ? verified : null}
        chainNote={[chainError, result?.memoError].filter(Boolean).join(" ") || null}
        canSign={false}
      />

      <p className="max-w-3xl text-sm leading-6 text-[#91a09f]">
        Anyone can recompute the report fingerprint and compare it with the SPL Memo. Narrative Genesis never holds the signing key.
        {chainError ? ` Chain check: ${chainError}.` : ""}
        {result?.memoError ? ` Memo: ${result.memoError}.` : ""}
      </p>

      <dl className="panel px-5">
        <Row label="Signature">
          <span className="num break-all">{receipt.transaction_signature ?? "No transaction yet. Sign the report from the research page."}</span>
        </Row>
        <Row label="Recorded">
          <span className="num">{formatTime(receipt.created_at)}</span>
          <span className="ml-2 text-[#91a09f]">on {receipt.network}</span>
        </Row>
        <Row label="Result">
          <span className={`pill ${verified ? "mint" : receipt.transaction_signature ? "rose" : "amber"}`}>
            {verified ? "Match" : receipt.transaction_signature ? "Mismatch" : "Unsigned"}
          </span>
          <span className="ml-2 text-[#91a09f]">Stored status {receipt.status}</span>
        </Row>
        <Row label="Signer">
          <span className="num break-all">{receipt.wallet_address ?? "—"}</span>
        </Row>
        <Row label="Instruction">
          <div className="rounded-xl border border-[#273238] bg-[#10161a] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm">Write research fingerprint</p>
              <span className="pill mint">SPL Memo</span>
            </div>
            <p className="mt-2 text-xs text-[#91a09f]">Program MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr</p>
            <pre className="num mt-3 whitespace-pre-wrap break-all text-xs text-[#d5dedc]">{memo}</pre>
          </div>
        </Row>
        <Row label="Recomputed SHA-256">
          <span className="num break-all">{result?.recomputed ?? "Recomputed after a confirmed memo is present."}</span>
        </Row>
        <Row label="Stored fingerprint">
          <span className="num break-all text-[#8be4b4]">{receipt.content_hash}</span>
        </Row>
        <Row label="Memo fingerprint">
          <span className="num break-all">{result?.memoHash ?? "—"}</span>
        </Row>
      </dl>

      <div className="flex flex-wrap gap-4 text-sm">
        {receipt.explorer_url ? (
          <a className="btn" href={receipt.explorer_url} target="_blank" rel="noreferrer">
            Open in explorer
          </a>
        ) : null}
        <Link className="btn" href={`/research/${receipt.report_id}`}>
          Back to the report
        </Link>
      </div>
    </div>
  );
}
