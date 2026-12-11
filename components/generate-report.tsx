"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function GenerateReportButton({ discoveryId }: { discoveryId: string }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function generate() {
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/research/${discoveryId}/generate`, { method: "POST" });
      const body = await response.json();
      if (!body.success) {
        setMessage(body.error);
        return;
      }
      router.push(`/research/${body.data.reportId}`);
      router.refresh();
    } catch {
      setMessage("The research request failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <button className="btn" type="button" onClick={generate} disabled={pending}>
        {pending ? "Asking the research agent…" : "Generate AI interpretation"}
      </button>
      {message ? <p className="mt-2 text-sm text-[#f3bd69]">{message}</p> : null}
    </div>
  );
}
