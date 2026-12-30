/** A page of the app in a mode of its own, with the unsaved theme edits, where a click picks a color. */
import { useCallback, useEffect, useRef, useState } from "react";
import { enforceMode, pickAt, prepareFrame, scrollAt, showEdits, type Picked } from "./frame-dom";
import type { PartEdit } from "./store";
import type { Mode, Values } from "./tokens";

type AppFrameProps = {
  mode: Mode;
  src: string;
  /** At least; a frame made smaller to fit in gets taller, down to the end of the window. */
  size: { width: number; height: number };
  /** Every variable of the mode; for finding out which one paints a point. */
  tokens: Values;
  /** The edited variables. */
  values: Values;
  parts: PartEdit[];
  /** Clicks pick colors; otherwise the page works as usual, and only Ctrl+click does. */
  isPicking: boolean;
  onPick: (picked: Picked) => void;
  onLoad: (mode: Mode, doc: Document) => void;
  selected?: Element;
  others: Element[];
};

/** The tabs, buttons and text above and below the frames. */
const SPACE_AROUND = 230;

export function AppFrame({ mode, src, size, tokens, values, parts, isPicking, onPick, onLoad, selected, others }: AppFrameProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const cover = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<Document | null>(null);
  const [hovered, setHovered] = useState<Element | null>(null);
  const [scale, setScale] = useState(1);
  const height = Math.max(size.height, scale < 1 ? Math.round((window.innerHeight - SPACE_AROUND) / scale) : 0);
  // Outlines are measured while rendering; this renders them again.
  const [, setMoved] = useState(0);

  const box = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setScale(Math.min(1, entry.contentRect.width / size.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, [size.width]);

  const pick = (x: number, y: number) => {
    const picked = doc && pickAt(doc, mode, tokens, x, y);
    if (picked) onPick(picked);
  };
  const latestPick = useRef(pick);
  useEffect(() => {
    latestPick.current = pick;
  });

  const load = () => {
    const loaded = frame.current?.contentDocument;
    if (!loaded?.body) return;
    prepareFrame(loaded);
    enforceMode(loaded, mode);
    showEdits(loaded, values, parts);
    setDoc(loaded);
    setHovered(null);
    onLoad(mode, loaded);
  };

  useEffect(() => {
    if (!doc?.defaultView) return;
    enforceMode(doc, mode);
    // The app sets the mode of its own settings when they change.
    const observer = new MutationObserver(() => enforceMode(doc, mode));
    observer.observe(doc.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [doc, mode]);

  useEffect(() => {
    if (doc?.defaultView) showEdits(doc, values, parts);
  }, [doc, values, parts]);

  useEffect(() => {
    const view = doc?.defaultView;
    if (!view) return;
    const move = () => setMoved((n) => n + 1);
    // Ctrl+click also reaches what only exists while the page is used: hovered buttons, open menus.
    const intercept = (event: MouseEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.type === "click") latestPick.current(event.clientX, event.clientY);
    };
    const events = ["pointerdown", "mousedown", "pointerup", "mouseup", "click"] as const;
    view.addEventListener("scroll", move, true);
    view.addEventListener("resize", move);
    for (const name of events) view.addEventListener(name, intercept, true);
    return () => {
      view.removeEventListener("scroll", move, true);
      view.removeEventListener("resize", move);
      for (const name of events) view.removeEventListener(name, intercept, true);
    };
  }, [doc]);

  // Not onWheel: React's listener is passive and cannot keep /dev from scrolling.
  useEffect(() => {
    const element = cover.current;
    if (!element || !doc) return;
    const scroll = (event: WheelEvent) => {
      if (event.ctrlKey) return;
      event.preventDefault();
      scrollAt(doc, event.offsetX, event.offsetY, event.deltaX, event.deltaY);
    };
    element.addEventListener("wheel", scroll, { passive: false });
    return () => element.removeEventListener("wheel", scroll);
  }, [doc, isPicking]);

  return (
    <div ref={box} className="min-w-0">
      <div className="overflow-hidden rounded-lg border shadow-sm" style={{ width: size.width * scale, height: height * scale }}>
        <div className="relative origin-top-left" style={{ width: size.width, height, transform: `scale(${scale})` }}>
          <iframe ref={frame} src={src} title={`The app in ${mode} mode`} onLoad={load} className="block size-full border-0" />
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {others.map((element, i) => <Outline key={i} element={element} scale={scale} look="other" />)}
            {isPicking && hovered && <Outline element={hovered} scale={scale} look="hovered" />}
            {selected && <Outline element={selected} scale={scale} look="selected" />}
          </div>
          {isPicking && (
            <div
              ref={cover}
              data-testid={`pick-${mode}`}
              className="absolute inset-0 cursor-crosshair"
              onPointerMove={(e) => setHovered(doc?.elementFromPoint(e.nativeEvent.offsetX, e.nativeEvent.offsetY) ?? null)}
              onPointerLeave={() => setHovered(null)}
              onClick={(e) => pick(e.nativeEvent.offsetX, e.nativeEvent.offsetY)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/** Blue with a white edge in every theme, so that it cannot be mistaken for a part of the app. */
function Outline({ element, scale, look }: { element: Element; scale: number; look: "selected" | "hovered" | "other" }) {
  if (!element.isConnected) return null;
  const { left, top, width, height } = element.getBoundingClientRect();
  const line = (look === "selected" ? 2.5 : 1.5) / scale;
  return (
    <div
      className="absolute"
      style={{
        left, top, width, height,
        outline: `${line}px ${look === "other" ? "dashed" : "solid"} #2563eb`,
        boxShadow: look === "selected" ? `0 0 0 ${line * 2}px #fff` : undefined,
      }}
    />
  );
}
