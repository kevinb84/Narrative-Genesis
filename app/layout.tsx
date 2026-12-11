import type { Metadata } from "next";
import { Shell } from "@/components/shell";
import { Providers } from "@/components/providers";
import { getOverview } from "@/lib/db/read";
import { formatAgo } from "@/lib/format";
import { solanaConfig } from "@/lib/solana/verify";
import "./globals.css";

export const metadata: Metadata = {
  title: "Narrative Genesis",
  description: "Discover what the market hasn't named yet.",
  icons: { icon: "/logo.png" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const overview = getOverview();
  const live = overview.latestRun?.status === "completed" && !overview.stale;
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <Providers endpoint={solanaConfig().rpc}>
          <Shell
            discoveryCount={overview.discoveries.length}
            live={live}
            updatedLabel={formatAgo(overview.latestRun?.finished_at)}
            poolCount={overview.poolCount}
          >
            {children}
          </Shell>
        </Providers>
      </body>
    </html>
  );
}
