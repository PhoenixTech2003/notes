"use client";
import { createContext, use, useEffect, useState, type ReactNode } from "react";
import { useConvex, useConvexAuth, useQuery } from "convex/react";
import { useValue, useObservable } from "@legendapp/state/react";
import { api } from "../../../convex/_generated/api";
import { createWorkspace, type Workspace, type User, type Folder, type Note, type WorkspaceItem } from "@/state/workspace";
import { session$ } from "@/state/session";
import { Button } from "@/components/ui/button";
import { signInHref } from "@/lib/search-params/sign-in";
export type { Folder, Note, User, WorkspaceItem } from "@/state/workspace";

const WorkspaceContext = createContext<{ user: User; store: Workspace } | null>(null);
export function useWorkspace() {
  const context = use(WorkspaceContext);
  if (!context) throw new Error("WorkspaceProvider is missing");
  return { ...context, ...context.store.actions };
}
export function WorkspaceGate({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  return use(WorkspaceContext) ? children : fallback;
}
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const liveUser = useQuery(api.global.queries.getCurrentUser, isAuthenticated ? {} : "skip");
  const online$ = useObservable(true);
  const mounted$ = useObservable(false);
  const user = useValue(session$.user);
  const online = useValue(online$);
  const mounted = useValue(mounted$);
  useEffect(() => {
    mounted$.set(true);
    const update = () => online$.set(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    const storage = (event: StorageEvent) => {
      if (event.key === "notes-session") window.location.reload();
    };
    window.addEventListener("storage", storage);
    return () => {
      window.removeEventListener("online", update); window.removeEventListener("offline", update);
      window.removeEventListener("storage", storage);
    };
  }, [mounted$, online$]);
  useEffect(() => {
    if (liveUser) session$.user.set({ ...liveUser, image: liveUser.image ?? undefined });
    else if (online && !isLoading && (!isAuthenticated || liveUser === null)) {
      session$.user.set(null);
      // Come back here after signing in, e.g. to approve an AI agent.
      const here = window.location.pathname + window.location.search;
      window.location.replace(signInHref("/sign-in", { next: here === "/" ? null : here }));
    }
  }, [liveUser, online, isLoading, isAuthenticated]);
  if (!mounted || !user) return children;
  return <UserWorkspace key={user.id} user={user} authenticated={isAuthenticated && liveUser?.id === user.id} online={online}>{children}</UserWorkspace>;
}
function UserWorkspace({ user, authenticated, online, children }: { user: User; authenticated: boolean; online: boolean; children: ReactNode }) {
  const client = useConvex();
  const [store] = useState(() => createWorkspace(client, user.id));
  useEffect(() => {
    store.ready$.set(authenticated && online);
    store.online$.set(online);
    if (authenticated && online) store.syncNow();
  }, [store, authenticated, online]);
  useEffect(() => {
    // A phone suspends the tab: hung writes time out and Legend retries, but
    // the replica still needs a pull of anything other devices wrote.
    const resume = () => { if (document.visibilityState === "visible") store.syncNow(); };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("pageshow", resume);
    window.addEventListener("focus", resume);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("focus", resume);
    };
  }, [store]);
  useEffect(() => {
    // Activate synced observables so Legend records pending changes from the
    // first local write. Dispose only gates remote I/O; sync stays enabled so a
    // last keystroke while unmounting is still queued for retry.
    store.folders$.get(); store.notes$.get(); store.drafts$.get();
    return () => store.dispose();
  }, [store]);
  const persisted = useValue(() => store.folderSync$.isPersistLoaded.get() && store.noteSync$.isPersistLoaded.get() && store.draftSync$.isPersistLoaded.get());
  return <WorkspaceContext value={persisted ? { user, store } : null}>{children}</WorkspaceContext>;
}
export function WorkspaceSyncStatus() {
  const { store } = useWorkspace();
  const online = useValue(store.online$);
  const errors = useValue(store.errors$);
  const pending = useValue(() => store.inFlight$.get() > 0 || store.unsynced$.get() || Object.values(store.editorPending$.get()).some(Boolean));
  const loaded = useValue(() => store.folderSync$.isLoaded.get() && store.noteSync$.isLoaded.get());
  const error = Object.values(errors)[0];
  return <div className="px-2 py-1 text-xs text-muted-foreground" role="status">
    {error ? <><p className="text-destructive">Sync needs attention: {error} Your local edits are kept.</p><Button size="sm" variant="ghost" onClick={() => store.retry()}>Retry sync</Button></>
      : !online ? "Offline · changes saved on this device" : pending ? "Syncing changes…" : !loaded ? "Downloading workspace…" : "Synced"}
  </div>;
}
export function toWorkspaceItems(folders: Folder[], notes: Note[]): WorkspaceItem[] {
  return [...folders.map(folder => ({ kind: "folder" as const, folder })), ...notes.map(note => ({ kind: "note" as const, note }))];
}
export function getItemRecord(item: WorkspaceItem): Folder | Note { return item.kind === "folder" ? item.folder : item.note; }
