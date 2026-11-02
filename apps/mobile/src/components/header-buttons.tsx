import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { Moon, Settings, Sun } from "lucide-react-native";
import { Pressable, StyleSheet } from "react-native";
import { setThemeMode, useAppColorScheme, useTheme } from "~/lib/theme";

/** Flips between light and dark; System is chosen in Settings. */
export function ThemeToggle() {
  const theme = useTheme();
  const dark = useAppColorScheme() === "dark";
  const Icon = dark ? Sun : Moon;
  return (
    <Pressable
      onPress={() => {
        void Haptics.selectionAsync();
        setThemeMode(dark ? "light" : "dark");
      }}
      accessibilityRole="button"
      accessibilityLabel={dark ? "Switch to light mode" : "Switch to dark mode"}
      hitSlop={6}
      style={({ pressed }) => [styles.button, { backgroundColor: theme.card, borderColor: theme.controlBorder, opacity: pressed ? 0.7 : 1 }]}
    >
      <Icon size={18} color={theme.foreground} />
    </Pressable>
  );
}

export function SettingsButton() {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => router.push("/account")}
      accessibilityRole="button"
      accessibilityLabel="Settings"
      hitSlop={6}
      style={({ pressed }) => [styles.button, { backgroundColor: theme.card, borderColor: theme.controlBorder, opacity: pressed ? 0.7 : 1 }]}
    >
      <Settings size={18} color={theme.foreground} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center", borderRadius: 16, borderWidth: 1, paddingHorizontal: 12 },
});
