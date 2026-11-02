// Stands in for the web app's src/state/config.ts on the phone (see
// metro.config.js): the same sync settings, persisted in files instead of
// IndexedDB.
import { configureSynced } from "@legendapp/state/sync";
import { syncedCrud } from "@legendapp/state/sync-plugins/crud";
import { filePersistence } from "./file-persist";

export const persistence = filePersistence;
export const syncedConvexPlugin = configureSynced(syncedCrud, {
  persist: { plugin: persistence, retrySync: true },
  retry: { infinite: true, backoff: "exponential", delay: 1000, maxDelay: 30000 },
  debounceSet: 500,
  updatePartial: false,
  mode: "assign",
});
