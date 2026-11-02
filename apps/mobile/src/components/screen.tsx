import { router } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SettingsButton, SyncIndicator, ThemeToggle } from "./header-buttons";
import { Logo } from "./logo";
import { Text } from "./ui";
import { fonts, useTheme } from "~/lib/theme";

/** Room under scrolling content for the floating navigation dock. */
export const PILL_CLEARANCE = 128;

/**
 * A page with a large serif title that shrinks into the top bar as the page
 * scrolls, as in the To-do app.
 */
export function Screen({
  title,
  subtitle,
  back,
  actions,
  children,
  toolbar,
  scroll = true,
  tabs = true,
}: {
  title: string;
  subtitle?: ReactNode;
  back?: boolean;
  actions?: ReactNode;
  children: ReactNode;
  toolbar?: ReactNode;
  scroll?: boolean;
  /** Leave room for the tab dock. */
  tabs?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const offset = useSharedValue(0);
  const [titleHeight, setTitleHeight] = useState(subtitle ? 74 : 46);
  const [rowHeight, setRowHeight] = useState(44);
  const [toolbarHeight, setToolbarHeight] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const collapseDistance = titleHeight + 28;
  const top = insets.top + 16;
  const expandedHeaderHeight = top + rowHeight + collapseDistance + toolbarHeight + 16;
  const progress = useDerivedValue(() => Math.min(1, Math.max(0, offset.value) / collapseDistance));
  const onScroll = useAnimatedScrollHandler((event) => {
    offset.value = Math.max(0, event.contentOffset.y);
  });
  const spaceStyle = useAnimatedStyle(() => ({ height: collapseDistance * (1 - progress.value) }));
  const logoStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - progress.value * 4) }));
  const largeTitleStyle = useAnimatedStyle(() => ({
    opacity: reduceMotion ? Number(progress.value < 0.5) : Math.max(0, 1 - Math.max(0, progress.value - 0.5) / 0.35),
    transform: reduceMotion
      ? []
      : [{ translateX: back ? 52 * progress.value : 0 }, { translateY: -(rowHeight + 16) * progress.value }, { scale: 1 - 0.5 * progress.value }],
  }));
  const compactTitleStyle = useAnimatedStyle(() => ({
    opacity: reduceMotion ? Number(progress.value >= 0.5) : Math.min(1, Math.max(0, (progress.value - 0.6) / 0.35)),
  }));
  const subtitleStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - progress.value * 3) }));

  const header = (
    <View pointerEvents="box-none" style={[styles.header, { paddingTop: top, backgroundColor: theme.background, borderBottomColor: theme.hairline }]}>
      <View onLayout={(event) => setRowHeight(event.nativeEvent.layout.height)} style={styles.topRow}>
        {back && (
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={8}
            style={({ pressed }) => [styles.back, { borderColor: theme.controlBorder, backgroundColor: theme.card, opacity: pressed ? 0.7 : 1 }]}
          >
            <ChevronLeft size={20} color={theme.foreground} />
          </Pressable>
        )}
        <View style={styles.titleSlot} pointerEvents="none">
          {!back && (
            <Animated.View style={[styles.brand, logoStyle]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Logo size={22} sheet={theme.card} ink={theme.foreground} fold={theme.controlBorder} margin={theme.accent} />
              <Text style={{ fontFamily: fonts.sansMedium, fontSize: 10, letterSpacing: 3 }}>NOTES</Text>
            </Animated.View>
          )}
          <Animated.View style={compactTitleStyle} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text numberOfLines={1} style={{ fontFamily: fonts.serifSemiBold, fontSize: 19, lineHeight: 28, letterSpacing: -0.3 }}>
              {title}
            </Text>
          </Animated.View>
        </View>
        <View style={styles.actions}>
          <SyncIndicator />
          <ThemeToggle />
          <SettingsButton />
          {actions}
        </View>
      </View>
      <Animated.View style={spaceStyle} pointerEvents="none">
        <View style={styles.expandedTitle} onLayout={(event) => setTitleHeight(event.nativeEvent.layout.height)}>
          <Animated.View style={[styles.titleTransform, largeTitleStyle]}>
            <Text accessibilityRole="header" numberOfLines={2} style={{ fontFamily: fonts.serifSemiBold, fontSize: 38, lineHeight: 46, letterSpacing: -1.4 }}>
              {title}
            </Text>
          </Animated.View>
          {subtitle ? (
            <Animated.View style={[styles.subtitle, subtitleStyle]}>
              <Text style={{ fontSize: 14, lineHeight: 20, color: theme.mutedForeground }}>{subtitle}</Text>
            </Animated.View>
          ) : null}
        </View>
      </Animated.View>
      {toolbar ? (
        <View style={styles.toolbar} onLayout={(event) => setToolbarHeight(event.nativeEvent.layout.height)}>
          {toolbar}
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }} onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}>
      {scroll ? (
        <Animated.ScrollView
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentInsetAdjustmentBehavior="never"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          scrollIndicatorInsets={{ top: top + rowHeight + toolbarHeight + 16 }}
          contentContainerStyle={{
            paddingTop: expandedHeaderHeight + 20,
            paddingBottom: insets.bottom + (tabs ? PILL_CLEARANCE : 32),
            paddingHorizontal: 20,
            gap: 24,
            // Short pages can still collapse without resizing the scroll viewport.
            minHeight: viewportHeight + collapseDistance,
          }}
          style={{ flex: 1 }}
        >
          {children}
        </Animated.ScrollView>
      ) : (
        <View style={{ flex: 1, paddingTop: expandedHeaderHeight + 20, paddingHorizontal: 20 }}>{children}</View>
      )}
      {header}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { position: "absolute", top: 0, left: 0, right: 0, paddingHorizontal: 20, paddingBottom: 16, borderBottomWidth: StyleSheet.hairlineWidth, zIndex: 1 },
  topRow: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, zIndex: 1 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 16, borderWidth: 1 },
  titleSlot: { flex: 1, minWidth: 0, justifyContent: "center" },
  brand: { position: "absolute", flexDirection: "row", alignItems: "center", gap: 10 },
  actions: { flexDirection: "row", alignItems: "center", gap: 8 },
  expandedTitle: { position: "absolute", top: 24, left: 0, right: 0 },
  titleTransform: { transformOrigin: "left top" },
  subtitle: { marginTop: 8 },
  toolbar: { paddingTop: 20 },
});
