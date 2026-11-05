import { v } from "convex/values";
import { mutation } from "../_generated/server";
import { name, owner, templateFieldValidator } from "../model";
import { checkFields, ownedTemplate } from "../global/uploaded_templates";

/** Replaces an uploaded template's name and fields. */
export const saveUploadedTemplate = mutation({
  args: { id: v.id("uploadedTemplates"), name: v.string(), fields: v.array(templateFieldValidator) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const template = await ownedTemplate(ctx, await owner(ctx), args.id);
    checkFields(template, args.fields);
    await ctx.db.patch("uploadedTemplates", args.id, { name: name(args.name), fields: args.fields });
    return null;
  },
});

/** Removes an uploaded template and its files. Notes made from it keep their answers. */
export const deleteUploadedTemplate = mutation({
  args: { id: v.id("uploadedTemplates") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const template = await ownedTemplate(ctx, await owner(ctx), args.id);
    await ctx.db.delete("uploadedTemplates", args.id);
    for (const id of [template.pdfId, ...template.pages.map((page) => page.storageId)]) await ctx.storage.delete(id);
    return null;
  },
});
