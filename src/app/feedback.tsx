"use client";

import { Check, X } from "lucide-react";
import { type ReactNode, createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { dangerButtonClass, primaryButtonClass, secondaryButtonClass } from "./styles";

/**
 * In-page replacements for window.confirm(), window.prompt() and transient success messages.
 * Phones' in-app browsers (WhatsApp, Instagram) often block the native dialogs or show them
 * with the site's address as the title, so the app draws its own.
 */

type ConfirmOptions = {
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  /** "danger" for actions that delete or invalidate something. Cancel is focused first. */
  tone?: "default" | "danger";
};

type ShowTextOptions = {
  title: string;
  body?: ReactNode;
  text: string;
};

type DialogRequest =
  | ({ kind: "confirm"; resolve: (ok: boolean) => void } & ConfirmOptions)
  | ({ kind: "text"; resolve: () => void } & ShowTextOptions);

type Toast = { id: number; message: string };

type Feedback = {
  /** Asks a yes/no question. Resolves true only if the person confirms. */
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  /** Shows text selected and ready to copy by hand, for when the clipboard is blocked. */
  showText: (options: ShowTextOptions) => Promise<void>;
  /** A short message that confirms something worked. Disappears by itself. */
  toast: (message: string) => void;
};

const FeedbackContext = createContext<Feedback | null>(null);

export function useFeedback(): Feedback {
  const feedback = useContext(FeedbackContext);
  if (!feedback) throw new Error("useFeedback must be used inside <FeedbackProvider>");
  return feedback;
}

const TOAST_MS = 3000;
const MAX_TOASTS = 3;

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [request, setRequest] = useState<DialogRequest | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextToastId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const confirm = useCallback(
    (options: ConfirmOptions) => new Promise<boolean>((resolve) => setRequest({ kind: "confirm", resolve, ...options })),
    [],
  );
  const showText = useCallback(
    (options: ShowTextOptions) => new Promise<void>((resolve) => setRequest({ kind: "text", resolve, ...options })),
    [],
  );

  const dismissToast = useCallback((id: number) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((current) => current.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (message: string) => {
      const id = nextToastId.current++;
      setToasts((current) => [...current, { id, message }].slice(-MAX_TOASTS));
      timers.current.set(
        id,
        setTimeout(() => dismissToast(id), TOAST_MS),
      );
    },
    [dismissToast],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  // Open the native dialog whenever a request arrives. showModal() traps focus and makes the
  // rest of the page inert; Esc fires "cancel", which closes it with an empty returnValue.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!request || !dialog || dialog.open) return;
    dialog.showModal();
    // showModal() focuses the first control; move focus to the one this request wants.
    dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  }, [request]);

  function onClose() {
    const dialog = dialogRef.current;
    if (!request || !dialog) return;
    if (request.kind === "confirm") request.resolve(dialog.returnValue === "confirm");
    else request.resolve();
    dialog.returnValue = "";
    setRequest(null);
  }

  return (
    <FeedbackContext.Provider value={{ confirm, showText, toast }}>
      {children}

      <dialog
        ref={dialogRef}
        onClose={onClose}
        // A tap on the backdrop (the dialog element itself, outside its panel) cancels.
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        aria-labelledby="feedback-title"
        className="m-auto w-[calc(100%-32px)] max-w-sm rounded-xl border border-line bg-surface p-0 text-ink shadow-[0_8px_24px_rgba(0,0,0,0.12)] backdrop:bg-black/40"
      >
        {request && (
          <form method="dialog" className="flex flex-col gap-4 p-5">
            <div className="flex flex-col gap-2">
              <h2 id="feedback-title" className="text-base font-medium">
                {request.title}
              </h2>
              {request.body && <div className="text-sm text-ink-2">{request.body}</div>}
            </div>

            {request.kind === "text" && (
              <textarea
                readOnly
                value={request.text}
                rows={Math.min(8, Math.max(2, request.text.split("\n").length))}
                aria-label="Text to copy"
                // Focused and selected on open, so a long press offers Copy straight away.
                data-autofocus
                onFocus={(e) => e.currentTarget.select()}
                className="w-full resize-none rounded-lg border border-line-strong bg-raised p-3 font-mono text-sm text-ink focus:border-accent focus:outline-none"
              />
            )}

            <div className="flex justify-end gap-2">
              {request.kind === "confirm" ? (
                <>
                  <button
                    type="submit"
                    value="cancel"
                    data-autofocus={request.tone === "danger" ? true : undefined}
                    className={secondaryButtonClass}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    value="confirm"
                    data-autofocus={request.tone !== "danger" ? true : undefined}
                    className={request.tone === "danger" ? dangerButtonClass : primaryButtonClass}
                  >
                    {request.confirmLabel}
                  </button>
                </>
              ) : (
                <button type="submit" value="done" className={primaryButtonClass}>
                  Done
                </button>
              )}
            </div>
          </form>
        )}
      </dialog>

      <ol
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 px-4 pb-[max(16px,env(safe-area-inset-bottom))]"
      >
        {toasts.map((t) => (
          <li
            key={t.id}
            className="toast pointer-events-auto flex min-h-11 max-w-sm items-center gap-2 rounded-xl bg-ink py-2 pl-4 pr-2 text-sm text-bg shadow-[0_8px_24px_rgba(0,0,0,0.16)]"
          >
            <Check size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-bg/70" />
            <span className="min-w-0 flex-1">{t.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-bg/70 transition-colors duration-150 hover:text-bg"
            >
              <X size={16} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
    </FeedbackContext.Provider>
  );
}
