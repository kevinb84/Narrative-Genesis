"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function RefreshButton({ label = "Refresh Solana data" }: { label?: string }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function run() {
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch("/api/pipeline?force=1", { method: "POST" });
      const body = await response.json();
      setMessage(body.success ? body.data.message : body.error);
      router.refresh();
    } catch {
      setMessage("The ingestion request failed before a response arrived.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <button className="btn" type="button" onClick={run} disabled={pending}>
        {pending ? "Reading CoinGecko…" : label}
      </button>
      {message ? <p className="max-w-sm text-xs text-[#91a09f]">{message}</p> : null}
    </div>
  );
}
