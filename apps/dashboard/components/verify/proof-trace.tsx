import { Check, Minus, X } from "lucide-react";
import type { RuleState } from "@/lib/rules";
import { cn } from "@/lib/utils";

const MARK = {
  pass: <Check className="size-3.5" aria-hidden />,
  fail: <X className="size-3.5" aria-hidden />,
  skipped: <Minus className="size-3.5" aria-hidden />,
  pending: null,
  unknown: null,
};
const LABEL = { pass: "passed", fail: "failed", skipped: "not checked", pending: "checking", unknown: "unknown" };

/**
 * The verifier's rules as one trace, in the order they run. The rail stays green through the passed rules and breaks
 * red at the failing one, which carries the SDK's exact reason.
 */
export function ProofTrace({ states }: { states: RuleState[] }) {
  return (
    <ol className="relative">
      {states.map(({ rule, status, reason }, i) => (
        <li
          key={rule.id}
          className="trace-row relative grid grid-cols-[2rem_1fr] gap-x-3.5 pb-5 last:pb-0"
          style={{ animationDelay: `${i * 70}ms` }}
        >
          {i < states.length - 1 && (
            <span
              aria-hidden
              className={cn(
                "absolute top-8 bottom-1 left-[0.9375rem] w-0.5 rounded-full",
                status === "pass" ? "bg-pass/40" : "bg-border",
              )}
            />
          )}
          <span
            className={cn(
              "relative z-10 mt-0.5 flex size-8 items-center justify-center rounded-full border text-xs font-bold",
              status === "pass" && "border-transparent bg-pass text-white",
              status === "fail" && "border-transparent bg-fail text-white",
              (status === "skipped" || status === "unknown") && "border-border text-muted-foreground",
              status === "pending" && "animate-pulse border-border text-muted-foreground",
            )}
          >
            {MARK[status] ?? i + 1}
          </span>
          <div className="min-w-0 pt-1">
            <p className={cn("font-semibold", status === "skipped" && "text-muted-foreground")}>
              {rule.title}
              <span className="sr-only"> ({LABEL[status]})</span>
            </p>
            {status === "fail" ? (
              <p className="mt-1.5 rounded-xl bg-fail/10 px-3 py-2 font-mono text-xs break-words text-[#b42318]">
                {reason}
              </p>
            ) : (
              <p className="mt-0.5 text-sm text-muted-foreground">{rule.detail}</p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
