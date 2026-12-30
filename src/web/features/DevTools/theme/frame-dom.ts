/**
 * Works inside a page of the app shown in a frame: finds out which theme
 * variables paint a point, and shows edits there.
 *
 * To find the variable behind a color, each one is changed for a moment on the
 * children of <body>, and the elements whose color reacts are using it. The
 * variables derived from it do not react, because main.css computes them on
 * <body>, so exactly the one named in the element's own styles is found.
 *
 * Elements of a frame belong to another window: no `instanceof` here.
 */
import { colorNames, type Mode, type Values } from "./tokens";
import type { PartEdit } from "./store";
import { toRgba, type Rgba } from "./rgba";
import type { LayerKind } from "./palette";

type Pseudo = "::before" | "::after";
const PSEUDOS: Pseudo[] = ["::before", "::after"];

export type Layer = {
  kind: LayerKind;
  /** The variable that paints it; none for colors that are not part of the theme. */
  token?: string;
  rgba: Rgba;
  property: string;
  /** The element that has the color set; missing for a variable picked from the list. */
  element?: Element;
  /** If the color is that of its ::before or ::after, such as the bar beside a verse. */
  pseudo?: Pseudo;
  /** The React component it is in. */
  component: string;
  /** A picture, whose color is not known. */
  isPicture?: boolean;
};
export type Picked = {
  mode: Mode;
  title: string;
  /** What is visible at the point, from the top. */
  layers: Layer[];
  /** Where the click was, and the layer it was on; missing for a variable picked from the list. */
  point?: { x: number; y: number; layer: number };
};

const setStyle = (doc: Document, id: string, css: string) => {
  let style = doc.getElementById(id);
  if (!style) {
    style = doc.createElement("style");
    style.id = id;
    // After everything in <head>, where the app may still add styles.
    doc.documentElement.appendChild(style);
  }
  if (style.textContent !== css) style.textContent = css;
};

/** Hides the dev tools' buttons, and turns transitions off: a color must be readable right after a change. */
export const prepareFrame = (doc: Document) =>
  setStyle(doc, "theme-studio-setup", `
    .TanStackRouterDevtools, .tsqd-parent-container, vite-plugin-checker-error-overlay { display: none !important; }
    *, *::before, *::after { transition: none !important; }`);

/** Puts a page into a mode, whatever the app's own setting is. */
export function enforceMode(doc: Document, mode: Mode) {
  const { classList } = doc.documentElement;
  const wanted = mode.split(" ");
  for (const name of ["light", "dark", "high-contrast"]) {
    if (classList.contains(name) !== wanted.includes(name)) classList.toggle(name, wanted.includes(name));
  }
}

/**
 * Shows edits: variables above every block of main.css, but below the inline
 * --brand of songs from other websites, and other colors for single parts.
 */
export function showEdits(doc: Document, values: Values, parts: PartEdit[]) {
  const variables = Object.entries(values).map(([name, value]) => `${name}: ${value};`).join(" ");
  setStyle(doc, "theme-studio-edits", `:root:root:root, :root:root:root body { ${variables} }`);
  setStyle(doc, "theme-studio-parts", parts
    .map((part) => `:root:root:root ${part.selector} { ${part.property}: ${part.to} !important; }`)
    .join("\n"));
}

const SIDES = ["top", "right", "bottom", "left"];
/** With its element, or without for the element itself. */
const pseudoKey = (pseudo: Pseudo) => `background-color${pseudo}`;
const PROPERTIES = ["color", "background-color", "stroke", "fill", ...SIDES.map((side) => `border-${side}-color`), "outline-color"];

