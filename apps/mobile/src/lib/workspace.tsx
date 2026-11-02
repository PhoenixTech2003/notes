import { useConvex, useConvexAuth, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import * as SecureStore from "expo-secure-store";
import { createContext, use, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "@convex/_generated/api";
import { uuid } from "./crypto";

export type Folder = FunctionReturnType<typeof api.global.queries.syncFolders>["page"][number];
export type Note = FunctionReturnType<typeof api.global.queries.syncNotes>["page"][number];
type FolderPatch = Partial<Omit<Folder, "writeId" | "remoteId">> & { id: string };
type NotePatch = Partial<Omit<Note, "writeId" | "remoteId" | "content" | "revision" | "excerpt">> & { id: string };

type Workspace = {
  ready: boolean;
  folders: Record<string, Folder>;
  notes: Record<string, Note>;
  writeFolder: (patch: FolderPatch) => Promise<void>;
  writeNote: (patch: NotePatch) => Promise<void>;
};

const WorkspaceContext = createContext<Workspace | null>(null);
// Writes can commit slightly out of timestamp order, so each pull overlaps the last.
const SYNC_OVERLAP_MS = 10_000;

export function useWorkspace() {
  return use(WorkspaceContext)!;
}

const byId = <T extends { id: string }>(rows: T[]) => Object.fromEntries(rows.map((row) => [row.id, row]));

/**
 * Folders and note metadata, pulled from the same sync queries the web app's
 * replica uses whenever the server's newest change moves. Writes go straight
 * to the server and show up locally right away.
 */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const client = useConvex();
  const { isAuthenticated } = useConvexAuth();
  const head = useQuery(api.global.queries.syncHead, isAuthenticated ? {} : "skip");
  const [folders, setFolders] = useState<Record<string, Folder>>({});
  const [notes, setNotes] = useState<Record<string, Note>>({});
  const [ready, setReady] = useState(false);
  const lastSync = useRef(0);
  const device = useRef<string | undefined>(undefined);

  useEffect(() => {
    void SecureStore.getItemAsync("notes-device").then(async (id) => {
      device.current = id ?? uuid();
      if (!id) await SecureStore.setItemAsync("notes-device", device.current);
    });
  }, []);

  useEffect(() => {
    if (head === undefined || head === null) return;
    let cancelled = false;
    const since = Math.max(0, lastSync.current - SYNC_OVERLAP_MS);
    const startedAt = Date.now();
    async function pullAll<T>(query: typeof api.global.queries.syncFolders | typeof api.global.queries.syncNotes) {
      const rows: T[] = [];
      let cursor: string | null = null;
      do {
        const page: { page: unknown[]; isDone: boolean; continueCursor: string } = await client.query(query, { since, paginationOpts: { numItems: 100, cursor } });
        rows.push(...(page.page as T[]));
        cursor = page.isDone ? null : page.continueCursor;
      } while (cursor);
      return rows;
    }
    void Promise.all([pullAll<Folder>(api.global.queries.syncFolders), pullAll<Note>(api.global.queries.syncNotes)]).then(
      ([folderRows, noteRows]) => {
        if (cancelled) return;
        setFolders((current) => ({ ...current, ...byId(folderRows) }));
        setNotes((current) => ({ ...current, ...byId(noteRows) }));
        lastSync.current = startedAt;
        setReady(true);
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [client, head]);

  const workspace = useMemo<Workspace>(
    () => ({
      ready,
      folders,
      notes,
      async writeFolder(patch) {
        setFolders((current) => ({ ...current, [patch.id]: { ...emptyFolder, ...current[patch.id], ...patch } }));
        const record = await client.mutation(api.global.mutations.syncFolderWrite, {
          record: { ...patch, writeId: uuid() },
          deviceId: device.current,
        });
        setFolders((current) => ({ ...current, [record.id]: record }));
      },
      async writeNote(patch) {
        setNotes((current) => {
          const note = { ...emptyNote, ...current[patch.id], ...patch };
          // Template answers merge per field; an empty value clears one.
          if (patch.templateValues)
            note.templateValues = Object.fromEntries(
              Object.entries({ ...current[patch.id]?.templateValues, ...patch.templateValues }).filter(([, value]) => value !== ""),
            );
          return { ...current, [patch.id]: note };
        });
        const record = await client.mutation(api.global.mutations.syncNoteWrite, {
          record: { ...patch, writeId: uuid() },
          deviceId: device.current,
        });
        setNotes((current) => ({ ...current, [record.id]: record }));
      },
    }),
    [client, ready, folders, notes],
  );

  return <WorkspaceContext value={workspace}>{children}</WorkspaceContext>;
}

const emptyFolder: Folder = {
  id: "", remoteId: "", name: "", parentId: null, createdAt: Date.now(), updatedAt: Date.now(), deleted: false, writeId: "",
};
const emptyNote: Note = {
  id: "", remoteId: "", folderId: "", title: "", excerpt: "", content: "", searchText: "", revision: 0,
  templateKey: null, templateValues: {}, createdAt: Date.now(), updatedAt: Date.now(), deleted: false, writeId: "",
};

/** Live folders under `parentId`, then live notes in it, each by name. */
export function useFolderContents(parentId: string | null) {
  const { folders, notes } = useWorkspace();
  return useMemo(
    () => ({
      folders: Object.values(folders)
        .filter((folder) => !folder.deleted && folder.parentId === parentId)
        .sort((a, b) => a.name.localeCompare(b.name)),
      notes: Object.values(notes)
        .filter((note) => !note.deleted && note.folderId === parentId)
        .sort((a, b) => b.updatedAt - a.updatedAt),
    }),
    [folders, notes, parentId],
  );
}

/** Whether a folder and all its ancestors are live. */
export function isLive(folders: Record<string, Folder>, id: string | null): boolean {
  for (let depth = 0; id && depth < 40; depth++) {
    const folder = folders[id];
    if (!folder || folder.deleted) return false;
    id = folder.parentId;
  }
  return true;
}
