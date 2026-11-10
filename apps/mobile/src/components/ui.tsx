import * as Haptics from "expo-haptics";
import { Search, X, type LucideIcon } from "lucide-react-native";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Dimensions,
  Platform,
  Pressable,
  StyleSheet,
  Text as NativeText,
  TextInput as NativeTextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputInstance,
  type TextInputProps,
  type TextProps,
  type ViewInstance,
  type ViewStyle,
} from "react-native";
import { useNavigation } from "expo-router";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Animated, { FadeIn, LinearTransition } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts, useTheme } from "~/lib/theme";

/** Text in the app's sans face; a style's own fontFamily wins. */
export function Text({ style, ...props }: TextProps) {
  const theme = useTheme();
  return <NativeText {...props} style={[{ fontFamily: fonts.sans, color: theme.foreground }, style]} />;
}

export function Caption({ style, ...props }: TextProps) {
  const theme = useTheme();
  return <Text {...props} style={[{ fontFamily: fonts.sansMedium, fontSize: 11, color: theme.mutedForeground }, style]} />;
}

type ButtonProps = PressableProps & {
  label: string;
  icon?: LucideIcon;
  variant?: "primary" | "outline" | "ghost" | "destructive";
  size?: "sm" | "md";
  style?: StyleProp<ViewStyle>;
};

