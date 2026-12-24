// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiException } from "src/lib/contracts/jsend";
import { withI18n } from "~/lib/test-i18n";
import { SongLoaderErrorComponent } from "./song-loader";

vi.mock("src/web/lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...await importOriginal<typeof import("@tanstack/react-router")>(),
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
  useLoaderDeps: () => ({}),
  useParams: () => ({ songId: "my-song" }),
  useRouter: () => ({ invalidate: vi.fn() }),
}));

beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(() => vi.unstubAllGlobals());

async function textFor(error: unknown) {
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(withI18n(<SongLoaderErrorComponent from="/song/$songId" error={error} />)));
  const text = container.textContent;
  await act(async () => root.unmount());
  return text;
}

it("says why a song didn't load", async () => {
  const missing = await textFor(new ApiException("Song not found", 404, "SONG_NOT_FOUND"));
  expect(missing).toContain("could not be found");
  expect(missing).not.toContain("Try again");

  const denied = await textFor(new ApiException("This draft is private", 403, "PRIVATE"));
  expect(denied).toContain("You don’t have access to this song");
  expect(denied).toContain("This draft is private");

  // The last one is what a proxy or a Wi-Fi login page can answer.
  for (const error of [new TypeError("Failed to fetch"), new ApiException("Internal server error", 500), new ApiException("Unexpected response", 404)]) {
    const failed = await textFor(error);
    expect(failed).toContain("Couldn’t load the song");
    expect(failed).toContain("Try again");
    expect(failed).not.toContain("not found");
  }
  expect(await textFor(new TypeError("Failed to fetch"))).toContain("Check your internet connection");
});