/** Which variable each color property of the elements uses directly. */
function probe(doc: Document, tokens: string[], elements: Element[]): Map<Element, Record<string, string>> {
  const view = doc.defaultView!;
  const styles = elements.map((element) => ({
    own: view.getComputedStyle(element),
    pseudos: PSEUDOS.map((pseudo) => view.getComputedStyle(element, pseudo)),
  }));
  const read = () => styles.map(({ own, pseudos }) => [
    ...PROPERTIES.map((property) => own.getPropertyValue(property)),
    ...pseudos.map((style) => style.backgroundColor),
  ]);
  const keys = [...PROPERTIES, ...PSEUDOS.map(pseudoKey)];
  // Without the edits of single parts: they hide what the code uses.
  const parts = doc.getElementById("theme-studio-parts");
  parts?.setAttribute("media", "not all");
  const before = read();
  const found = new Map(elements.map((element) => [element, {} as Record<string, string>]));
  for (const token of tokens) {
    setStyle(doc, "theme-studio-probe", `body > * { ${token}: rgb(1 2 3) !important; }`);
    read().forEach((colors, i) => colors.forEach((color, j) => {
      if (color !== before[i][j]) found.get(elements[i])![keys[j]] ??= token;
    }));
  }
  setStyle(doc, "theme-studio-probe", "");
  parts?.removeAttribute("media");
  return found;
}

const isSvg = (element: Element) => element.namespaceURI === "http://www.w3.org/2000/svg";
const isField = (element: Element) => ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName);
const hasOwnText = (element: Element) =>
  isField(element) || Array.from(element.childNodes).some((node) => node.nodeType === 3 && !!node.textContent?.trim());

/** Whether the point is on the element's own text, and not only on its padding. */
function isOnText(element: Element, x: number, y: number): boolean {
  if (isField(element)) return true;
  const range = element.ownerDocument.createRange();
  return Array.from(element.childNodes).some((node) => {
    if (node.nodeType !== 3 || !node.textContent?.trim()) return false;
    range.selectNodeContents(node);
    return Array.from(range.getClientRects()).some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
  });
}

const isOnEdge = (element: Element, x: number, y: number) => {
  const { left, right, top, bottom } = element.getBoundingClientRect();
  return Math.min(x - left, right - x, y - top, bottom - y) <= 2;
};

function opacityOf(element: Element): number {
  let opacity = 1;
  for (let e: Element | null = element; e; e = e.parentElement) {
    opacity *= +element.ownerDocument.defaultView!.getComputedStyle(e).opacity;
  }
  return opacity;
}

const GENERIC = /^(Primitive|Slot|Slottable|Presence|FocusScope|DismissableLayer|Popper|Portal|Provider|Context|Comp$|Match|Outlet|Router|Suspense|SafeFragment|CatchBoundary|Link$)|Provider$|Impl$/;
type Fiber = { type: unknown; return: Fiber | null };
/** Also of memo() and forwardRef(), which wrap the component. */
function typeName(type: unknown): string | undefined {
  if (!type || typeof type === "string") return undefined;
  const { displayName, name, render, type: inner } = type as { displayName?: string; name?: string; render?: unknown; type?: unknown };
  return displayName || name || typeName(render) || typeName(inner);
}
/** The names of the React components around an element, innermost first. */
function componentNames(element: Element): string[] {
  const key = Object.keys(element).find((name) => name.startsWith("__reactFiber$"));
  const names: string[] = [];
  let fiber = key ? (element as unknown as Record<string, Fiber | null>)[key] : null;
  for (; fiber && names.length < 3; fiber = fiber.return) {
    // Vite numbers names that a module has twice.
    const name = typeName(fiber.type)?.replace(/\d+$/, "");
    if (name && /^[A-Z]/.test(name) && !GENERIC.test(name) && !names.includes(name)) names.push(name);
  }
  return names;
}
const componentOf = (element: Element): string => {
  // Generated HTML (the chords of a song) has no components of its own.
  for (let e: Element | null = element; e; e = e.parentElement) {
    const [name] = componentNames(e);
    if (name) return name;
  }
  return "Page";
};

