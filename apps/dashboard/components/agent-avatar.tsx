import { cn } from "@/lib/utils";

/** FNV-1a over the name: the same agent always gets the same colours. */
function hash(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** A gradient tile with the label's initial; hues stay in the cool range around the brand blue. */
export function AgentAvatar({
  name,
  size = "md",
  className,
}: {
  name: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const h = hash(name);
  const hue = 190 + (h % 90); // 190 (teal) .. 280 (violet)
  const turn = (h >> 8) % 60;
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center font-extrabold text-white select-none",
        size === "sm" && "size-10 rounded-xl text-base",
        size === "md" && "size-14 rounded-2xl text-xl",
        size === "lg" && "size-20 rounded-[1.5rem] text-3xl",
        className,
      )}
      style={{
        background: `linear-gradient(${135 + turn}deg, hsl(${hue} 85% 62%), hsl(${hue + 35} 80% 48%))`,
        boxShadow: "inset 0 0 0 1px rgb(255 255 255 / 0.18)",
      }}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}
