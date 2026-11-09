"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { getTemplate } from "@/lib/templates";
import { renderPdfPages } from "@/lib/templates/render-pdf";
import { toPdfTemplate, uploadedTemplateId, type UploadedTemplate } from "@/lib/templates/uploaded";

/** The user's uploaded PDF templates; undefined while loading. */
export function useUploadedTemplates(): UploadedTemplate[] | undefined {
  return useQuery(api.global.queries.uploadedTemplates);
}

/**
 * The template a note was made from: built-in, or one of the user's uploads.
 * `loading` is true while an upload's definition is still on its way.
 */
export function useTemplate(key: string | null | undefined) {
  const uploadId = uploadedTemplateId(key);
  const uploads = useQuery(api.global.queries.uploadedTemplates, uploadId ? {} : "skip");
  if (!uploadId) return { template: getTemplate(key), loading: false, missing: false };
  const upload = uploads?.find((template) => template.id === uploadId);
  return { template: upload ? toPdfTemplate(upload) : null, loading: uploads === undefined, missing: uploads !== undefined && !upload };
}

const MAX_PAGES = 30;
const MAX_PDF_BYTES = 20 * 1024 * 1024;

/** Uploads a PDF and its rendered pages as a new template; resolves to its id. `onProgress` describes each step. */
export function useUploadTemplate() {
  const generateUploadUrl = useMutation(api.global.mutations.generateTemplateUploadUrl);
  const create = useMutation(api.global.mutations.createUploadedTemplate);

  async function store(blob: Blob) {
    const response = await fetch(await generateUploadUrl(), { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
    if (!response.ok) throw new Error("The upload failed. Check your connection and try again.");
    return ((await response.json()) as { storageId: Id<"_storage"> }).storageId;
  }

  return async (file: File, onProgress?: (step: string) => void) => {
    if (file.type !== "application/pdf") throw new Error("Choose a PDF file.");
    if (file.size > MAX_PDF_BYTES) throw new Error("Use a PDF under 20 MB.");
    const { pageSize, images } = await renderPdfPages(file, MAX_PAGES, (page, pages) => onProgress?.(`Reading page ${page} of ${pages}`));
    onProgress?.("Uploading");
    const pdfId = await store(file);
    const pages = [];
    for (const image of images) pages.push({ storageId: await store(image.blob), width: image.width, height: image.height });
    return create({ name: file.name.replace(/\.pdf$/i, "").trim() || "Uploaded form", pdfId, pageSize, pages });
  };
}
