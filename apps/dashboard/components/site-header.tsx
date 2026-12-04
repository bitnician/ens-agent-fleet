"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { chain, publicClient } from "@/lib/chain";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Verify" },
  { href: "/agents", label: "Agents" },
  { href: "/attack", label: "Attack lab" },
  { href: "/namespace", label: "Namespace" },
];

/** Latest block, refreshed every 12 s: shows the page is reading the chain live. */
function useBlockNumber() {
  const [block, setBlock] = useState<bigint>();
  useEffect(() => {
    const read = () => publicClient.getBlockNumber({ cacheTime: 0 }).then(setBlock, () => {});
    read();
    const id = setInterval(read, 12_000);
    return () => clearInterval(id);
  }, []);
  return block;
}

export function SiteHeader() {
  const path = usePathname();
  const block = useBlockNumber();
  return (
    <header className="border-b border-border">
      <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-x-8 gap-y-2 px-5 py-3 sm:px-8">
        <Link href="/" className="font-semibold tracking-tight">
          Agent Fleet
        </Link>
        <nav className="order-3 -mx-2 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
          {NAV.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                "rounded-md px-2 py-1 text-sm whitespace-nowrap text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
                (href === "/" ? path === "/" : path.startsWith(href)) && "bg-secondary text-foreground",
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
        <p className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          <span className={cn("size-1.5 rounded-full", block ? "bg-pass" : "bg-muted-foreground")} aria-hidden />
          {chain.name}
          <span className="font-mono tabular-nums">{block ? `#${block}` : "connecting"}</span>
        </p>
      </div>
    </header>
  );
}
