import type { DiagramTemplate } from "./types";

/** A canvas for technical diagrams, drawn by hand, from Mermaid code or by an AI agent. */
export const diagram: DiagramTemplate = {
  kind: "diagram",
  key: "diagram",
  name: "Diagram",
  description:
    "A canvas for flowcharts, sequence, class, state and entity diagrams and system sketches. Draw by hand or insert Mermaid code.",
  title: () => "",
};

/**
 * A diagram is a set of keys, one per element, so devices editing different
 * shapes both keep their changes: `el:<id>` an Excalidraw element as JSON,
 * `file:<id>` an image it shows (uploaded, or inline until it can be),
 * `mermaid:<id>` Mermaid code an agent sent, drawn by the next device that
 * opens the diagram, and `error:<id>` why such code could not be drawn. Each
 * key is its own `diagramValues` row. `text`, the diagram's words, stays in
 * the note's template values, which is what search and excerpts read.
 */
export const ELEMENT = "el:";
export const FILE = "file:";
export const MERMAID = "mermaid:";
export const MERMAID_ERROR = "error:";
export const TEXT = "text";

/** Each key is its own document, which Convex caps at 1 MB; this leaves some room. */
export const MAX_VALUE_CHARS = 900_000;

/** An image a diagram shows: `attachmentId` once uploaded, `dataURL` while only inline. */
export type StoredFile = { id: string; mimeType: string; created: number; attachmentId?: string; dataURL?: string };

/** The parts of an Excalidraw element this module and the agent tools read. */
export type SceneElement = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  index?: string | null;
  isDeleted?: boolean;
  text?: string;
  containerId?: string | null;
  [field: string]: unknown;
};

const entries = (values: Record<string, string>, prefix: string) =>
  Object.entries(values).filter(([key]) => key.startsWith(prefix)).map(([key, value]) => [key.slice(prefix.length), value] as const);

/** The diagram's elements, bottom to top. Elements without a place yet go on top, in id order. */
export function readElements(values: Record<string, string>): SceneElement[] {
  const elements = entries(values, ELEMENT).flatMap(([, json]) => {
    try { return [JSON.parse(json) as SceneElement]; } catch { return []; }
  });
  const place = (element: SceneElement) => element.index ?? "￿";
  return elements.sort((a, b) => (place(a) < place(b) ? -1 : place(a) > place(b) ? 1 : a.id < b.id ? -1 : 1));
}

/** The images a diagram stores, uploaded or inline. */
export const storedFiles = (values: Record<string, string>): StoredFile[] =>
  entries(values, FILE).flatMap(([, json]) => {
    try { return [JSON.parse(json) as StoredFile]; } catch { return []; }
  });

export const readMermaid = (values: Record<string, string>) =>
  entries(values, MERMAID).map(([id, code]) => ({ id, code })).sort((a, b) => (a.id < b.id ? -1 : 1));

export const readMermaidErrors = (values: Record<string, string>) => entries(values, MERMAID_ERROR).map(([, error]) => error);

/** The words on the diagram, for search and the note's excerpt. */
export const sceneText = (elements: readonly SceneElement[]) =>
  elements.filter((element) => element.type === "text" && !element.isDeleted && element.text)
    .map((element) => String(element.text).replace(/\s+/g, " ").trim()).join(" · ").slice(0, 5000);

/** The longest page an HTML element holds; its element's row stays well under Convex's 1 MB. */
export const MAX_PAGE_CHARS = 200_000;

/** The HTML page an element shows: Excalidraw's "iframe" elements render it, sandboxed, from `customData.generationData`. */
export function pageHtml(element: { type: string; customData?: unknown }) {
  if (element.type !== "iframe") return undefined;
  const data = (element.customData as { generationData?: { status?: string; html?: unknown } } | undefined)?.generationData;
  return data?.status === "done" && typeof data.html === "string" ? data.html : undefined;
}

/** What makes an element show `html`. */
export const pageData = (html: string) => ({ generationData: { status: "done" as const, html } });
