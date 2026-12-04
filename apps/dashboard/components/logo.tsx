/** The mark is a name tree: one company node with two agent nodes under it, each on its own branch. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="9" fill="var(--primary)" />
      <path
        d="M16 11v4.5M16 15.5h-6v4.5M16 15.5h6v4.5"
        stroke="#fff"
        strokeOpacity=".7"
        strokeWidth="1.8"
        fill="none"
      />
      <circle cx="16" cy="9.5" r="3.5" fill="#fff" />
      <circle cx="10" cy="22.5" r="3" fill="#fff" />
      <circle cx="22" cy="22.5" r="3" fill="#fff" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark className="size-8" />
      <span className="text-[1.05rem] font-extrabold tracking-tight">Agent Fleet</span>
    </span>
  );
}
