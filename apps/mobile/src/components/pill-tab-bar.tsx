import * as Haptics from "expo-haptics";
import type { Tabs } from "expo-router";
import { Clock, FolderClosed, Search, type LucideIcon } from "lucide-react-native";
import { useEffect, useState, type ComponentProps } from "react";
import { Keyboard, Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "./ui";
import { fonts, useTheme } from "~/lib/theme";

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const ICONS: Record<string, LucideIcon> = { index: Clock, folders: FolderClosed, search: Search };

/** A bordered floating dock separates navigation from content in both color schemes. */
export function PillTabBar({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const [keyboardVisible, setKeyboardVisible] = useState(() => Keyboard.isVisible());

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setKeyboardVisible(true));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKeyboardVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  if (keyboardVisible) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: Math.max(insets.bottom, 12), left: Math.max(insets.left, 12), right: Math.max(insets.right, 12) }]}
    >
      <View style={[styles.dock, { backgroundColor: theme.card, borderColor: theme.controlBorder }]}>
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const { options } = descriptors[route.key];
          const label = typeof options.tabBarLabel === "string" ? options.tabBarLabel : (options.title ?? route.name);
          const Icon = ICONS[route.name] ?? Clock;
          const ink = focused ? theme.primaryForeground : theme.mutedForeground;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={options.title ?? label}
              onPress={() => {
                const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) {
                  void Haptics.selectionAsync();
                  navigateToTab(route.key);
                }
              }}
              style={({ pressed }) => [styles.tab, { backgroundColor: focused ? theme.primary : "transparent", opacity: pressed ? 0.7 : 1 }]}
            >
              <View style={styles.icon}>
                <Icon size={22} strokeWidth={focused ? 2.3 : 1.8} color={ink} />
              </View>
              <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.label, { color: ink }]}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", alignItems: "center" },
  dock: {
    width: "100%",
    maxWidth: 480,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    columnGap: 4,
    paddingVertical: 8,
    borderRadius: 22,
    borderWidth: 1,
    shadowColor: "#17120F",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.24,
    shadowRadius: 16,
    elevation: 12,
  },
  tab: { flex: 1, minHeight: 64, borderRadius: 12, alignItems: "center", justifyContent: "center", gap: 5 },
  icon: { width: 48, height: 34, alignItems: "center", justifyContent: "center" },
  label: { fontSize: 11, lineHeight: 16, fontFamily: fonts.sansSemiBold },
});
