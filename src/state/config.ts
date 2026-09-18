import { configureSynced } from "@legendapp/state/sync";
import { syncedCrud } from "@legendapp/state/sync-plugins/crud";
import { observablePersistIndexedDB } from "@legendapp/state/persist-plugins/indexeddb";

export const persistence = observablePersistIndexedDB({
  databaseName: "notes",
  version: 1,
  tableNames: ["folders", "notes", "noteContents", "attachments"],
});
export const syncedConvexPlugin = configureSynced(syncedCrud, {
  persist: { plugin: persistence, retrySync: true },
  retry: { infinite: true, backoff: "exponential", delay: 1000, maxDelay: 30000 },
  debounceSet: 500,
  updatePartial: false,
  // Merge pulled rows into the local records instead of replacing them all.
  // Deletions arrive as tombstones, so a full replace is never needed — and a
  // replace would silently drop records created locally that have not synced
  // yet. Legend overlays its own pending changes on top of the merge.
  mode: "assign",
});
