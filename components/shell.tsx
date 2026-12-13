"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { ConnectWallet } from "@/components/connect-wallet";
import { FreshnessClock, FreshnessPill, UpdatedAgo } from "@/components/freshness-badge";
import { Compass, FlaskConical, Layers3, Orbit, ScrollText, Search, Waypoints } from "lucide-react";

const links = [
  { href: "/", label: "Overview", icon: Compass },
  { href: "/discoveries", label: "Discoveries", icon: Waypoints },
  { href: "/narratives", label: "Narratives", icon: Layers3 },
  { href: "/rotation", label: "Rotation", icon: Orbit },
  { href: "/research", label: "Research", icon: FlaskConical },
  { href: "/methodology", label: "Methodology", icon: ScrollText },
];

export function Shell({
  children,
  discoveryCount,
  finishedAt,
  runStatus,
  poolCount,
  renderedAt,
}: {
  children: React.ReactNode;
  discoveryCount: number;
  finishedAt: string | null;
  runStatus: string | null;
  poolCount: number;
  renderedAt: number;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [query, setQuery] = useState("");

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        document.getElementById("narrative-search")?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    const q = query.trim();
    router.push(q ? `/discoveries?q=${encodeURIComponent(q)}` : "/discoveries");
  }

  return (
    <FreshnessClock renderedAt={renderedAt}>
    <div className="shell">
      <aside className="side">
        <Link href="/" className="brand" aria-label="Narrative Genesis">
          <img src="/logo.png" alt="Narrative Genesis" />
        </Link>
        <nav className="nav">
          {links.map((link) => {
            const active = link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
            const Icon = link.icon;
            return (
              <Link key={link.href} href={link.href} className={`nav-link ${active ? "active" : ""}`}>
                <Icon size={16} />
                {link.label}
                {link.href === "/discoveries" && discoveryCount > 0 ? <span className="nav-count">{discoveryCount}</span> : null}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto space-y-3">
          <div className="side-card flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl border border-[#273238] text-[#8be4b4]">
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                <path d="M3 8h10M8 3l5 5-5 5" stroke="currentColor" strokeWidth="1.4" fill="none" />
              </svg>
            </span>
            <div>
              <p className="text-xs text-[#91a09f]">Powered by</p>
              <p className="text-sm">CoinGecko & Solana</p>
            </div>
          </div>
          <div className="side-card space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span>System status</span>
              <FreshnessPill finishedAt={finishedAt} status={runStatus} />
            </div>
            <p className="text-xs text-[#91a09f]">
              Last ingestion <UpdatedAgo finishedAt={finishedAt} status={runStatus} />
            </p>
            <p className="text-xs text-[#91a09f]">Fresh = within 30 min</p>
            <p className="text-xs text-[#91a09f]">Pools in last run <span className="num text-[#f0f5f3]">{poolCount}</span></p>
          </div>
        </div>
      </aside>
      <div className="main">
        <div className="topbar">
          <form className="search" onSubmit={submit}>
            <Search size={16} color="#91a09f" />
            <input
              id="narrative-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search narratives, tokens, or trends"
              aria-label="Search narratives and tokens"
            />
            <kbd>Ctrl K</kbd>
          </form>
          <span className="chip">
            <span className="live-dot" />
            Solana
          </span>
          <ConnectWallet />
        </div>
        {children}
      </div>
    </div>
    </FreshnessClock>
  );
}
