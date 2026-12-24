import { createAuthClient } from "better-auth/react";
import { ACCOUNT_KEY, forgetAccount } from "./offline-records";
import { queryClient } from "./query-client";
import type { User, Session } from "better-auth";

export interface AppUser extends User {
  nickname?: string | null;
  isFavoritesPublic?: boolean | null;
  isAdmin?: boolean | null;
  isTrusted?: boolean | null;
}

export interface StandardAuthResponse {
  user: AppUser;
  session: Session;
}

export async function logoutUser() {
  // Without this, a failed sign-out looks done while the session is still valid.
  const { error } = await authClient.signOut();
  if (error) throw error;

  // This tab and the others then drop the account's data from memory (watchAccount).
  await forgetAccount();
  await queryClient.cancelQueries({ queryKey: ACCOUNT_KEY });
  queryClient.setQueryData(ACCOUNT_KEY, null);
}

export const authClient = createAuthClient();

export const { signIn, signUp, useSession, deleteUser } = authClient;
