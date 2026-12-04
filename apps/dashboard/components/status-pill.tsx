import { BadgeCheck, CircleDashed, Loader2, ShieldX } from "lucide-react";
import { cn } from "@/lib/utils";

export type Status = "verified" | "rejected" | "unchecked" | "running";

const STYLE: Record<Status, { label: string; icon: typeof BadgeCheck; className: string }> = {
  verified: { label: "Verified", icon: BadgeCheck, className: "bg-pass/12 text-[#027a48]" },
  rejected: { label: "Rejected", icon: ShieldX, className: "bg-fail/10 text-[#b42318]" },
  unchecked: { label: "Not checked", icon: CircleDashed, className: "bg-muted text-muted-foreground" },
  running: { label: "Verifying", icon: Loader2, className: "bg-secondary text-secondary-foreground" },
};

/** The verdict as a rounded pill; text colours are the darker shades of green and red so they pass contrast. */
export function StatusPill({ status, size = "md", label }: { status: Status; size?: "md" | "lg"; label?: string }) {
  const { label: text, icon: Icon, className } = STYLE[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full font-bold whitespace-nowrap",
        size === "md" ? "px-2.5 py-1 text-xs" : "px-3.5 py-1.5 text-sm",
        className,
      )}
    >
      <Icon className={cn(size === "md" ? "size-3.5" : "size-4", status === "running" && "animate-spin")} aria-hidden />
      {label ?? text}
    </span>
  );
}
