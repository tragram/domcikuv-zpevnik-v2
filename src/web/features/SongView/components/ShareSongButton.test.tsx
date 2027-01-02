// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { withI18n } from "~/lib/test-i18n";
import ShareSongButton from "./ShareSongButton";

const sharing = vi.hoisted(() => ({ shareSession: false, toggleShareSession: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("~/components/ui/dropdown-menu", () => ({
  DropdownMenuLabel: () => null,
  DropdownMenuCheckboxItem: ({ children, checked, onCheckedChange }: { children: ReactNode; checked: boolean; onCheckedChange: () => void }) =>
    <div role="menuitemcheckbox" aria-checked={checked} onClick={onCheckedChange}>{children}</div>,
}));
vi.mock("~/hooks/use-is-online", () => ({ useIsOnline: () => true }));
vi.mock("src/web/hooks/use-enable-share-session-after-auth", () => ({ useEnableShareSessionAfterAuth: () => ({}) }));
vi.mock("../hooks/useShareSessionToggle", () => ({ useShareSessionToggle: () => sharing }));

async function withRow(nickname: string | null, shareSession: boolean, check: (row: HTMLElement, onEditNickname: () => void) => Promise<void>) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  sharing.shareSession = shareSession;
  sharing.toggleShareSession.mockClear();
  const onEditNickname = vi.fn();
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(withI18n(
    <ShareSongButton feedStatus={undefined} userData={{ profile: { id: "user", nickname } } as never} songId="song"
      onEditNickname={onEditNickname} />,
  )));
  await check(container.querySelector<HTMLElement>("[role=menuitemcheckbox]")!, onEditNickname);
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
}

it("asks for a nickname before sharing", () => withRow(null, true, async (row, onEditNickname) => {
  expect(row.textContent).toContain("Set a nickname to share");
  expect(row.getAttribute("aria-checked")).toBe("false");
  await act(async () => row.click());
  expect(onEditNickname).toHaveBeenCalledOnce();
  expect(sharing.toggleShareSession).not.toHaveBeenCalled();
}));

it("shows the address only while sharing", async () => {
  await withRow("reader", false, async (row) => expect(row.textContent).toContain("Your nickname: reader"));
  await withRow("reader", true, async (row) => expect(row.textContent).toContain("/feed/reader"));
});

it("changes the nickname without switching sharing", () => withRow("reader", false, async (row, onEditNickname) => {
  await act(async () => row.querySelector("button")!.click());
  expect(onEditNickname).toHaveBeenCalledOnce();
  expect(sharing.toggleShareSession).not.toHaveBeenCalled();
  await act(async () => row.click());
  expect(sharing.toggleShareSession).toHaveBeenCalledWith(true);
}));
