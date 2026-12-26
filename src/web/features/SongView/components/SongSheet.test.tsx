// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import SongSheet from "./SongSheet";

it("keeps its elements, with the layout set on them, until the song's HTML changes", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  const root = createRoot(container);
  const render = (title: string, html: string) =>
    act(async () => root.render(<section title={title}><SongSheet html={html} /></section>));
  const measure = () => container.querySelector(".strum-measure");

  await render("Old title", '<div class="strum-measure">a</div>');
  measure()?.classList.add("strum-measure--wrapped");
  await render("New title", '<div class="strum-measure">a</div>');
  expect(measure()?.classList.contains("strum-measure--wrapped")).toBe(true);

  await render("New title", '<div class="strum-measure">b</div>');
  expect(measure()?.outerHTML).toBe('<div class="strum-measure">b</div>');
  await act(async () => root.unmount());
});
