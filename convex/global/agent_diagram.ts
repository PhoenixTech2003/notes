import { ConvexError, v, type Infer } from "convex/values";
import { internalMutation, type MutationCtx } from "../_generated/server";
import {
  diagram, ELEMENT, FILE, MAX_PAGE_CHARS, MERMAID, MERMAID_ERROR, TEXT, pageData, readElements, sceneText,
  type SceneElement,
} from "../../src/lib/templates/diagram";
import { liveNote, writeValues } from "./agent_edits";
import { readDiagram } from "./diagram_store";

/**
 * What the MCP diagram tools read and draw. Shapes are written as complete
 * Excalidraw elements, so the agent reads back what it drew straight away.
 * The server cannot measure text or run Mermaid, so text sizes are estimates
 * and Mermaid code waits under its own key; the next device to open the
 * diagram measures the text and draws the Mermaid.
 */

type Point = [number, number];
type Binding = { elementId: string; focus: number; gap: number } | null;
type Bound = { id: string; type: "arrow" | "text" };
type End = "startBinding" | "endBinding";

const style = {
  strokeColor: v.optional(v.string()),
  backgroundColor: v.optional(v.string()),
  strokeStyle: v.optional(v.union(v.literal("solid"), v.literal("dashed"), v.literal("dotted"))),
};
const box = { x: v.optional(v.number()), y: v.optional(v.number()), width: v.optional(v.number()), height: v.optional(v.number()) };
export const shapeValidator = v.object({
  id: v.optional(v.string()),
  type: v.union(
    v.literal("rectangle"), v.literal("ellipse"), v.literal("diamond"), v.literal("text"), v.literal("arrow"), v.literal("line"), v.literal("html"),
  ),
  text: v.optional(v.string()), html: v.optional(v.string()), from: v.optional(v.string()), to: v.optional(v.string()), ...box, ...style,
});
export const shapeChangeValidator = v.object({ id: v.string(), text: v.optional(v.string()), html: v.optional(v.string()), ...box, ...style });
type Shape = Infer<typeof shapeValidator>;
type ShapeChange = Infer<typeof shapeChangeValidator>;

const FONT_SIZE = 20;
const LINE_HEIGHT = 1.25;
const GAP = 6;
const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const checkPage = (html: string) => {
  if (!html.trim() || html.length > MAX_PAGE_CHARS) throw new ConvexError(`An html element's \`html\` is a page of up to ${MAX_PAGE_CHARS.toLocaleString("en")} characters`);
  return html;
};
const random = () => Math.floor(Math.random() * 2 ** 31);
const isLinear = (element: SceneElement) => element.type === "arrow" || element.type === "line";
const isLabel = (element: SceneElement) => element.type === "text" && !!element.containerId;
const bound = (element: SceneElement) => (element.boundElements as Bound[] | null) ?? [];
const lastPoint = (line: SceneElement) => (line.points as Point[]).at(-1) ?? [0, 0];
/** Roughly what the hand-drawn font takes up; devices measure it properly. */
const measure = (text: string) => {
  const lines = text.split("\n");
  return { width: Math.max(...lines.map(line => line.length)) * FONT_SIZE * 0.55, height: lines.length * FONT_SIZE * LINE_HEIGHT };
};
const center = (element: SceneElement): Point => isLinear(element)
  ? [element.x + lastPoint(element)[0] / 2, element.y + lastPoint(element)[1] / 2]
  : [element.x + element.width / 2, element.y + element.height / 2];
/** Where a line from the element's centre towards `toward` leaves its outline. */
function edge(element: SceneElement, toward: Point): Point {
  const [cx, cy] = center(element);
  const dx = toward[0] - cx, dy = toward[1] - cy;
  if (!dx && !dy) return [cx, cy];
  const w = element.width / 2 + GAP, h = element.height / 2 + GAP;
  const t = element.type === "ellipse" ? 1 / Math.hypot(dx / w, dy / h)
    : element.type === "diamond" ? 1 / (Math.abs(dx) / w + Math.abs(dy) / h)
    : Math.min(dx ? w / Math.abs(dx) : Infinity, dy ? h / Math.abs(dy) : Infinity);
  return [cx + dx * t, cy + dy * t];
}
/** The fractional index after `index`, as Excalidraw orders elements; devices repair any they find invalid. */
function indexAfter(index: string | null) {
  if (!index) return "a0";
  // "a" heads a one-digit whole part, "b" a two-digit one, and so on.
  const size = index.charCodeAt(0) - 95;
  if (size < 2 || size > 26 || index.length < size) return `${index}V`;
  const digits = [...index.slice(1, size)];
  for (let i = digits.length - 1; i >= 0; i--) {
    const digit = DIGITS.indexOf(digits[i]);
    if (digit < 61) return index[0] + digits.with(i, DIGITS[digit + 1]).join("");
    digits[i] = "0";
  }
  return String.fromCharCode(index.charCodeAt(0) + 1) + "0".repeat(size);
}