export function Button({ label, icon: Icon, variant = "primary", size = "md", disabled, style, ...props }: ButtonProps) {
  const theme = useTheme();
  const ink =
    variant === "destructive"
      ? theme.destructiveForeground
      : variant === "primary"
        ? theme.primaryForeground
        : variant === "ghost"
          ? theme.mutedForeground
          : theme.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      {...props}
      style={({ pressed }) => [
        styles.button,
        size === "sm" ? styles.buttonSm : styles.buttonMd,
        variant === "primary" && { backgroundColor: theme.primary },
        variant === "destructive" && { backgroundColor: theme.destructive },
        variant === "outline" && { borderWidth: 1, borderColor: theme.controlBorder, backgroundColor: theme.card },
        { opacity: disabled ? 0.4 : pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
        style,
      ]}
    >
      {Icon && <Icon size={size === "sm" ? 15 : 18} color={ink} />}
      <Text style={{ color: ink, fontFamily: fonts.sansSemiBold, fontSize: size === "sm" ? 13 : 15, textAlign: "center", flexShrink: 1 }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function IconButton({
  icon: Icon,
  label,
  tone = "muted",
  style,
  ...props
}: PressableProps & { icon: LucideIcon; label: string; tone?: "muted" | "primary"; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const primary = tone === "primary";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      {...props}
      style={({ pressed }) => [
        styles.iconButton,
        { backgroundColor: primary ? theme.primary : theme.card, borderColor: primary ? theme.primary : theme.controlBorder, opacity: pressed ? 0.7 : 1 },
        style,
      ]}
    >
      <Icon size={20} color={primary ? theme.primaryForeground : theme.foreground} />
    </Pressable>
  );
}

export function SearchBar({ value, onChange, placeholder = "Search", autoFocus }: { value: string; onChange: (value: string) => void; placeholder?: string; autoFocus?: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.search, { backgroundColor: theme.card, borderColor: theme.controlBorder }]}>
      <Search size={16} color={theme.mutedForeground} />
      <NativeTextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={theme.mutedForeground}
        selectionColor={theme.accent}
        accessibilityLabel={placeholder}
        returnKeyType="search"
        autoCorrect={false}
        autoFocus={autoFocus}
        textAlignVertical="center"
        style={[styles.searchInput, { color: theme.foreground }]}
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => onChange("")} style={styles.searchClear}>
          <X size={16} color={theme.mutedForeground} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** A labelled text field. */
export function Field({ label, autoFocus, style, ...props }: TextInputProps & { label?: string }) {
  const theme = useTheme();
  const input = useRef<TextInputInstance>(null);
  const navigation = useNavigation();
  // Focusing while a sheet is still sliding in measures the field mid-slide,
  // so the keyboard-aware scroller jumps. Wait for it to settle.
  useEffect(() => {
    if (!autoFocus) return;
    return navigation.addListener("transitionEnd" as never, (event: { data?: { closing?: boolean } }) => {
      if (!event.data?.closing) input.current?.focus();
    });
  }, [autoFocus, navigation]);
  return (
    <View style={{ gap: 10 }}>
      {label ? <Caption style={{ textTransform: "uppercase", letterSpacing: 2 }}>{label}</Caption> : null}
      <NativeTextInput
        ref={input}
        placeholderTextColor={theme.mutedForeground}
        selectionColor={theme.accent}
        textAlignVertical={props.multiline ? "top" : "center"}
        {...props}
        style={[
          styles.field,
          { minHeight: props.multiline ? 96 : 56, paddingVertical: props.multiline ? 16 : 0, color: theme.foreground, backgroundColor: theme.card, borderColor: theme.controlBorder },
          style,
        ]}
      />
    </View>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (value: T) => void; options: { value: T; label: string }[] }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => {
              void Haptics.selectionAsync();
              onChange(option.value);
            }}
            style={[styles.chip, { backgroundColor: active ? theme.primary : theme.card, borderColor: active ? theme.primary : theme.controlBorder }]}
          >
            <Text style={{ fontFamily: fonts.sansMedium, fontSize: 13, color: active ? theme.primaryForeground : theme.foreground }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A ticked box is ink laid down; ticking gives a light tap. */
export function Checkbox({ checked, onChange, label, disabled, size = 24 }: { checked: boolean; onChange: (checked: boolean) => void; label: string; disabled?: boolean; size?: number }) {
  const theme = useTheme();
  const [pending, setPending] = useState<boolean | null>(null);
  const [seen, setSeen] = useState(checked);
  if (seen !== checked) {
    setSeen(checked);
    setPending(null);
  }
  const shown = pending ?? checked;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: shown, disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={Math.max(10, (44 - size) / 2)}
      onPress={() => {
        const next = !shown;
        setPending(next);
        void Haptics.impactAsync(next ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
        onChange(next);
      }}
      style={{
        width: size,
        height: size,
        borderRadius: size / 4,
        borderWidth: shown ? 0 : 1.5,
        borderColor: theme.controlBorder,
        backgroundColor: shown ? theme.primary : theme.card,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {shown && (
        <Animated.Text entering={FadeIn.duration(140)} style={{ color: theme.primaryForeground, fontSize: size * 0.62, fontWeight: "800" }}>
          ✓
        </Animated.Text>
      )}
    </Pressable>
  );
}

/** A quiet card grouping related entries. */
export function Docket({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return (
    <Animated.View layout={LinearTransition.duration(220)} style={[styles.docket, { borderColor: theme.hairline, backgroundColor: theme.card }, style]}>
      {children}
    </Animated.View>
  );
}

export function DocketHeader({ label, count, action }: { label: string; count?: number; action?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.docketHeader}>
      <View style={[styles.dot, { backgroundColor: theme.accent }]} />
      <Caption style={{ flex: 1, fontSize: 10, fontFamily: fonts.sansSemiBold, textTransform: "uppercase", letterSpacing: 2 }}>{label}</Caption>
      {count !== undefined && (
        <View style={[styles.count, { backgroundColor: theme.muted }]}>
          <Caption style={{ fontSize: 10, fontFamily: fonts.sansSemiBold, color: theme.foreground }}>{count}</Caption>
        </View>
      )}
      {action}
    </View>
  );
}

export function EmptyState({ icon: Icon, title, body, action }: { icon: LucideIcon; title: string; body: string; action?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.empty, { borderColor: theme.hairline, backgroundColor: theme.card }]}>
      <View style={[styles.emptyIcon, { backgroundColor: theme.muted }]}>
        <Icon size={28} strokeWidth={1.5} color={theme.accent} />
      </View>
      <Text style={{ fontFamily: fonts.serifSemiBold, fontSize: 20, letterSpacing: -0.3 }}>{title}</Text>
      <Text style={{ textAlign: "center", fontSize: 14, lineHeight: 20, color: theme.mutedForeground }}>{body}</Text>
      {action}
    </View>
  );
}

/** The body of a form sheet: scrolls, and keeps a focused field above the keyboard. */
/**
 * A form sheet's scrolling body, as in the To-do app: focused fields scroll
 * above the keyboard, the sheet drags and scrolls together on Android, its last
 * lines clear the navigation bar at shorter detents, and it has a close button.
 */
export function SheetBody({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const navigation = useNavigation();
  const android = Platform.OS === "android";
  const [viewportHeight, setViewportHeight] = useState(0);
  // On Android the sheet is laid out at its tallest detent and slid down for a
  // shorter one, leaving its bottom off screen. Keep the scroller to the part
  // that shows, so its last lines can scroll clear of the navigation bar.
  const sheet = useRef<ViewInstance>(null);
  const [offScreen, setOffScreen] = useState(0);
  const measure = () =>
    sheet.current?.measureInWindow((_x, y, _width, height) => setOffScreen(Math.max(0, Math.round(y + height - Dimensions.get("screen").height))));
  useEffect(() => {
    if (!android) return;
    // Measured once the sheet has settled; mid-animation it is still sliding in.
    const settled = navigation.addListener("transitionEnd" as never, measure);
    const moved = navigation.addListener("sheetDetentChange" as never, (event: { data?: { stable?: boolean } }) => {
      if (event.data?.stable) measure();
    });
    return () => {
      settled();
      moved();
    };
  });
  return (
    <View ref={sheet} style={{ flex: 1, backgroundColor: theme.card }}>
      {/* Keep the scroller first: iOS discovers it through the first-child chain.
          The sheet itself does not resize when the keyboard opens. */}
      <KeyboardAwareScrollView
        bottomOffset={24}
        style={{ flex: 1, marginTop: android ? 28 : 0, marginBottom: offScreen }}
        nestedScrollEnabled
        onLayout={android ? (event) => setViewportHeight(event.nativeEvent.layout.height) : undefined}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{
          // Android only coordinates nested gestures when content can scroll.
          minHeight: android ? viewportHeight + 1 : undefined,
          padding: 24,
          // Room for the close button above the first line.
          paddingTop: android ? 36 : 60,
          paddingBottom: insets.bottom + 32,
          gap: 24,
        }}
      >
        {children}
      </KeyboardAwareScrollView>
      {/* A visible rim separates the raised sheet from the dimmed page. */}
      <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, styles.sheetRim, { borderColor: theme.mutedForeground }]} />
      {android && (
        <View pointerEvents="none" accessible={false} style={styles.sheetGrabber}>
          <View style={{ width: 40, height: 6, borderRadius: 3, backgroundColor: theme.mutedForeground }} />
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close"
        hitSlop={8}
        onPress={() => navigation.goBack()}
        style={({ pressed }) => [styles.sheetClose, { top: android ? 20 : 16, backgroundColor: theme.muted, opacity: pressed ? 0.7 : 1 }]}
      >
        <X size={18} color={theme.foreground} />
      </Pressable>
    </View>
  );
}

export function SheetTitle({ title, subtitle, eyebrow = "Details" }: { title: string; subtitle?: string; eyebrow?: string }) {
  const theme = useTheme();
  return (
    <View style={{ gap: 8, paddingBottom: 8 }}>
      <Caption style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: 3, color: theme.accent }}>{eyebrow}</Caption>
      <Text accessibilityRole="header" style={{ fontFamily: fonts.serifSemiBold, fontSize: 30, letterSpacing: -0.8 }}>
        {title}
      </Text>
      {subtitle ? <Text style={{ fontSize: 14, color: theme.mutedForeground }}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 16 },
  buttonSm: { minHeight: 44, paddingHorizontal: 16, paddingVertical: 8 },
  buttonMd: { minHeight: 56, paddingHorizontal: 24, paddingVertical: 12 },
  iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 16, borderWidth: 1 },
  search: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 16, borderWidth: 1, paddingLeft: 16, paddingRight: 4 },
  searchInput: { flex: 1, height: 52, fontSize: 15, lineHeight: 20, paddingVertical: 0, includeFontPadding: false, fontFamily: fonts.sans },
  searchClear: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  field: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 18, fontSize: 16, lineHeight: 22, includeFontPadding: false, fontFamily: fonts.sans },
  chip: { minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 8 },
  sheetRim: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 1 },
  sheetGrabber: { position: "absolute", left: 0, right: 0, top: 0, height: 28, alignItems: "center", justifyContent: "center" },
  sheetClose: { position: "absolute", right: 16, width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  docket: { overflow: "hidden", borderRadius: 24, borderWidth: 1 },
  docketHeader: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 12 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  count: { minWidth: 24, alignItems: "center", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 },
  empty: { alignItems: "center", gap: 16, borderRadius: 28, borderWidth: 1, paddingHorizontal: 28, paddingVertical: 48 },
  emptyIcon: { width: 64, height: 64, alignItems: "center", justifyContent: "center", borderRadius: 22 },
});
