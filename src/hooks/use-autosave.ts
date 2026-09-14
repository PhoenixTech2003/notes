"use client";

import { useSyncExternalStore } from "react";

const storageKey = "notes-autosave";
const changeEvent = "notes-autosave-change";
let enabledInMemory = true;

export function isAutosaveEnabled() {
  try {
    return localStorage.getItem(storageKey) !== "off";
  } catch {
    return enabledInMemory;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(changeEvent, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(changeEvent, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function setAutosaveEnabled(enabled: boolean) {
  enabledInMemory = enabled;
  try {
    localStorage.setItem(storageKey, enabled ? "on" : "off");
  } catch {}
  window.dispatchEvent(new Event(changeEvent));
}

export function useAutosave() {
  return useSyncExternalStore(subscribe, isAutosaveEnabled, () => true);
}
