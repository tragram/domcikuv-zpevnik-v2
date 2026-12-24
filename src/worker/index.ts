/// <reference types="../../worker-configuration.d.ts" />
import { and, eq, lt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { auth } from "./auth";
import adminApp, { adminOrTrustedMiddleware } from "./api/admin/admin";
import {
  coreGenerateIllustration,
  trustedGenerateRoute,
} from "./api/admin/illustrations";
import authApp from "./api/auth";
import editorApp from "./api/editor";
import favoritesApp from "./api/favorites";
import sessionSyncApp from "./api/sessions";
import songDBRoutes from "./api/songDB";
import youtubeApp from "./api/youtube";
import profileApp from "./api/userProfile";
import { buildApp } from "./api/utils";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { errorJSend, failJSend, validationMessage } from "./api/responses";
export { SessionSync } from "./durable-objects/SessionSync";
import * as schema from "src/lib/db/schema";
import { IllustrationGenerateSchema } from "src/lib/contracts/api-types"; // Or wherever your schema type lives

const app = buildApp();
const DAY_MS = 24 * 60 * 60 * 1000;

const publicReadPaths = new Set([
  "/api/songs",
  "/api/songs/incremental",
  "/api/songs/songbooks",
  "/api/session",
]);

export const route = app
  .basePath("/api")
  .use(async (c, next) => {
    c.set("db", drizzle(c.env.DB, { schema }));
    return next();
  })
  .route("/auth", authApp)
  .use(async (c, next) => {
    if (c.req.method === "GET" && publicReadPaths.has(c.req.path)) return next();

    const authInstance = auth(c.env, c.var.db);
    // Only the app's own get-session request may extend the session: it also
    // renews the cookie, which would get lost here.
    const session = await authInstance.api.getSession({
      headers: c.req.raw.headers,
      query: { disableRefresh: true },
    });
    if (session?.session) {
      c.set("SESSION", session.session);
      c.set("USER", session.user);
      // Once a day is precise enough, and saves a write on every request.
      const { id, lastLogin } = schema.user;
      c.executionCtx.waitUntil(c.var.db.update(schema.user)
        .set({ lastLogin: new Date() })
        .where(and(eq(id, session.user.id), lt(lastLogin, new Date(Date.now() - DAY_MS))))
        .execute());
    }
    return next();
  })
  .route("/songs", songDBRoutes)
  .route("/favorites", favoritesApp)
  .route("/editor", editorApp)
  .route("/youtube", youtubeApp)
  .route("/profile", profileApp)
  .route("/admin", adminApp)
  .route(
    "/illustrations",
    buildApp().use(adminOrTrustedMiddleware).route("/", trustedGenerateRoute),
  )
  .route("/session", sessionSyncApp)
  // These must stay on the exported `route`: basePath() returns a copy of the
  // app, so handlers registered on `app` itself would never run.
  .notFound((c) => failJSend(c, "Unknown API address", 404))
  .onError((err, c) => {
    console.error("Global Error Handler caught:", err);

    // Expected errors carry a message meant for the user.
    if (err instanceof HTTPException) {
      return errorJSend(c, err.message || "Request failed", err.status);
    }
    if (err instanceof z.ZodError) {
      return failJSend(c, validationMessage(err), 400, "VALIDATION_ERROR");
    }

    // Anything else can contain SQL or other internals; those stay in the log.
    return errorJSend(c, "Internal server error", 500);
  });

// Export the handlers for both HTTP and Queues
export default {
  // 1. Handle normal HTTP requests via Hono
  fetch: route.fetch,

  // 2. Handle background Queue messages
  async queue(
    batch: MessageBatch<IllustrationGenerateSchema>,
    env: Env,
    _ctx: ExecutionContext,
  ) {
    // Initialize the DB for the background worker (since it bypasses Hono middleware)
    const db = drizzle(env.DB, { schema });

    for (const message of batch.messages) {
      try {
        console.log(
          `Processing illustration generation for song: ${message.body.songId}`,
        );

        // Pass the env, db, and payload to your isolated logic
        await coreGenerateIllustration(env, db, message.body);

        // Acknowledge the message so it isn't retried
        message.ack();
      } catch (error) {
        console.error(
          `Queue generation failed for song ${message.body.songId}:`,
          error,
        );

        // If it fails, message.retry() puts it back in the queue to try again later
        // Cloudflare will automatically handle the backoff based on your wrangler.toml max_retries
        message.retry();
      }
    }
  },
};
