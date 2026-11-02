import { Directory, File, Paths } from "expo-file-system";

/**
 * Each note's editor history (a saved Automerge document, base64), kept on
 * the phone so notes open and take edits offline and sync later.
 */
const directory = new Directory(Paths.document, "notes");
const file = (noteId: string) => new File(directory, `${encodeURIComponent(noteId)}.am`);

export function loadNoteDocument(noteId: string): string | null {
  try {
    const saved = file(noteId);
    return saved.exists ? saved.textSync() : null;
  } catch {
    return null;
  }
}

export async function saveNoteDocument(noteId: string, data: string) {
  if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
  await file(noteId).write(data);
}

export function forgetNoteDocuments() {
  if (directory.exists) directory.delete();
}
