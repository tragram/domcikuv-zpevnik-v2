import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { AppDatabase } from "src/lib/db/database";
import { account, session, user, verification } from "src/lib/db/schema";

export const auth = (env: Env, db: AppDatabase) => {
  const baseURL = import.meta.env.DEV ? env.VITE_BASE_URL : env.PROD_BASE_URL;

  return betterAuth({
    baseURL,
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: { user, account, session, verification },
    }),
    secret: env.BETTER_AUTH_SECRET,
    emailAndPassword: {
      enabled: true,
    },
    session: { expiresIn: 60 * 60 * 24 * 90 },
    user: {
      deleteUser: {
        enabled: true,
      },
      // `input: false`: better-auth's public sign-up and update-user endpoints
      // must not write these. Without it any user could make themselves admin.
      // Changes go through /api/profile and /api/admin/users instead.
      additionalFields: {
        nickname: { type: "string", required: false, input: false },
        isFavoritesPublic: {
          type: "boolean",
          required: false,
          defaultValue: false,
          input: false,
        },
        isAdmin: {
          type: "boolean",
          required: false,
          defaultValue: false,
          input: false,
        },
        isTrusted: {
          type: "boolean",
          required: false,
          defaultValue: false,
          input: false,
        },
      },
    },
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        redirectURI: baseURL + "/api/auth/callback/google",
        // required for the YouTube playlist export feature
        accessType: "offline",
      },
      github: {
        clientId: env.GITHUB_CLIENT_ID,
        clientSecret: env.GITHUB_CLIENT_SECRET,
        redirectURI: baseURL + "/api/auth/callback/github",
      },
    },
  });
};
