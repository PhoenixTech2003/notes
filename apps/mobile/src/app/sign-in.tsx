import * as Haptics from "expo-haptics";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { Logo } from "~/components/logo";
import { Caption, Text } from "~/components/ui";
import { useSession } from "~/lib/session";
import { fonts, useTheme } from "~/lib/theme";
import { showToast } from "~/lib/ui-state";

/** Google sign-in, approved in the browser through the web app. */
export default function SignIn() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { signIn } = useSession();
  const [pending, setPending] = useState(false);

  async function start() {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setPending(true);
    const error = await signIn().catch((cause: unknown) => (cause instanceof Error ? cause.message : String(cause)));
    setPending(false);
    if (error) showToast(error, "error");
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 28, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 20 }}
    >
      <View style={{ flex: 1, justifyContent: "center", gap: 40, paddingVertical: 48 }}>
        <Animated.View entering={FadeInDown.duration(450)} style={{ gap: 32 }}>
          <View style={{ width: 80, height: 80, alignItems: "center", justifyContent: "center", borderRadius: 26, backgroundColor: "#1f2124" }}>
            <Logo size={46} />
          </View>
          <View style={{ gap: 12 }}>
            <Caption style={{ fontFamily: fonts.sansSemiBold, textTransform: "uppercase", letterSpacing: 3, color: theme.accent }}>Notes</Caption>
            <Text style={{ fontFamily: fonts.serifMedium, fontSize: 40, lineHeight: 48, letterSpacing: -1.2 }}>
              Somewhere to keep what you’re thinking.
            </Text>
            <Text style={{ maxWidth: 320, fontSize: 15, lineHeight: 24, color: theme.mutedForeground }}>
              Your folders, notes and brainstorms, together again. Continue with Google in your browser, then connect this phone.
            </Text>
          </View>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(120).duration(450)}>
          <Pressable
            onPress={() => void start()}
            disabled={pending}
            accessibilityRole="button"
            accessibilityLabel="Continue with Google"
            style={({ pressed }) => ({
              height: 56,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
              borderRadius: 20,
              borderWidth: 1,
              borderColor: theme.hairline,
              backgroundColor: theme.card,
              opacity: pressed ? 0.7 : 1,
              shadowColor: "#1f2124",
              shadowOpacity: 0.08,
              shadowRadius: 10,
              shadowOffset: { width: 0, height: 4 },
              elevation: 2,
            })}
          >
            {pending ? <ActivityIndicator color={theme.foreground} /> : <GoogleMark />}
            <Text style={{ fontSize: 16, fontFamily: fonts.sansSemiBold }}>{pending ? "Waiting for the browser…" : "Continue with Google"}</Text>
          </Pressable>
        </Animated.View>
      </View>

      <Caption style={{ textAlign: "center", fontSize: 10 }}>© {new Date().getFullYear()} Notes</Caption>
    </ScrollView>
  );
}

/** Google's "G", as its brand guidelines require on sign-in buttons. */
function GoogleMark() {
  return (
    <Svg width={20} height={20} viewBox="0 0 48 48">
      <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </Svg>
  );
}
