"use server";
import { updateTag } from "next/cache";
import { fetchAuthMutation } from "./auth-server";
import { currentUser } from "./workspace-data";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";

async function invalidate() {
  const user = await currentUser();
  updateTag(`workspace:${user.id}`);
}
export async function createFolder(name: string, parentId: string | null) {
  const id = await fetchAuthMutation(api.global.mutations.createFolder, {
    name,
    parentId: parentId as Id<"folders"> | null,
  });
  await invalidate();
  return id;
}
export async function renameFolder(id: string, name: string) {
  await fetchAuthMutation(api.global.mutations.renameFolder, {
    id: id as Id<"folders">,
    name,
  });
  await invalidate();
}
export async function deleteFolder(id: string) {
  await fetchAuthMutation(api.global.mutations.deleteFolder, {
    id: id as Id<"folders">,
  });
  await invalidate();
}
export async function moveFolder(id: string, parentId: string | null) {
  await fetchAuthMutation(api.global.mutations.moveFolder, {
    id: id as Id<"folders">,
    parentId: parentId as Id<"folders"> | null,
  });
  await invalidate();
}
export async function moveNote(id: string, folderId: string) {
  await fetchAuthMutation(api.global.mutations.moveNote, {
    id: id as Id<"notes">,
    folderId: folderId as Id<"folders">,
  });
  await invalidate();
}
export async function createNote(folderId: string) {
  const id = await fetchAuthMutation(api.global.mutations.createNote, {
    folderId: folderId as Id<"folders">,
  });
  await invalidate();
  return id;
}
export async function updateNote(
  id: string,
  changes: { title?: string; content?: string; expectedRevision?: number },
) {
  const revision = await fetchAuthMutation(api.global.mutations.updateNote, {
    id: id as Id<"notes">,
    ...changes,
  });
  await invalidate();
  return revision;
}
export async function deleteNote(id: string) {
  await fetchAuthMutation(api.global.mutations.deleteNote, {
    id: id as Id<"notes">,
  });
  await invalidate();
}