/** A diagram's elements, with the edits an agent can make and the values that store them. */
function openScene(values: Record<string, string>) {
  const elements = new Map(readElements(values).map(element => [element.id, element]));
  const changed = new Set<string>();
  const removed = new Set<string>();
  let top = [...elements.values()].reduce<string | null>((max, { index }) => (index && (!max || index > max) ? index : max), null);

  const get = (id: string) => {
    const element = elements.get(id);
    if (!element || element.isDeleted) throw new ConvexError(`The diagram has no element "${id}"; read_note lists its elements`);
    return element;
  };
  const touch = (element: SceneElement) => {
    element.version = (Number(element.version) || 0) + 1;
    element.versionNonce = random();
    element.updated = Date.now();
    changed.add(element.id);
  };
  const drop = (element: SceneElement) => {
    elements.delete(element.id);
    changed.delete(element.id);
    removed.add(element.id);
  };
  const unbind = (from: SceneElement, id: string) => {
    from.boundElements = bound(from).filter(other => other.id !== id);
    touch(from);
  };
  function create(id: string, type: string, shape: Omit<Shape, "type">, fields: Record<string, unknown>): SceneElement {
    const element: SceneElement = {
      id, type, x: shape.x ?? 0, y: shape.y ?? 0, width: shape.width ?? 0, height: shape.height ?? 0, angle: 0,
      strokeColor: shape.strokeColor ?? "#1e1e1e", backgroundColor: shape.backgroundColor ?? "transparent",
      fillStyle: "solid", strokeWidth: 2, strokeStyle: shape.strokeStyle ?? "solid", roughness: 1, opacity: 100,
      groupIds: [], frameId: null, index: top = indexAfter(top), roundness: null, seed: random(), version: 0, versionNonce: 0,
      isDeleted: false, boundElements: [], updated: 0, link: null, locked: false, ...fields,
    };
    elements.set(id, element);
    touch(element);
    return element;
  }
  const labelOf = (container: SceneElement) => {
    const id = bound(container).find(other => other.type === "text")?.id;
    return id ? elements.get(id) : undefined;
  };
  /** Writes `text` on a text element. `agent` asks the next device to measure it and centre it. */
  function write(element: SceneElement, text: string) {
    Object.assign(element, { text, originalText: text, ...measure(text), customData: { agent: true } });
    touch(element);
  }
  function placeLabel(container: SceneElement) {
    const label = labelOf(container);
    if (!label) return;
    const [x, y] = center(container);
    Object.assign(label, { x: x - label.width / 2, y: y - label.height / 2 });
    touch(label);
  }
  /** Sets, changes or (with "") removes the text written on a shape or along an arrow. */
  function setLabel(container: SceneElement, text: string) {
    let label = labelOf(container);
    if (!text) {
      if (label) { drop(label); unbind(container, label.id); }
      return;
    }
    if (!label) {
      const id = elements.has(`${container.id}-label`) || removed.has(`${container.id}-label`)
        ? `${container.id}-${crypto.randomUUID().slice(0, 8)}` : `${container.id}-label`;
      label = create(id, "text", { strokeColor: String(container.strokeColor) }, {
        fontSize: FONT_SIZE, fontFamily: 5, textAlign: "center", verticalAlign: "middle",
        containerId: container.id, autoResize: true, lineHeight: LINE_HEIGHT,
      });
      container.boundElements = [...bound(container), { type: "text", id }];
      touch(container);
    }
    write(label, text);
    placeLabel(container);
  }
  /** Runs a line straight between what it joins; an end that joins nothing stays where it is. */
  function route(line: SceneElement, from?: SceneElement | null, to?: SceneElement | null) {
    const joined = (end: End) => {
      const id = (line[end] as Binding)?.elementId;
      return id ? elements.get(id) : undefined;
    };
    from ??= joined("startBinding");
    to ??= joined("endBinding");
    const [dx, dy] = lastPoint(line);
    const free: { start: Point; end: Point } = { start: [line.x, line.y], end: [line.x + dx, line.y + dy] };
    const start = from ? edge(from, to ? center(to) : free.end) : free.start;
    const end = to ? edge(to, from ? center(from) : free.start) : free.end;
    Object.assign(line, {
      x: start[0], y: start[1], points: [[0, 0], [end[0] - start[0], end[1] - start[1]]],
      width: Math.abs(end[0] - start[0]), height: Math.abs(end[1] - start[1]),
    });
    touch(line);
    placeLabel(line);
  }
  const restyle = (element: SceneElement, { strokeColor, backgroundColor, strokeStyle }: ShapeChange | Shape) => {
    Object.assign(element, {
      ...(strokeColor ? { strokeColor } : {}), ...(backgroundColor ? { backgroundColor } : {}), ...(strokeStyle ? { strokeStyle } : {}),
    });
    const label = strokeColor && labelOf(element);
    if (label) { label.strokeColor = strokeColor; touch(label); }
  };

  return {
    add({ type, ...shape }: Shape) {
      const id = shape.id ?? `a${crypto.randomUUID().slice(0, 8)}`;
      if (!/^[\w-]{1,40}$/.test(id)) throw new ConvexError("An element `id` is up to 40 letters, digits, - or _");
      if (elements.has(id)) throw new ConvexError(`The diagram already has an element "${id}"; change it with update_diagram_elements`);
      const placed = shape.x !== undefined && shape.y !== undefined;
      if (type === "arrow" || type === "line") {
        const from = shape.from ? get(shape.from) : null, to = shape.to ? get(shape.to) : null;
        if ((!from || !to) && !placed)
          throw new ConvexError("An arrow or line needs `from` and `to`, or `x` and `y` for where it starts with `width` and `height` for how far it runs");
        const line = create(id, type, shape, {
          points: [[0, 0], [shape.width ?? 0, shape.height ?? 0]], lastCommittedPoint: null, roundness: { type: 2 },
          startBinding: null, endBinding: null, startArrowhead: null, endArrowhead: type === "arrow" ? "arrow" : null, elbowed: false,
        });
        // Excalidraw keeps arrows attached to shapes as they move; lines are only drawn between them.
        if (type === "arrow") for (const [end, target] of [["startBinding", from], ["endBinding", to]] as const) {
          if (!target) continue;
          line[end] = { elementId: target.id, focus: 0, gap: GAP };
          target.boundElements = [...bound(target), { type: "arrow", id }];
          touch(target);
        }
        route(line, from, to);
        if (shape.text) setLabel(line, shape.text);
        return id;
      }
      if (!placed) throw new ConvexError(`Give the ${type} an \`x\` and \`y\``);
      // Excalidraw shows an "iframe" element's page in a sandboxed frame, with scripts but without the app's origin.
      if (type === "html") {
        if (shape.html === undefined) throw new ConvexError("An html element needs `html`");
        if (shape.text) throw new ConvexError("An html element has no `text` label; put words in its page or in a text element");
        create(id, "iframe", { ...shape, width: shape.width ?? 800, height: shape.height ?? 600 }, { customData: pageData(checkPage(shape.html)) });
        return id;
      }
      if (type === "text") {
        if (!shape.text) throw new ConvexError("A text element needs `text`");
        write(create(id, type, shape, {
          fontSize: FONT_SIZE, fontFamily: 5, textAlign: "left", verticalAlign: "top", containerId: null, autoResize: true, lineHeight: LINE_HEIGHT,
        }), shape.text);
        return id;
      }
      const size = shape.text ? measure(shape.text) : { width: 0, height: 0 };
      const element = create(id, type, {
        ...shape, width: shape.width ?? Math.max(140, size.width + 40), height: shape.height ?? Math.max(70, size.height + 30),
      }, { roundness: type === "rectangle" ? { type: 3 } : type === "diamond" ? { type: 2 } : null });
      if (shape.text) setLabel(element, shape.text);
      return id;
    },
    change(change: ShapeChange) {
      const element = get(change.id);
      if (isLabel(element)) throw new ConvexError(`"${change.id}" is the label of "${element.containerId}"; set that element's \`text\` instead`);
      const page = element.type === "iframe";
      if (change.html !== undefined && !page) throw new ConvexError(`"${change.id}" is not an html element`);
      if (change.text !== undefined && page) throw new ConvexError(`"${change.id}" is an html element; change its \`html\` instead`);
      if (change.html !== undefined) element.customData = pageData(checkPage(change.html));
      restyle(element, change);
      if (isLinear(element)) {
        const [dx, dy] = lastPoint(element);
        Object.assign(element, { x: change.x ?? element.x, y: change.y ?? element.y, points: [[0, 0], [change.width ?? dx, change.height ?? dy]] });
        route(element);
        if (change.text !== undefined) setLabel(element, change.text);
        return;
      }
      Object.assign(element, {
        x: change.x ?? element.x, y: change.y ?? element.y, width: change.width ?? element.width, height: change.height ?? element.height,
      });
      touch(element);
      if (change.text !== undefined) {
        if (element.type !== "text") setLabel(element, change.text);
        else if (change.text) write(element, change.text);
        else throw new ConvexError("Delete a text element instead of emptying it");
      }
      placeLabel(element);
      for (const other of bound(element)) {
        const arrow = other.type === "arrow" && elements.get(other.id);
        if (arrow) route(arrow);
      }
    },
    /** Removes an element with its label. Arrows that joined it stay, let go of it. */
    remove(id: string) {
      const element = elements.get(id);
      if (!element) return;
      const label = labelOf(element);
      if (label) drop(label);
      for (const other of bound(element)) {
        const arrow = other.type === "arrow" && elements.get(other.id);
        if (!arrow) continue;
        for (const end of ["startBinding", "endBinding"] as const)
          if ((arrow[end] as Binding)?.elementId === id) arrow[end] = null;
        touch(arrow);
      }
      for (const end of ["startBinding", "endBinding"] as const) {
        const target = elements.get((element[end] as Binding)?.elementId ?? "");
        if (target) unbind(target, id);
      }
      const container = element.containerId && elements.get(element.containerId);
      if (container) unbind(container, id);
      drop(element);
    },
    clear() {
      for (const element of [...elements.values()]) drop(element);
    },
    /** The template values that store every edit made; "" clears a key. */
    values(): Record<string, string> {
      return {
        ...Object.fromEntries([...removed].map(id => [`${ELEMENT}${id}`, ""])),
        ...Object.fromEntries([...changed].map(id => [`${ELEMENT}${id}`, JSON.stringify(elements.get(id))])),
        [TEXT]: sceneText([...elements.values()]),
      };
    },
  };
}

