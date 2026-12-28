import { Hono } from "hono";
import type { Session, User } from "better-auth";
import { eq } from "drizzle-orm";
import { Context, Next } from "hono";
import { user } from "src/lib/db/schema";
import type { AppDatabase } from "src/lib/db/database";
import { failJSend } from "./responses";

export type AppEnv = {
  Bindings: Env;
  Variables: {
    SESSION: Session | null;
    USER: User | null;
    db: AppDatabase;
  };
};

export const buildApp = () => new Hono<AppEnv>();

const requireRole = (allowTrusted: boolean) => async (c: Context<AppEnv>, next: Next) => {
  const userId = c.var.USER?.id;
  if (!userId) return failJSend(c, "Authentication required", 401, "AUTH_REQUIRED");

  // Read from the database, so that a removed role stops working right away.
  const roles = await c.var.db
    .select({ isAdmin: user.isAdmin, isTrusted: user.isTrusted })
    .from(user)
    .where(eq(user.id, userId))
    .get();
  if (!roles) return failJSend(c, "User not found", 404, "USER_NOT_FOUND");

  // In dev mode, any account may do everything
  if (import.meta.env.DEV || roles.isAdmin || (allowTrusted && roles.isTrusted)) return next();

  return failJSend(
    c,
    allowTrusted ? "Admin or trusted user privileges required" : "Admin privileges required",
    403,
    "INSUFFICIENT_PRIVILEGES",
  );
};

export const adminMiddleware = requireRole(false);
export const adminOrTrustedMiddleware = requireRole(true);
