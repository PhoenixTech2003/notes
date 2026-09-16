"use client";
import { observable } from "@legendapp/state";
import { useValue } from "@legendapp/state/react";
import { synced } from "@legendapp/state/sync";
import { ObservablePersistLocalStorage } from "@legendapp/state/persist-plugins/local-storage";
const settings$ = observable(synced({
  initial: { autosave: true },
  persist: { name: "notes-settings", plugin: ObservablePersistLocalStorage },
}));
export const isAutosaveEnabled = () => settings$.autosave.get();
export const setAutosaveEnabled = (enabled: boolean) => settings$.autosave.set(enabled);
export const useAutosave = () => useValue(settings$.autosave);
