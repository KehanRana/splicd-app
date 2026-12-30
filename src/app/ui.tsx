import { ArrowRight } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { sectionLabelClass } from "./styles";

/** Shared presentational pieces from DESIGN.md. No state, so server and client can both use them. */

const AVATAR_TONES = 6;

/** The same person always gets the same soft colour, wherever they appear. */
function toneFor(name: string) {
  let hash = 0;
  for (const ch of name.trim().toLowerCase()) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return (hash % AVATAR_TONES) + 1;
}

export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const letters = words.length === 1 ? [...words[0]].slice(0, 1) : [[...words[0]][0], [...words[words.length - 1]][0]];
  return letters.join("").toUpperCase();
}

const SIZES = {
  xs: "h-5 w-5 text-[9px]",
  sm: "h-7 w-7 text-[11px]",
  md: "h-11 w-11 text-[15px]",
};

/** Initials in a soft circle. `ring` marks you. Decorative by default: say the name next to it. */
export function Avatar({ name, size = "sm", ring = false, className = "" }: {
  name: string;
  size?: keyof typeof SIZES;
  ring?: boolean;
  className?: string;
}) {
  const tone = toneFor(name);
  return (
    <span
      aria-hidden="true"
      style={{ background: `var(--av-${tone}-bg)`, color: `var(--av-${tone}-fg)` }}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold ${SIZES[size]} ${
        ring ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : ""
      } ${className}`}
    >
      {initials(name)}
    </span>
  );
}

/** Small overlapping avatars, e.g. who claimed an item. */
export function AvatarStack({ names, max = 4 }: { names: string[]; max?: number }) {
  const shown = names.slice(0, max);
  return (
    <span className="inline-flex items-center">
      {shown.map((name, i) => (
        <Avatar key={`${name}-${i}`} name={name} size="xs" className={`ring-2 ring-surface ${i > 0 ? "-ml-1" : ""}`} />
      ))}
      {names.length > max && <span className="ml-1 text-[11px] text-ink-3">+{names.length - max}</span>}
    </span>
  );
}

export function SectionLabel({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <h3 id={id} className={sectionLabelClass}>
      {children}
    </h3>
  );
}

/** The round cobalt arrow button, for "go on" actions like Done. Needs an aria-label. */
export function ArrowButton({ className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { "aria-label": string }) {
  return (
    <button
      type="button"
      {...props}
      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent transition-[background-color,transform] duration-150 ease-out hover:bg-accent-hover active:scale-95 disabled:opacity-40 ${className}`}
    >
      <ArrowRight size={20} strokeWidth={2} aria-hidden="true" />
    </button>
  );
}
