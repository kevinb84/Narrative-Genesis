import type { Metadata } from "next";
import { Shell } from "@/components/shell";
import { Providers } from "@/components/providers";
import { getOverview } from "@/lib/db/read";
import { solanaConfig } from "@/lib/solana/verify";
import "./globals.css";

export const metadata: Metadata = {
  title: "Narrative Genesis",
  description: "Discover what the market hasn't named yet.",
  icons: { icon: "/logo.png" },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const overview = await getOverview();
  const lastRun = overview.latestRun;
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
            finishedAt={lastRun?.finished_at ?? null}
            runStatus={lastRun?.status ?? null}
            poolCount={lastRun?.pools_seen ?? 0}
            renderedAt={Date.now()}
          >
            {children}
          </Shell>
        </Providers>
      </body>
    </html>
  );
}