async function openDiagram(ctx: MutationCtx, ownerId: string, noteId: string) {
  const note = await liveNote(ctx, ownerId, noteId);
  if (note.templateKey !== diagram.key) throw new ConvexError("That note isn't a diagram");
  // Keys left in the note's values from before diagrams had their own rows count until they are rewritten.
  const values = { ...note.templateValues, ...(await readDiagram(ctx, note._id)) };
  return { note, values, scene: openScene(values) };
}
/** Diagram keys go to their own rows on the way through; `text` stays on the note. */
const save = (ctx: MutationCtx, note: Awaited<ReturnType<typeof liveNote>>, patch: Record<string, string>) => writeValues(ctx, note, patch);

export const draw = internalMutation({
  args: {
    ownerId: v.string(), noteId: v.string(), clear: v.optional(v.boolean()),
    mermaid: v.optional(v.string()), elements: v.optional(v.array(shapeValidator)),
  },
  returns: v.array(v.string()),
  handler: async (ctx, { ownerId, noteId, clear, mermaid, elements = [] }) => {
    const { note, values, scene } = await openDiagram(ctx, ownerId, noteId);
    if (mermaid !== undefined && (!mermaid.trim() || mermaid.length > 20_000)) throw new ConvexError("Send up to 20,000 characters of Mermaid code");
    // Errors from earlier Mermaid code have been read by now; with `clear`, so have its files and unread code.
    const stale = Object.keys(values).filter(key =>
      key.startsWith(MERMAID_ERROR) || (clear && (key.startsWith(MERMAID) || key.startsWith(FILE))));
    if (clear) scene.clear();
    // Shapes first, so an arrow can join a shape listed after it.
    const ids = new Map<Infer<typeof shapeValidator>, string>();
    for (const linear of [false, true])
      for (const shape of elements)
        if ((shape.type === "arrow" || shape.type === "line") === linear) ids.set(shape, scene.add(shape));
    await save(ctx, note, {
      ...Object.fromEntries(stale.map(key => [key, ""])),
      ...scene.values(),
      // Keys sort by time, so devices draw several pieces of code in the order they were sent.
      ...(mermaid ? { [`${MERMAID}${Date.now().toString(36)}${crypto.randomUUID().slice(0, 4)}`]: mermaid } : {}),
    });
    return elements.map(shape => ids.get(shape)!);
  },
});

export const change = internalMutation({
  args: { ownerId: v.string(), noteId: v.string(), elements: v.array(shapeChangeValidator) },
  returns: v.null(),
  handler: async (ctx, { ownerId, noteId, elements }) => {
    const { note, scene } = await openDiagram(ctx, ownerId, noteId);
    for (const element of elements) scene.change(element);
    await save(ctx, note, scene.values());
    return null;
  },
});

export const erase = internalMutation({
  args: { ownerId: v.string(), noteId: v.string(), ids: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, { ownerId, noteId, ids }) => {
    const { note, scene } = await openDiagram(ctx, ownerId, noteId);
    for (const id of ids) scene.remove(id);
    await save(ctx, note, scene.values());
    return null;
  },
});
