/**
 * Class strings shared by server and client components (DESIGN.md). They live outside the
 * "use client" modules because a server component cannot use plain values exported from one.
 */

/** Inputs sit on the muted fill with no border, and show the accent ring when focused. */
export const inputClass =
  "h-12 w-full rounded-xl border border-transparent bg-raised px-4 text-base text-ink placeholder:text-ink-3 " +
  "transition-[border-color,box-shadow] duration-150 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 " +
  "aria-[invalid=true]:border-danger";

export const moneyInputClass = `${inputClass} pl-8 text-right tabular-nums`;

/** The single main action on a screen: a cobalt pill. */
export const primaryButtonClass =
  "inline-flex h-12 items-center justify-center gap-2 rounded-full bg-accent px-6 text-[15px] font-semibold text-on-accent " +
  "transition-[background-color,transform] duration-150 ease-out hover:bg-accent-hover active:scale-[0.98] disabled:opacity-50";

/** Everything else: a quiet pill on the muted fill. */
export const secondaryButtonClass =
  "inline-flex h-11 items-center justify-center gap-2 rounded-full bg-raised px-5 text-sm font-semibold text-ink " +
  "transition-[background-color,transform] duration-150 ease-out hover:bg-line active:scale-[0.98] disabled:opacity-50";

/** Inline text actions like "Copy link": accent text, no box. */
export const linkButtonClass =
  "inline-flex min-h-11 items-center text-sm font-semibold text-accent-ink underline-offset-2 hover:underline";

/** Uppercase group labels like PENDING and PAID. */
export const sectionLabelClass = "text-[11px] font-semibold uppercase tracking-wider text-ink-3";

export const errorTextClass = "mt-1 text-sm text-danger";

/** Solid red, for confirming something that can't be undone. */
export const dangerButtonClass =
  "inline-flex h-12 items-center justify-center gap-2 rounded-full bg-danger-fill px-6 text-[15px] font-semibold text-white " +
  "transition-[filter,transform] duration-150 ease-out hover:brightness-95 active:scale-[0.98] disabled:opacity-50";
