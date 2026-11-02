import { useSyncExternalStore } from "react";

export type DialogButton = { text: string; style?: "default" | "cancel" | "destructive"; onPress?: () => void };
export type Dialog = { id: string; title: string; message?: string; buttons: DialogButton[] };
export type Toast = { id: string; message: string; tone: "default" | "error" };

let state: { dialog: Dialog | null; toast: Toast | null } = { dialog: null, toast: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<typeof state>) => {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
};

export function useUi() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export function showToast(message: string, tone: Toast["tone"] = "default") {
  clearTimeout(toastTimer);
  set({ toast: { id: String(Date.now()), message, tone } });
  toastTimer = setTimeout(() => set({ toast: null }), 2600);
}

/** Asks in the app's own card, shaped like `Alert.alert`. */
export function showDialog(title: string, message: string | undefined, buttons: DialogButton[]) {
  set({ dialog: { id: String(Date.now()), title, message, buttons } });
}

export const closeDialog = () => set({ dialog: null });

export const showError = (error: unknown) => showToast(error instanceof Error ? error.message : String(error), "error");
