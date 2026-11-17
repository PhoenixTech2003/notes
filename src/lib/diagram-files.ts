import type { ConvexReactClient } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { FILE, storedFiles } from "@/lib/templates/diagram";

/** What `uploadImage` accepts; other images stay inline in the diagram. */
export const UPLOADABLE_IMAGES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const readAsDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/** An uploaded image as a data URL, which is what Excalidraw draws. */
export async function imageDataUrl(attachmentId: string) {
  const response = await fetch(`/api/images/${attachmentId}`);
  if (!response.ok) throw new Error("The image could not be downloaded");
  return readAsDataUrl(await response.blob());
}

/** A synced diagram's keys as the server has them, over the keys `base` holds from before diagrams had their own rows. */
export async function fetchDiagram(client: ConvexReactClient, noteId: Id<"notes">, base: Record<string, string> = {}) {
  const values = { ...base };
  let cursor: string | null = null;
  do {
    const page: FunctionReturnType<typeof api.global.queries.diagramChanges> = await client.query(api.global.queries.diagramChanges, { noteId, since: 0, paginationOpts: { numItems: 200, cursor } });
    for (const { key, value } of page.page) {
      if (value) values[key] = value;
      else delete values[key];
    }
    cursor = page.isDone ? null : page.continueCursor;
  } while (cursor);
  // Excalidraw draws images from data URLs, so uploaded ones are fetched and stored inline.
  for (const file of storedFiles(values)) {
    if (!file.attachmentId || file.dataURL) continue;
    const dataURL = await imageDataUrl(file.attachmentId).catch(() => undefined);
    if (dataURL) values[`${FILE}${file.id}`] = JSON.stringify({ ...file, dataURL });
  }
  return values;
}
