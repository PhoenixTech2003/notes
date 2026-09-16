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
});
