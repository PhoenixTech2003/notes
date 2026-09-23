/** A region on a template page, in PDF points from the page's top-left. */
export type FieldRect = {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

/**
 * An editable spot on the printed form. Every value is stored as a string:
 * text as typed, a ticked box as "Yes", a choice as the chosen option.
 */
export type TemplateField =
  | {
      kind: "text";
      id: string;
      label: string;
      rect: FieldRect;
      /** Printed character boxes: one character per box. */
      cells?: number;
      /** Keeps typed case; box fields are otherwise BLOCK letters. */
      anyCase?: boolean;
    }
  | { kind: "signature"; id: string; label: string; rect: FieldRect }
  | { kind: "check"; id: string; label: string; rect: FieldRect }
  | {
      kind: "choice";
      id: string;
      label: string;
      options: readonly { value: string; rect: FieldRect }[];
    };

export type Template = {
  /** Stored on the note as `templateKey`; never renamed once released. */
  key: string;
  name: string;
  description: string;
  /** Title given to a note created from this template on `date`. */
  title: (date: Date) => string;
  /** The original PDF, filled in on download. */
  pdf: string;
  /** Page size in PDF points; field rects use the same units. */
  pageSize: { width: number; height: number };
  /** Rendered page images under `public/`, in page order. */
  pages: readonly { src: string; width: number; height: number }[];
  fields: readonly TemplateField[];
};
