"use client";

import { useEffect, useState } from "react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";

export function ConnectWallet() {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return (
    <div className="wallet-slot">
      {ready ? <WalletMultiButton /> : <span className="chip">Select Wallet</span>}
    </div>
  );
}
