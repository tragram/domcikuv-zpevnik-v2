import { Hono } from "hono";
import type { Session, User } from "better-auth";
import { eq } from "drizzle-orm";
import { Context, Next } from "hono";
import { user } from "src/lib/db/schema";
import type { AppDatabase } from "src/lib/db/database";

export type AppEnv = {
  Bindings: Env;
  Variables: {
    SESSION: Session | null;
    USER: User | null;
    db: AppDatabase;
  };
};

export const buildApp = () => new Hono<AppEnv>();

export const trustedUserMiddleware = async (c: Context<AppEnv>, next: Next) => {
  const db = c.var.db;
  const userId = c.var.USER?.id;

  if (!userId) {
    return c.json(
      {
        status: "error",
        message: "Authentication required",
        code: "AUTH_REQUIRED",
      },
      401,
    );
  }

  const userRecord = await db
    .select({ isTrusted: user.isTrusted, isAdmin: user.isAdmin })
    .from(user)
    .where(eq(user.id, userId))
    .get();

  if (!userRecord) {
    return c.json(
      {
        status: "error",
        message: "User not found",
        code: "USER_NOT_FOUND",
      },
      404,
    );
  }

  if (import.meta.env.DEV || userRecord.isTrusted || userRecord.isAdmin) {
    return await next();
  }

  return c.json(
    {
      status: "error",
      message: "Admin or trusted user privileges required",
      code: "INSUFFICIENT_PRIVILEGES",
    },
    403,
  );
};
