import { QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { Route } from "./import";

vi.mock("~/hooks/use-is-online", () => ({ getIsOnline: () => true, useIsOnline: () => true }));

async function importError(respond: () => Promise<Response>) {
  const loader = Route.options.loader as unknown as (args: object) => Promise<unknown>;
  const api = { songs: { external: { import: { $post: respond } } } };
  return loader({ context: { api, queryClient: new QueryClient() }, deps: { search: {} } })
    .then(() => undefined, (error: Error) => error.message);
}
const fail = (status: number, message: string, code?: string) => async () =>
  Response.json({ status: "fail", failData: { message, code } }, { status });

it("gives the actual reason why an import failed", async () => {
  expect(await importError(fail(401, "Unauthorized"))).toBe("You must be logged in to import songs");
  expect(await importError(fail(502, "x", "SOURCE_UNAVAILABLE"))).toBe("Failed to fetch song from source website");
  expect(await importError(fail(502, "x", "IMPORT_ERROR"))).toBe("Could not extract lyrics from the source");
  expect(await importError(fail(409, "This page was already imported"))).toBe("This page was already imported");
  expect(await importError(fail(500, "Internal server error"))).toBe("Internal server error");
  expect(await importError(async () => { throw new TypeError("Failed to fetch"); })).toContain("Check your internet connection");
});
