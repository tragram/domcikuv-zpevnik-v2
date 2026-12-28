// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { withI18n } from "~/lib/test-i18n";
import { signIn } from "src/web/lib/auth-client";
import { SocialLogin } from "./SocialLogin";

vi.mock("src/web/lib/auth-client", () => ({ signIn: { social: vi.fn() } }));

let root: Root;
let container: HTMLElement;
const onStart = vi.fn(), onError = vi.fn();
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

it.each([
  ["a refusal", () => vi.mocked(signIn.social).mockResolvedValue({ error: "problem" } as never)],
  ["a lost connection", () => vi.mocked(signIn.social).mockRejectedValue("problem")],
])("reports %s", async (_, fail) => {
  fail();
  await act(async () => root.render(withI18n(
    <SocialLogin redirectURL="/target" disabled={false} onStart={onStart} onError={onError} />)));
  await act(async () => [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Google"))!.click());
  expect(onStart).toHaveBeenCalledOnce();
  expect(signIn.social).toHaveBeenCalledWith({ provider: "google", callbackURL: "/target" });
  expect(onError).toHaveBeenCalledExactlyOnceWith("problem");
});
