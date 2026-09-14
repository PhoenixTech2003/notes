"use client";
import { createContext, use, type ReactNode } from "react";
import * as actions from "@/lib/workspace-actions";
export type Folder = {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
  updatedAt: number;
};

export type Note = {
  id: string;
  title: string;
  excerpt: string;
  revision: number;
  folderId: string;
  createdAt: number;
  updatedAt: number;
};

export type User = {
  name: string;
  email: string;
  image?: string;
};

export type WorkspaceItem =
  { kind: "folder"; folder: Folder } | { kind: "note"; note: Note };

const WorkspaceContext = createContext<User | null>(null);
export function useWorkspace() {
  const user = use(WorkspaceContext);
  if (!user) throw new Error("WorkspaceProvider is missing");
  return { user, ...actions };
}
export function WorkspaceProvider({
  user,
  children,
}: {
  user: User;
  children: ReactNode;
}) {
  return <WorkspaceContext value={user}>{children}</WorkspaceContext>;
}
export function toWorkspaceItems(
  folders: Folder[],
  notes: Note[],
): WorkspaceItem[] {
  return [
    ...folders.map((folder) => ({ kind: "folder" as const, folder })),
    ...notes.map((note) => ({ kind: "note" as const, note })),
  ];
}
export function getItemRecord(item: WorkspaceItem): Folder | Note {
  return item.kind === "folder" ? item.folder : item.note;
}
