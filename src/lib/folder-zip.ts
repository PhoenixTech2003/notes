import type { ConvexReactClient } from "convex/react";
import { strToU8, zipSync, type Zippable } from "fflate";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { hostExcalidrawFonts } from "@/lib/excalidraw-assets";
import { getTemplate, type PdfTemplate } from "@/lib/templates";
import { readTasks } from "@/lib/templates/brainstorming";
import { pageHtml, readElements, storedFiles } from "@/lib/templates/diagram";
import { fetchDiagram } from "@/lib/diagram-files";
import { toPdfTemplate, uploadedTemplateId } from "@/lib/templates/uploaded";
import type { Note, Workspace } from "@/state/workspace";

/** Bodies are fetched a few notes at a time; one can be up to 350 KB. */
const BODY_BATCH = 20;

const fileName = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").trim().slice(0, 120) || "Untitled";
/** Adds `data` to `directory` under `name`, numbering it when the name is taken. */
function addFile(directory: Zippable, name: string, extension: string, data: Uint8Array | Zippable) {
  const taken = new Set(Object.keys(directory).map((key) => key.toLowerCase()));
  let path = `${fileName(name)}${extension}`;
  for (let copy = 2; taken.has(path.toLowerCase()); copy++) path = `${fileName(name)} (${copy})${extension}`;
  directory[path] = data;
}

/** A brainstorming note as a Markdown checklist. */
function tasksMarkdown(note: Note) {
  const details = (entry: { dueDate: string; dueTime: string; priority: string }, sent = false) => {
    const parts = [
      entry.dueDate && `due ${entry.dueDate}${entry.dueTime ? ` ${entry.dueTime}` : ""}`,
      entry.priority !== "none" && `${entry.priority} priority`,
      sent && "sent to To-do",
    ].filter(Boolean);
    return parts.length ? ` (${parts.join(", ")})` : "";
  };
  const lines = [`# ${note.title || "Untitled"}`, ""];
  for (const task of readTasks(note.templateValues)) {
    lines.push(`- [${task.completed ? "x" : " "}] ${task.title}${details(task, task.transferred)}`);
    if (task.description) lines.push(...task.description.split("\n").map((line) => `  ${line}`));
    for (const subtask of task.subtasks) lines.push(`  - [${subtask.completed ? "x" : " "}] ${subtask.title}${details(subtask)}`);
  }
  return `${lines.join("\n")}\n`;
}

/** A diagram as an SVG picture that Excalidraw can open and edit again. */
async function diagramSvg(values: Record<string, string>) {
  hostExcalidrawFonts();
  const { exportToSvg, restoreElements } = await import("@excalidraw/excalidraw");
  type Scene = Parameters<typeof exportToSvg>[0];
  const files: NonNullable<Scene["files"]> = {};
  for (const file of storedFiles(values)) if (file.dataURL) files[file.id] = file as NonNullable<Scene["files"]>[string];
  const svg = await exportToSvg({
    elements: restoreElements(readElements(values) as unknown as Parameters<typeof restoreElements>[0], null),
    appState: { exportBackground: true, exportEmbedScene: true },
    files,
  });
  return new XMLSerializer().serializeToString(svg);
}

/**
 * Zips a folder with everything in it: folders become directories, notes
 * PDFs, forms their filled-in PDF, brainstorming notes Markdown checklists and
 * diagrams SVGs, with the HTML pages they show. Note bodies come from the server as last synced, so this
 * needs a connection. Resolves to the zip and the notes that were left out.
 */
export async function zipFolder(client: ConvexReactClient, store: Workspace, folderId: string) {
  if (!store.online$.peek()) throw new Error("Connect to the internet to download a folder.");
  const folders = Object.values(store.folders$.peek()).filter((folder) => !folder.deleted);
  const notes = Object.values(store.notes$.peek()).filter((note) => !note.deleted);
  const skipped: string[] = [];

  const [{ renderNotePdf }, { editorExtensions }, { generateJSON }, { fillTemplatePdf }] = await Promise.all([
    import("@/lib/note-pdf"),
    import("@/app/(workspace)/notes/[noteId]/_components/editor-extensions"),
    import("@tiptap/core"),
    import("@/lib/templates/fill-pdf"),
  ]);
  let uploads: PdfTemplate[] | undefined;
  const formTemplate = async (key: string) => {
    const builtIn = getTemplate(key);
    if (builtIn?.kind === "pdf") return builtIn;
    const id = uploadedTemplateId(key);
    uploads ??= (await client.query(api.global.queries.uploadedTemplates, {})).map(toPdfTemplate);
    return uploads.find((template) => uploadedTemplateId(template.key) === id);
  };

  async function zip(id: string): Promise<Zippable> {
    const directory: Zippable = {};
    for (const child of folders.filter((folder) => folder.parentId === id)) addFile(directory, child.name, "", await zip(child.id));
    const inside = notes.filter((note) => note.folderId === id);
    const bodies = new Map<string, string>();
    const richText = inside.filter((note) => !note.templateKey && note.remoteId);
    for (let at = 0; at < richText.length; at += BODY_BATCH) {
      const ids = richText.slice(at, at + BODY_BATCH).map((note) => note.remoteId as Id<"notes">);
      for (const body of await client.query(api.global.queries.noteBodies, { ids })) bodies.set(body.id, body.html);
    }
    for (const note of inside) {
      const title = note.title || "Untitled";
      try {
        const kind = getTemplate(note.templateKey)?.kind;
        if (!note.templateKey) {
          // A note that has not reached the server yet only has what it started with.
          const content = generateJSON(bodies.get(note.remoteId) ?? note.content, editorExtensions);
          addFile(directory, title, ".pdf", await renderNotePdf(title, content));
        } else if (kind === "tasks") addFile(directory, title, ".md", strToU8(tasksMarkdown(note)));
        else if (kind === "diagram") {
          const values = note.remoteId ? await fetchDiagram(client, note.remoteId as Id<"notes">, note.templateValues) : note.templateValues;
          addFile(directory, title, ".svg", strToU8(await diagramSvg(values)));
          // The SVG only outlines HTML elements, so their pages go alongside it.
          const pages = readElements(values).filter((element) => !element.isDeleted).flatMap((element) => pageHtml(element) ?? []);
          pages.forEach((html, at) => addFile(directory, pages.length > 1 ? `${title} page ${at + 1}` : `${title} page`, ".html", strToU8(html)));
        }
        else {
          const template = await formTemplate(note.templateKey);
          if (!template) throw new Error("Its template has been deleted");
          addFile(directory, title, ".pdf", await fillTemplatePdf(template, note.templateValues));
        }
      } catch {
        skipped.push(title);
      }
    }
    return directory;
  }

  const folder = folders.find((candidate) => candidate.id === folderId);
  if (!folder) throw new Error("Folder not found");
  return { name: `${fileName(folder.name)}.zip`, bytes: zipSync({ [fileName(folder.name)]: await zip(folderId) }), skipped };
}
