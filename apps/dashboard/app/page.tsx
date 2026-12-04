"use client";

import { listAgents } from "@fleet/sdk";
import { useEffect, useState } from "react";
import { companyName, publicClient } from "@/lib/chain";

export default function Home() {
  const [out, setOut] = useState("loading");
  useEffect(() => {
    listAgents(publicClient, companyName).then(
      (r) => setOut(`${r.company} @${r.blockNumber}: ${r.agents.map((a) => a.name).join(", ")}`),
      (e) => setOut(String(e)),
    );
  }, []);
  return <main className="p-8 font-mono">{out}</main>;
}
