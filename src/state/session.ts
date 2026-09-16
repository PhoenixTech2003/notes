import { observable } from "@legendapp/state";
import { synced } from "@legendapp/state/sync";
import { ObservablePersistLocalStorage } from "@legendapp/state/persist-plugins/local-storage";
import type { User } from "./workspace";

// Display identity only. Authentication tokens are never persisted by the app.
export const session$ = observable(synced<{ user: User | null }>({
  initial: { user: null },
  persist: { name: "notes-session", plugin: ObservablePersistLocalStorage },
}));
export async function clearLocalSession() {
  session$.user.set(null);
  if ("caches" in window) await caches.delete("notes-images");
}
