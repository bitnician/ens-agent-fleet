"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/logo";
import { ConnectButton } from "@/components/wallet/connect-button";
import { chain, publicClient } from "@/lib/chain";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Verify" },
  { href: "/agents", label: "Agents" },
  { href: "/manage", label: "Manage" },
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
    <header className="sticky top-0 z-30 border-b border-border/70 bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-x-8 gap-y-3 px-5 py-3.5 sm:px-8">
        <Link
          href="/"
          className="rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          <Logo />
        </Link>
        <nav className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
          {NAV.map(({ href, label }) => {
            const active = href === "/" ? path === "/" : path.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
                  active && "bg-secondary text-secondary-foreground hover:bg-secondary hover:text-secondary-foreground",
                )}
              >
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ConnectButton />
          <p
            className="hidden items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold text-muted-foreground sm:flex"
            title="Latest block, read from a public RPC every 12 s"
          >
            <span className={cn("size-2 rounded-full", block ? "bg-pass" : "bg-muted-foreground")} aria-hidden />
            {chain.name}
            <span className="font-mono font-normal tabular-nums">{block ? `#${block}` : "connecting"}</span>
          </p>
        </div>
      </div>
    </header>
  );
}
