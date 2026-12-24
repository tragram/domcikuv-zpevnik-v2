import { expect, it, vi } from "vitest";

const signOut = vi.hoisted(() => vi.fn());
vi.mock("better-auth/react", () => ({ createAuthClient: () => ({ signOut }) }));

it("doesn't pretend to log out when the server refused", async () => {
  const { logoutUser } = await import("./auth-client");
  signOut.mockResolvedValueOnce({ data: null, error: { status: 500, message: "Internal server error" } });
  await expect(logoutUser()).rejects.toMatchObject({ status: 500 });
});
