/** A region on a template page, in PDF points from the page's top-left. */
export type FieldRect = {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

/** How a field's answer is written: ink as `#rrggbb`, size in points. Unset uses the form's defaults. */
type Ink = { color?: string };
type Lettering = Ink & { fontSize?: number };

/**
 * An editable spot on the printed form. Every value is stored as a string:
 * text as typed, a ticked box as "Yes", a choice as the chosen option.
 */
export type TemplateField =
  | ({
      kind: "text";
      id: string;
      label: string;
      rect: FieldRect;
      /** Printed character boxes: one character per box. */
      cells?: number;
      /** Keeps typed case; box fields are otherwise BLOCK letters. */
      anyCase?: boolean;
    } & Lettering)
  | ({ kind: "signature"; id: string; label: string; rect: FieldRect } & Lettering)
  | ({ kind: "check"; id: string; label: string; rect: FieldRect } & Ink)
  | ({
      kind: "choice";
      id: string;
      label: string;
      options: readonly { value: string; rect: FieldRect }[];
    } & Ink);

type TemplateInfo = {
  /** Stored on the note as `templateKey`; never renamed once released. */
  key: string;
  name: string;
  description: string;
  /** Title given to a note created from this template on `date`. */
  title: (date: Date) => string;
};

/** A printed form filled in on its page images and downloaded as a PDF. */
export type PdfTemplate = TemplateInfo & {
  kind: "pdf";
  /** The original PDF, filled in on download. */
  pdf: string;
  /** Page size in PDF points; field rects use the same units. */
  pageSize: { width: number; height: number };
  /** Rendered page images under `public/`, in page order. */
  pages: readonly { src: string; width: number; height: number }[];
  fields: readonly TemplateField[];
};

/** A list of to-do tasks shaped like the To-do app's entries. */
export type TasksTemplate = TemplateInfo & { kind: "tasks" };

/** A canvas of shapes, arrows and text, drawn by hand or from Mermaid code. */
export type DiagramTemplate = TemplateInfo & { kind: "diagram" };

export type Template = PdfTemplate | TasksTemplate | DiagramTemplate;
