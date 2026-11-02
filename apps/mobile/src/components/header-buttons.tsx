import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { CloudAlert, CloudCheck, CloudOff, CloudUpload, Moon, Settings, Sun, type LucideIcon } from "lucide-react-native";
import { Pressable, StyleSheet } from "react-native";
import { Text } from "./ui";
import { fonts, setThemeMode, useAppColorScheme, useTheme } from "~/lib/theme";
import { useSyncStatus, type SyncStatus } from "~/lib/workspace";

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

const SYNC: Record<SyncStatus, { icon: LucideIcon; label?: string; a11y: string }> = {
  synced: { icon: CloudCheck, a11y: "Synced" },
  syncing: { icon: CloudUpload, label: "Syncing", a11y: "Syncing changes" },
  loading: { icon: CloudUpload, label: "Loading", a11y: "Downloading your notes" },
  offline: { icon: CloudOff, label: "Offline", a11y: "Offline, changes are saved on this phone" },
  error: { icon: CloudAlert, label: "Sync", a11y: "Sync needs attention" },
};

/** Whether this phone's changes have reached the cloud; opens the account sheet. */
export function SyncIndicator() {
  const theme = useTheme();
  const { status } = useSyncStatus();
  const { icon: Icon, label, a11y } = SYNC[status];
  const color = status === "error" ? theme.destructive : status === "offline" ? theme.ochre : status === "synced" ? theme.green : theme.mutedForeground;
  return (
    <Pressable
      onPress={() => router.push("/account")}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      hitSlop={6}
      style={({ pressed }) => [styles.button, { flexDirection: "row", gap: 6, backgroundColor: theme.card, borderColor: theme.controlBorder, opacity: pressed ? 0.7 : 1 }]}
    >
      <Icon size={18} color={color} />
      {label ? <Text style={{ fontFamily: fonts.sansSemiBold, fontSize: 10, letterSpacing: 1, textTransform: "uppercase", color }}>{label}</Text> : null}
    </Pressable>
  );
}
