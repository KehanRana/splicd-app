/**
 * Class strings shared by server and client components. They live outside the "use client"
 * modules because a server component cannot use plain values exported from one.
 */

export const inputClass =
  "h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-ink-3 " +
  "transition-colors duration-150 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 " +
  "aria-[invalid=true]:border-danger";

/** Money inputs print their figures like the docket does. */
export const moneyInputClass = `${inputClass} pl-7 text-right font-mono tabular-nums`;

export const primaryButtonClass =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-on-accent " +
  "transition-[background-color,transform] duration-150 ease-out hover:bg-accent-hover active:scale-[0.98] disabled:opacity-50";

export const secondaryButtonClass =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium text-ink " +
  "transition-[background-color,transform] duration-150 ease-out hover:bg-raised active:scale-[0.98] disabled:opacity-50";

export const errorTextClass = "mt-1 text-sm text-danger";

/** Solid red, for confirming something that can't be undone. */
export const dangerButtonClass =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-danger-fill px-4 text-sm font-medium text-white " +
  "transition-[filter,transform] duration-150 ease-out hover:brightness-95 active:scale-[0.98] disabled:opacity-50";
