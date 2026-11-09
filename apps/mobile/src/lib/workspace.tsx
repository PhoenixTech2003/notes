import { useValue } from "@legendapp/state/react";
import { useConvex, useConvexAuth, useConvexConnectionState, useQuery } from "convex/react";
import * as SecureStore from "expo-secure-store";
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { api } from "@convex/_generated/api";
import { createWorkspace, type Folder, type Note, type User, type Workspace as Store } from "@/state/workspace";
import { filePersistence } from "./file-persist";

export type { Folder, Note };

type Workspace = {
  store: Store;
  user: User;
  /** Connected to Convex with a valid session. */
  online: boolean;
  /** The first download finished, or there is nothing to wait for offline. */
  ready: boolean;
  folders: Record<string, Folder>;
  notes: Record<string, Note>;
  actions: Store["actions"];
};

const WorkspaceContext = createContext<Workspace | null>(null);
const USER_KEY = "notes-user";

export function useWorkspace() {
  return use(WorkspaceContext)!;
}

/** Forgets this phone's copy of the account, e.g. on sign-out. */
export async function forgetWorkspace() {
  filePersistence.clear();
  await SecureStore.deleteItemAsync(USER_KEY).catch(() => {});
}

/**
 * The web app's local-first replica (src/state/workspace.ts), kept in files
 * on the phone: it opens from what this phone last saw, works offline with
 * edits queued as field intents, and syncs through Convex when connected.
 */
export function WorkspaceProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const { isAuthenticated } = useConvexAuth();
  const liveUser = useQuery(api.global.queries.getCurrentUser, isAuthenticated ? {} : "skip");
  const [stored, setStored] = useState<User | null | undefined>(undefined);

  useEffect(() => {
    void SecureStore.getItemAsync(USER_KEY).then((value) => setStored(value ? (JSON.parse(value) as User) : null));
  }, []);
  // Who is signed in comes from Convex when online, and from this phone's last record of it offline.
  const user = useMemo<User | null | undefined>(
    () => (liveUser ? { id: liveUser.id, name: liveUser.name, email: liveUser.email, image: liveUser.image ?? undefined } : stored),
    [liveUser, stored],
  );
  useEffect(() => {
    if (!liveUser || stored === undefined) return;
    // Another account on this phone starts from an empty replica.
    if (stored && stored.id !== liveUser.id) filePersistence.clear();
    if (!stored || stored.id !== liveUser.id || stored.name !== liveUser.name || stored.email !== liveUser.email)
      void SecureStore.setItemAsync(USER_KEY, JSON.stringify({ id: liveUser.id, name: liveUser.name, email: liveUser.email, image: liveUser.image ?? undefined }));
  }, [liveUser, stored]);

  if (!user) return fallback;
  return (
    <UserWorkspace key={user.id} user={user} authenticated={isAuthenticated && liveUser?.id === user.id}>
      {children}
    </UserWorkspace>
  );
}

function UserWorkspace({ user, authenticated, children }: { user: User; authenticated: boolean; children: ReactNode }) {
  const client = useConvex();
  const connection = useConvexConnectionState();
  const [store] = useState(() => createWorkspace(client, user.id));
  const online = authenticated && connection.isWebSocketConnected;

  useEffect(() => {
    store.ready$.set(online);
    store.online$.set(online);
    if (online) store.syncNow();
  }, [store, online]);
  useEffect(() => {
    // Coming back to the app pulls what other devices wrote meanwhile.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") store.syncNow();
    });
    // Activate the synced observables so local writes are queued from the start.
    store.folders$.get();
    store.notes$.get();
    return () => {
      subscription.remove();
      store.dispose();
    };
  }, [store]);

  const [snapshots] = useState(() => ({ folders: snapshot<Folder>(), notes: snapshot<Note>() }));
  const folders = useValue(() => snapshots.folders(store.folders$.get()));
  const notes = useValue(() => snapshots.notes(store.notes$.get()));
  const loaded = useValue(() => store.folderSync$.isLoaded.get() && store.noteSync$.isLoaded.get());
  const workspace = useMemo<Workspace>(
    () => ({ store, user, online, ready: loaded || !online, folders, notes, actions: store.actions }),
    [store, user, online, loaded, folders, notes],
  );
  return <WorkspaceContext value={workspace}>{children}</WorkspaceContext>;
}

/**
 * Legend changes records in place, so a pulled edit keeps every object's
 * identity and memoized screens (React Compiler) never see it. This copies
 * the records that changed and keeps the rest, so identity means "unchanged".
 */
function snapshot<T>() {
  let previous: Record<string, T> = {};
  return (records: Record<string, T> | undefined) => {
    const next: Record<string, T> = {};
    let changed = Object.keys(previous).length !== Object.keys(records ?? {}).length;
    for (const [id, record] of Object.entries(records ?? {})) {
      const same = id in previous && equal(previous[id], record);
      next[id] = same ? previous[id] : copy(record);
      if (!same) changed = true;
    }
    if (changed) previous = next;
    return previous;
  };
}

const copy = <T,>(value: T): T =>
  value && typeof value === "object"
    ? (Array.isArray(value) ? value.map(copy) : Object.fromEntries(Object.entries(value).map(([k, v]) => [k, copy(v)]))) as T
    : value;

function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every((key) => equal((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
}

/** Live folders under `parentId`, then live notes in it. */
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

export type SyncStatus = "synced" | "syncing" | "loading" | "offline" | "error";

/** Where this phone's copy stands against the server. */
export function useSyncStatus(): { status: SyncStatus; error?: string; pending: boolean } {
  const { store, online } = useWorkspace();
  const error = useValue(() => Object.values(store.errors$.get())[0]);
  const pending = useValue(() => store.inFlight$.get() > 0 || store.unsynced$.get());
  const loaded = useValue(() => store.folderSync$.isLoaded.get() && store.noteSync$.isLoaded.get());
  if (error) return { status: "error", error, pending };
  if (!online) return { status: "offline", pending };
  if (!loaded) return { status: "loading", pending };
  return { status: pending ? "syncing" : "synced", pending };
}