/** Everything visible at a point of the page, from the top down to the first solid color. */
export function pickAt(doc: Document, mode: Mode, values: Values, x: number, y: number): Picked | undefined {
  const view = doc.defaultView!;
  const { body } = doc;
  // Also what lets clicks through, such as the pill of a switch.
  setStyle(doc, "theme-studio-hit", "* { pointer-events: auto !important; }");
  const hit = doc.elementsFromPoint(x, y).filter((element) => element !== doc.documentElement && opacityOf(element) > 0.01);
  // <body> comes before what has a negative z-index, such as the picture behind
  // a song, but its color is painted below everything.
  const stack = [...hit.filter((element) => element !== body), ...hit.filter((element) => element === body)];
  setStyle(doc, "theme-studio-hit", "");
  if (!stack.length) return undefined;

  const topSvg = stack[0].closest("svg");
  let text: Element | null | undefined = topSvg ?? stack.find((element) => isOnText(element, x, y));
  const isTextHit = !!text;
  // The padding of a button or a row: its label counts, the text of a whole list does not.
  if (!text && hasOwnText(stack[0])) text = stack[0];
  text ??= (() => {
    const button = stack[0].closest("button, a, label, summary, [role=button], th");
    return button && [button, ...button.querySelectorAll("*")].find((e) => hasOwnText(e) || e.tagName === "svg");
  })();

  const ancestors: Element[] = [];
  for (let e = text; e && e !== body; e = e.parentElement) ancestors.push(e);
  const inPage = stack.filter((element) => element !== body);
  const paint = probe(doc, colorNames(values), [...new Set([...inPage, ...ancestors])]);

  const layers: Layer[] = [];
  const add = (layer: Omit<Layer, "component" | "rgba">, color: string) => {
    const rgba = toRgba(color);
    rgba[3] = Math.round(rgba[3] * opacityOf(layer.element!));
    layers.push({ ...layer, rgba, component: componentOf(layer.element!) });
    return rgba;
  };

  if (text) {
    const used = paint.get(text) ?? {};
    const style = view.getComputedStyle(text);
    const property = isSvg(text) && !used.color ? (["stroke", "fill"].find((p) => used[p]) ?? "color") : "color";
    let token: string | undefined = used[property];
    let owner = text;
    if (property === "color" && token) {
      // Up to the element that sets the color for everything in it.
      while (owner.parentElement && paint.get(owner.parentElement)?.color === token) owner = owner.parentElement;
    } else if (!token && style.color === view.getComputedStyle(body).color) {
      token = "--foreground";
      owner = body;
    }
    add({ kind: "text", token, property, element: owner }, style.getPropertyValue(property));
    // Under the picked text, not under whatever covers the padding.
    layers[0].component = componentOf(text);
  }

  for (const element of stack) {
    const style = view.getComputedStyle(element);
    const used = paint.get(element) ?? {};
    const addBorder = () => {
      const side = SIDES.find((s) => parseFloat(style.getPropertyValue(`border-${s}-width`)) > 0);
      if (side && !isSvg(element) && toRgba(style.getPropertyValue(`border-${side}-color`))[3] > 0) {
        const property = `border-${side}-color`;
        add({ kind: "border", token: used[property], property: "border-color", element }, style.getPropertyValue(property));
      } else if (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0 && toRgba(style.outlineColor)[3] > 0) {
        add({ kind: "border", token: used["outline-color"], property: "outline-color", element }, style.outlineColor);
      }
    };
    const isPicture = ["IMG", "VIDEO", "CANVAS", "IFRAME"].includes(element.tagName) || style.backgroundImage !== "none";
    // The border first only for a click on it, which takes some aim.
    const isEdge = isOnEdge(element, x, y);
    if (isEdge) addBorder();
    let isSolid = isPicture;
    for (const pseudo of PSEUDOS) {
      const { content, backgroundColor } = view.getComputedStyle(element, pseudo);
      if (content === "none" || content === "normal" || toRgba(backgroundColor)[3] === 0) continue;
      add({ kind: "fill", token: used[pseudoKey(pseudo)], property: "background-color", element, pseudo }, backgroundColor);
    }
    if (isPicture) {
      layers.push({ kind: "fill", rgba: [128, 128, 128, 255], property: "background-color", element, component: componentOf(element), isPicture });
    } else if (toRgba(style.backgroundColor)[3] > 0) {
      const token = element === body ? "--background" : used["background-color"];
      isSolid = add({ kind: "fill", token, property: "background-color", element }, style.backgroundColor)[3] >= 250;
    }
    if (!isEdge) addBorder();
    if (isSolid) break;
  }

  const words = (text && (text as HTMLElement).innerText?.trim()) || (stack[0].closest("button, a")?.getAttribute("aria-label") ?? "");
  const component = componentOf(text ?? stack[0]);
  // Beside the text, the click was on the surface.
  const surface = isTextHit ? -1 : layers.findIndex((layer) => layer.kind !== "text" && layer.token);
  const layer = surface >= 0 ? surface : Math.max(0, layers.findIndex((l) => l.token));
  return { mode, title: words && words.length < 40 ? `${component}: “${words}”` : component, layers, point: { x, y, layer } };
}

