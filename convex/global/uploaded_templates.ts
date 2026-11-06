import { ConvexError, type Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import type { templateFieldValidator } from "../validators";

export const MAX_TEMPLATE_PAGES = 30;
const MAX_PDF_BYTES = 20 * 1024 * 1024;
const MAX_PAGE_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_FIELDS = 500;
const MAX_OPTIONS = 50;

export async function ownedTemplate(ctx: QueryCtx, ownerId: string, id: Id<"uploadedTemplates">) {
  const template = await ctx.db.get("uploadedTemplates", id);
  if (!template || template.ownerId !== ownerId) throw new ConvexError("Template not found");
  return template;
}

/** Throws unless the stored file is a `type` file of at most `maxBytes`. */
export async function checkFile(ctx: QueryCtx, id: Id<"_storage">, type: string, maxBytes: number, message: string) {
  const file = await ctx.db.system.get("_storage", id);
  if (!file || file.contentType !== type || file.size > maxBytes) throw new ConvexError(message);
}

export async function checkUpload(
  ctx: QueryCtx,
  pdfId: Id<"_storage">,
  pages: Doc<"uploadedTemplates">["pages"],
  pageSize: Doc<"uploadedTemplates">["pageSize"],
) {
  if (!pages.length || pages.length > MAX_TEMPLATE_PAGES)
    throw new ConvexError(`Use a PDF with 1 to ${MAX_TEMPLATE_PAGES} pages`);
  if (!(pageSize.width > 0 && pageSize.height > 0 && pageSize.width < 5000 && pageSize.height < 5000))
    throw new ConvexError("This PDF's page size isn't supported");
  await checkFile(ctx, pdfId, "application/pdf", MAX_PDF_BYTES, "Use a PDF under 20 MB");
  for (const page of pages)
    await checkFile(ctx, page.storageId, "image/png", MAX_PAGE_IMAGE_BYTES, "A page image could not be saved. Try again.");
}

type Field = Infer<typeof templateFieldValidator>;

/** Throws unless every field has a label, a unique id and a rect on one of the template's pages. */
export function checkFields(template: Doc<"uploadedTemplates">, fields: Field[]) {
  if (fields.length > MAX_FIELDS) throw new ConvexError(`A template can have up to ${MAX_FIELDS} fields`);
  const { width, height } = template.pageSize;
  const ids = new Set<string>();
  for (const field of fields) {
    if (!field.id || field.id.includes(":") || ids.has(field.id)) throw new ConvexError("Each field needs its own id");
    ids.add(field.id);
    if (!field.label.trim() || field.label.length > 200) throw new ConvexError("Give each field a label under 200 characters");
    const rects = field.kind === "choice" ? field.options.map((option) => option.rect) : [field.rect];
    if (field.kind === "choice") {
      const values = field.options.map((option) => option.value.trim());
      if (!values.length || values.length > MAX_OPTIONS || values.some((value) => !value) || new Set(values).size !== values.length)
        throw new ConvexError(`"${field.label}" needs 1 to ${MAX_OPTIONS} options, each with its own name`);
      if (rects.some((rect) => rect.page !== rects[0].page))
        throw new ConvexError(`Keep the options of "${field.label}" on one page`);
    }
    if (field.color !== undefined && !/^#[0-9a-f]{6}$/i.test(field.color))
      throw new ConvexError(`"${field.label}" needs a colour like #15296f`);
    if ((field.kind === "text" || field.kind === "signature") && field.fontSize !== undefined && !(field.fontSize >= 4 && field.fontSize <= 36))
      throw new ConvexError(`"${field.label}" needs a text size from 4 to 36 points`);
    if (field.kind === "text" && field.cells !== undefined && !(Number.isInteger(field.cells) && field.cells >= 1 && field.cells <= 200))
      throw new ConvexError(`"${field.label}" needs 1 to 200 boxes`);
    for (const rect of rects)
      if (!(Number.isInteger(rect.page) && rect.page >= 1 && rect.page <= template.pages.length
        && rect.x >= 0 && rect.y >= 0 && rect.width > 0 && rect.height > 0
        && rect.x + rect.width <= width + 1 && rect.y + rect.height <= height + 1))
        throw new ConvexError(`"${field.label}" is outside its page`);
  }
}
