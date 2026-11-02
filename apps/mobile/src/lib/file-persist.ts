import { internal, setAtPath, type Change } from "@legendapp/state";
import type { ObservablePersistPlugin, PersistMetadata } from "@legendapp/state/sync";
import { Directory, File, Paths } from "expo-file-system";
import { AppState } from "react-native";

const { safeParse, safeStringify } = internal;
const METADATA = "__m";
// Versioned: an earlier build could leave sync metadata without the data, so
// it starts from a clean download.
const directory = new Directory(Paths.document, "replica-v2");

/**
 * Legend persistence in plain files, one JSON file per table. Reads are
 * synchronous, so the replica is on screen at the first render even offline;
 * writes are batched and flushed when the app goes to the background.
 */
class ObservablePersistFile implements ObservablePersistPlugin {
  private data: Record<string, unknown> = {};
  private dirty = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    AppState.addEventListener("change", (state) => {
      if (state !== "active") this.flush();
    });
  }

  getTable<T>(table: string, init: object): T {
    if (this.data[table] === undefined) {
      try {
        const file = this.file(table);
        this.data[table] = file.exists ? safeParse(file.textSync()) : init;
      } catch {
        this.data[table] = init;
      }
    }
    return this.data[table] as T;
  }
  getMetadata(table: string): PersistMetadata {
    return this.getTable(table + METADATA, {});
  }
  set(table: string, changes: Change[]) {
    let value = (this.data[table] ?? {}) as object;
    for (const { path, valueAtPath, pathTypes } of changes) value = setAtPath(value, path as string[], pathTypes, valueAtPath);
    this.data[table] = value;
    this.save(table);
  }
  setMetadata(table: string, metadata: PersistMetadata) {
    this.data[table + METADATA] = metadata;
    this.save(table + METADATA);
  }
  deleteTable(table: string) {
    this.data[table] = undefined;
    this.save(table);
  }
  deleteMetadata(table: string) {
    this.deleteTable(table + METADATA);
  }

  private file(table: string) {
    return new File(directory, `${encodeURIComponent(table)}.json`);
  }
  private save(table: string) {
    this.dirty.add(table);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 250);
  }
  flush() {
    clearTimeout(this.timer);
    if (!this.dirty.size) return;
    if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
    for (const table of this.dirty) {
      const file = this.file(table);
      const value = this.data[table];
      try {
        if (value === undefined) {
          if (file.exists) file.delete();
        } else void file.write(safeStringify(value));
      } catch (error) {
        console.warn("Couldn’t save", table, error);
      }
    }
    this.dirty.clear();
  }
  /** Forgets everything: the next account starts from an empty replica. */
  clear() {
    clearTimeout(this.timer);
    this.dirty.clear();
    this.data = {};
    if (directory.exists) directory.delete();
  }
}

export const filePersistence = new ObservablePersistFile();
