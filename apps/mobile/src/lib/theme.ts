import { useColorScheme } from "react-native";

const light = {
  background: "#f4f4f2",
  surface: "#ffffff",
  text: "#1f2124",
  muted: "#6b6e73",
  border: "#e2e2de",
  accent: "#c8453d",
  primary: "#1f2124",
  onPrimary: "#f4f4f2",
};
const dark: typeof light = {
  background: "#1a1b1e",
  surface: "#25272b",
  text: "#ececea",
  muted: "#9a9ca1",
  border: "#34363b",
  accent: "#e0645b",
  primary: "#ececea",
  onPrimary: "#1a1b1e",
};

export type Palette = typeof light;

export function usePalette(): Palette {
  return useColorScheme() === "dark" ? dark : light;
}
