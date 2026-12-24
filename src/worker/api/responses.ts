import { Context } from "hono";
import { ContentfulStatusCode } from "hono/utils/http-status";

import { zValidator } from "@hono/zod-validator";
import { ValidationTargets } from "hono";
import { z, type ZodError, type ZodSchema } from "zod";

export const successJSend = <T>(
  c: Context,
  data: T,
  status: ContentfulStatusCode = 200,
) => {
  return c.json(
    {
      status: "success",
      data,
    },
    status,
  );
};

/** `successJSend` for `data` that is already serialized JSON (e.g. cached). */
export const successJSendRaw = <T>(c: Context, dataJson: string) =>
  c.body(`{"status":"success","data":${dataJson}}`, 200, {
    "Content-Type": "application/json",
  }) as unknown as ReturnType<typeof successJSend<T>>;

export const failJSend = (
  c: Context,
  message: string,
  status: ContentfulStatusCode = 400,
  code?: string,
) => {
  return c.json(
    {
      status: "fail",
      failData: {
        message,
        code,
      },
    },
    status,
  );
};

export const errorJSend = (
  c: Context,
  message: string,
  status: ContentfulStatusCode = 500,
  code?: string,
) => {
  return c.json(
    {
      status: "error",
      message,
      code,
    },
    status,
  );
};

export const itemNotFoundFail = (c: Context, item: string) => {
  return failJSend(
    c,
    `Referenced ${item} not found`,
    400,
    `${item.toUpperCase()}_NOT_FOUND`,
  );
};

export const songNotFoundFail = (c: Context) => {
  return itemNotFoundFail(c, "song");
};

export const errorFail = (c: Context, error: Error) => {
  return failJSend(c, error.message, 400, error.cause?.toString());
};

export const notLoggedInFail = (c: Context) => {
  return failJSend(
    c,
    "Log in to change your songbook",
    401,
    "NOT_LOGGED_IN",
  );
};

/** Query for reading account data: whose data the app believes it is asking for. */
export const accountQuerySchema = z.object({ userId: z.string().optional() });

/**
 * The browser may have been logged in as someone else in the meantime (another
 * tab), so the app must not save this answer under the account it asked for.
 */
export const accountChangedFail = (c: Context) =>
  failJSend(c, "You are logged in as someone else now", 409, "ACCOUNT_CHANGED");

/** One readable line for all problems found by zod. */
export const validationMessage = (
  error: Pick<ZodError, "issues">,
  target = "",
) =>
  error.issues
    .map(({ path, message }) => {
      const field = path.join(".") || target;
      return field ? `${field}: ${message}` : message;
    })
    .join("; ");

// convert zod responses to JSend
export const zValidatorJSend = ((
  target: keyof ValidationTargets,
  schema: ZodSchema,
) => {
  return zValidator(target, schema, (result, c) => {
    if (!result.success) {
      return failJSend(
        c,
        validationMessage(result.error, target),
        400,
        "VALIDATION_ERROR",
      );
    }
  });
}) as unknown as typeof zValidator;
