// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { withI18n } from "~/lib/test-i18n";
import { useViewSettingsStore } from "../hooks/viewSettingsStore";
import { SetNicknameDialog } from "./SetNicknameDialog";

const profile = vi.hoisted(() => ({ name: "Reader", nickname: null as string | null, isFavoritesPublic: false }));
vi.mock("~/hooks/use-user-data", () => ({ useUserData: () => ({ userData: { profile } }) }));

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it.each([
  { change: "the first nickname starts live sharing", before: null, sharing: false, after: true },
  { change: "another nickname doesn't start it", before: "old", sharing: false, after: false },
  { change: "another nickname doesn't stop it", before: "old", sharing: true, after: true },
])("$change", async ({ before, sharing, after }) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ status: "success", data: {} })));
  profile.nickname = before;
  useViewSettingsStore.getState().actions.setShareSession(sharing);
  const onOpenChange = vi.fn();
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(withI18n(
    <QueryClientProvider client={new QueryClient()}>
      <SetNicknameDialog open onOpenChange={onOpenChange} />
    </QueryClientProvider>,
  )));
  const input = document.querySelector("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "reader");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => [...document.querySelectorAll("button")].find((b) => b.textContent === "Save")!.click());
  await vi.waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  expect(useViewSettingsStore.getState().shareSession).toBe(after);
  await act(async () => root.unmount());
});
