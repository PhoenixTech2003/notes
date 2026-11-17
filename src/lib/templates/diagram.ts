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
 * A diagram lives in its note's template values, one key per element, so
 * devices editing different shapes both keep their changes:
 * `el:<id>` an Excalidraw element as JSON, `file:<id>` an image it shows,
 * `mermaid:<id>` Mermaid code an agent sent, drawn by the next device that
 * opens the diagram, `error:<id>` why such code could not be drawn, and
 * `text` the diagram's words, which is what search and excerpts read.
 */
export const ELEMENT = "el:";
export const FILE = "file:";
export const MERMAID = "mermaid:";
export const MERMAID_ERROR = "error:";
export const TEXT = "text";

/** Template values hold at most 1024 keys and 600 KB; these leave some room. */
export const MAX_KEYS = 1000;
export const MAX_CHARS = 500_000;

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

export const readMermaid = (values: Record<string, string>) =>
  entries(values, MERMAID).map(([id, code]) => ({ id, code })).sort((a, b) => (a.id < b.id ? -1 : 1));

export const readMermaidErrors = (values: Record<string, string>) => entries(values, MERMAID_ERROR).map(([, error]) => error);

/** The words on the diagram, for search and the note's excerpt. */
export const sceneText = (elements: readonly SceneElement[]) =>
  elements.filter((element) => element.type === "text" && !element.isDeleted && element.text)
    .map((element) => String(element.text).replace(/\s+/g, " ").trim()).join(" · ").slice(0, 5000);
