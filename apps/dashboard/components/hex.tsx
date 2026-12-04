"use client";

import { Check, Copy, ExternalLink } from "lucide-react";
import { useState } from "react";
import { addressUrl, txUrl } from "@/lib/chain";
import { cn } from "@/lib/utils";

/** `0x1234…abcd`: the full value stays in the title and in the copy button. */
export const shorten = (hex: string, head = 6, tail = 4) =>
  hex.length > head + tail + 1 ? `${hex.slice(0, head)}…${hex.slice(-tail)}` : hex;

export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={done ? "Copied" : label}
      title={done ? "Copied" : label}
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-card hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
      onClick={() =>
        navigator.clipboard.writeText(value).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        })
      }
    >
      {done ? <Check className="size-3.5 text-pass" /> : <Copy className="size-3.5" />}
    </button>
  );
}

function Hex({ value, href, full, className }: { value: string; href: string; full?: boolean; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-0.5 rounded-full bg-muted py-0.5 pr-0.5 pl-2.5 font-mono text-[0.85em]",
        full && "rounded-xl",
        className,
      )}
    >
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        title={value}
        className="group inline-flex min-w-0 items-center gap-1 rounded-full hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className={cn(full ? "break-all" : "truncate")}>{full ? value : shorten(value)}</span>
        <ExternalLink className="size-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-60" aria-hidden />
      </a>
      <CopyButton value={value} label="Copy address" />
    </span>
  );
}

/** An address linked to the block explorer, with a copy button. */
export const AddressLink = (props: { value: string; full?: boolean; className?: string }) => (
  <Hex {...props} href={addressUrl(props.value)} />
);

/** A transaction hash linked to the block explorer, with a copy button. */
export const TxLink = (props: { value: string; full?: boolean; className?: string }) => (
  <Hex {...props} href={txUrl(props.value)} />
);
