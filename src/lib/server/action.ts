import "server-only";

import { z } from "zod";

export type ActionErrorCode =
  | "invalid_input"
  | "unauthorized"
  | "not_found"
  | "conflict"
  | "rate_limited"
  | "server_error";

/** What every server action returns, so forms can show field errors without try/catch. */
export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: ActionErrorCode; message: string; fieldErrors?: Record<string, string[]> };

export class ActionError extends Error {
  constructor(
    readonly code: ActionErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/** Postgres error codes we turn into friendly messages. */
const PG_UNIQUE_VIOLATION = "23505";
const PG_FOREIGN_KEY_VIOLATION = "23503";

/**
 * Validates `input` with `schema`, runs `handler`, and converts any failure into an
 * ActionResult. Unexpected errors are logged and returned as a generic message, so database
 * details never reach the browser.
 */
export async function runAction<S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  handler: (data: z.infer<S>) => Promise<T>,
): Promise<ActionResult<T>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const { formErrors, fieldErrors } = z.flattenError(parsed.error);
    return {
      ok: false,
      code: "invalid_input",
      message: formErrors[0] ?? "Please check the highlighted fields.",
      fieldErrors: fieldErrors as Record<string, string[]>,
    };
  }

  try {
    return { ok: true, data: await handler(parsed.data) };
  } catch (error) {
    if (error instanceof ActionError) return { ok: false, code: error.code, message: error.message };

    const pgCode = (error as { code?: unknown } | null)?.code;
    if (pgCode === PG_UNIQUE_VIOLATION) {
      return { ok: false, code: "conflict", message: "That already exists on this bill." };
    }
    if (pgCode === PG_FOREIGN_KEY_VIOLATION) {
      return { ok: false, code: "not_found", message: "That item or person is no longer on this bill." };
    }

    console.error("Server action failed", error);
    return { ok: false, code: "server_error", message: "Something went wrong. Please try again." };
  }
}