const isVisible = (element: Element, view: Window) => {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 && rect.top < view.innerHeight && rect.left < view.innerWidth;
};

/** The visible elements that a variable paints: where a change of it shows. */
export function elementsUsing(doc: Document, token: string): Element[] {
  const view = doc.defaultView!;
  const { body } = doc;
  const elements = Array.from(body.querySelectorAll("*")).filter((element) => element.tagName !== "STYLE" && isVisible(element, view));
  const paint = probe(doc, [token], elements);
  return elements.filter((element) => {
    const used = paint.get(element)!;
    const style = view.getComputedStyle(element);
    if (used["background-color"]) return true;
    if (PSEUDOS.some((pseudo) => used[pseudoKey(pseudo)] && view.getComputedStyle(element, pseudo).content !== "none")) return true;
    if (SIDES.some((side) => used[`border-${side}-color`] && parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0)) return true;
    if (used["outline-color"] && style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0 && toRgba(style.outlineColor)[3] > 0) return true;
    return !!(used.color || used.stroke || used.fill) && (element.tagName === "svg" || hasOwnText(element));
  });
}

/** The elements of the same kind: with the same classes, in the same place of the page's structure. */
export function selectorFor(element: Element, pseudo = ""): string {
  const path: string[] = [];
  for (let e: Element | null = element; e && e !== element.ownerDocument.body; e = e.parentElement) {
    const classes = e.getAttribute("class");
    const tag = e.tagName.toLowerCase();
    path.unshift(classes ? `${tag}[class=${JSON.stringify(classes)}]` : tag);
    if (classes) break;
  }
  return path.join(" > ") + pseudo;
}

/** The colors of the layers after an edit. */
export function refreshLayers(layers: Layer[]): Layer[] {
  return layers.map((layer) => {
    const { element, property } = layer;
    // No view: the frame has another page by now.
    const view = element?.ownerDocument.defaultView;
    if (!view || !element.isConnected || layer.isPicture) return layer;
    const style = view.getComputedStyle(element, layer.pseudo);
    const rgba = toRgba(style.getPropertyValue(property === "border-color" ? "border-top-color" : property));
    rgba[3] = Math.round(rgba[3] * opacityOf(element));
    return { ...layer, rgba };
  });
}

/** The scrollable box a wheel turn at a point moves. */
export function scrollAt(doc: Document, x: number, y: number, dx: number, dy: number) {
  const view = doc.defaultView!;
  for (let e = doc.elementFromPoint(x, y); e; e = e.parentElement) {
    const canScroll = e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(view.getComputedStyle(e).overflowY);
    if (canScroll && e !== doc.body && e !== doc.documentElement) {
      const before = e.scrollTop;
      e.scrollBy(dx, dy);
      if (e.scrollTop !== before) return;
    }
  }
  view.scrollBy(dx, dy);
}
