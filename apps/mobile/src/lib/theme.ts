import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";
import { useColorScheme } from "react-native";

/** The web app's palette (src/app/globals.css): a tinted canvas, white sheets, charcoal ink and a red margin. */
export const palette = {
  light: {
    background: "#f4f4f2",
    foreground: "#1f2124",
    card: "#ffffff",
    muted: "#e9e9e6",
    mutedForeground: "#686c72",
    primary: "#1f2124",
    primaryForeground: "#fafafa",
    accent: "#c8453d",
    destructive: "#c8453d",
    destructiveForeground: "#ffffff",
    controlBorder: "#d6d6d2",
    hairline: "#e1e1de",
    margin: "#ecbcb6",
    ring: "#3a5bd0",
    ochre: "#a8781e",
    green: "#4f7a4a",
  },
  dark: {
    background: "#161719",
    foreground: "#e7e7e5",
    card: "#1f2023",
    muted: "#2a2b2f",
    mutedForeground: "#9a9ea4",
    primary: "#e7e7e5",
    primaryForeground: "#161719",
    accent: "#ef8a82",
    destructive: "#e2665d",
    destructiveForeground: "#161719",
    controlBorder: "#37383d",
    hairline: "#2c2d31",
    margin: "#553634",
    ring: "#7f9bf0",
    ochre: "#d9a94f",
    green: "#8fbf85",
  },
};

export type Palette = typeof palette.light;
export type ThemeMode = "system" | "light" | "dark";

export const fonts = {
  sans: "Sans",
  sansMedium: "SansMedium",
  sansSemiBold: "SansSemiBold",
  sansBold: "SansBold",
  serif: "Serif",
  serifMedium: "SerifMedium",
  serifSemiBold: "SerifSemiBold",
};

const KEY = "notes-theme";
let mode: ThemeMode = "system";
const listeners = new Set<() => void>();

export async function loadThemeMode() {
  const stored = await SecureStore.getItemAsync(KEY).catch(() => null);
  if (stored === "light" || stored === "dark") setThemeMode(stored);
}

export function setThemeMode(next: ThemeMode) {
  mode = next;
  listeners.forEach((listener) => listener());
  void SecureStore.setItemAsync(KEY, next).catch(() => {});
}

export function useThemeMode() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => mode,
  );
}

export function useAppColorScheme(): "light" | "dark" {
  const system = useColorScheme();
  const chosen = useThemeMode();
  return chosen === "system" ? (system === "dark" ? "dark" : "light") : chosen;
}

export function useTheme(): Palette {
  return palette[useAppColorScheme()];
}
