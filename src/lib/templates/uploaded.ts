import type { PdfTemplate, TemplateField } from "./types";

/** Notes made from an uploaded template store `upload:<template id>` as their `templateKey`. */
const PREFIX = "upload:";
export const uploadedTemplateKey = (id: string) => `${PREFIX}${id}`;
export const uploadedTemplateId = (key: string | null | undefined) =>
  key?.startsWith(PREFIX) ? key.slice(PREFIX.length) : null;

export type UploadedTemplate = {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  pdf: string;
  pageSize: PdfTemplate["pageSize"];
  pages: PdfTemplate["pages"];
  fields: TemplateField[];
};

/** "2 pages, 14 fields" */
export const templateCounts = ({ pages, fields }: { pages: readonly unknown[]; fields: readonly unknown[] }) =>
  `${pages.length} ${pages.length === 1 ? "page" : "pages"}, ${fields.length} ${fields.length === 1 ? "field" : "fields"}`;

/** An uploaded template in the same shape as the built-in PDF templates. */
export function toPdfTemplate(template: UploadedTemplate): PdfTemplate {
  return {
    kind: "pdf",
    key: uploadedTemplateKey(template.id),
    name: template.name,
    description: template.description || templateCounts(template),
    title: () => template.name,
    pdf: template.pdf,
    pageSize: template.pageSize,
    pages: template.pages,
    fields: template.fields,
  };
}
