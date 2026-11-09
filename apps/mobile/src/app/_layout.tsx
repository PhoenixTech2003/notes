import "~/lib/crypto";
import {
  InstrumentSans_400Regular,
  InstrumentSans_500Medium,
  InstrumentSans_600SemiBold,
  InstrumentSans_700Bold,
} from "@expo-google-fonts/instrument-sans";
import {
  Literata_400Regular,
  Literata_500Medium,
  Literata_600SemiBold,
} from "@expo-google-fonts/literata";
import { useFonts } from "expo-font";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { Overlays } from "~/components/overlays";
import { SessionProvider, useSession } from "~/lib/session";
import { fonts, loadThemeMode, useAppColorScheme, useTheme } from "~/lib/theme";
import { WorkspaceProvider } from "~/lib/workspace";

void SplashScreen.preventAutoHideAsync();
void loadThemeMode();

export default function RootLayout() {
  const scheme = useAppColorScheme();
  const theme = useTheme();
  const [fontsLoaded] = useFonts({
    [fonts.sans]: InstrumentSans_400Regular,
    [fonts.sansMedium]: InstrumentSans_500Medium,
    [fonts.sansSemiBold]: InstrumentSans_600SemiBold,
    [fonts.sansBold]: InstrumentSans_700Bold,
    [fonts.serif]: Literata_400Regular,
    [fonts.serifMedium]: Literata_500Medium,
    [fonts.serifSemiBold]: Literata_600SemiBold,
  });
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  if (!fontsLoaded) return null;

  return (
    <KeyboardProvider>
      <ThemeProvider
        value={{
          ...base,
          colors: {
            ...base.colors,
            primary: theme.accent,
            background: theme.background,
            card: theme.card,
            text: theme.foreground,
            border: theme.hairline,
          },
        }}
      >
        <StatusBar style={scheme === "dark" ? "light" : "dark"} />
        <SessionProvider>
          <RootStack />
        </SessionProvider>
        <Overlays />
      </ThemeProvider>
    </KeyboardProvider>
  );
}

/** Only the first launch after signing in waits here, for the account's details. */
function Loading() {
  const theme = useTheme();
  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: theme.background,
      }}
    >
      <ActivityIndicator color={theme.foreground} />
    </View>
  );
}

const sheetOptions = {
  presentation: "formSheet",
  sheetGrabberVisible: true,
  sheetCornerRadius: 24,
  sheetExpandsWhenScrolledToEdge: true,
  sheetInitialDetentIndex: 0,
  sheetLargestUndimmedDetentIndex: "none",
} as const;

function RootStack() {
  const { status } = useSession();
  const theme = useTheme();
  useEffect(() => {
    if (status !== "loading") void SplashScreen.hideAsync();
  }, [status]);
  if (status === "loading") return null;
  const sheet = {
    ...sheetOptions,
    contentStyle: { backgroundColor: theme.card },
  };

  const stack = (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.background },
      }}
    >
      <Stack.Protected guard={status === "signedIn"}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="note/[id]" />
        <Stack.Screen
          name="name"
          options={{ ...sheet, sheetAllowedDetents: [0.45, 1] }}
        />
        <Stack.Screen
          name="task"
          options={{ ...sheet, sheetAllowedDetents: [0.75, 1] }}
        />
        <Stack.Screen
          name="account"
          options={{ ...sheet, sheetAllowedDetents: [0.6, 1] }}
        />
      </Stack.Protected>
      <Stack.Protected guard={status === "signedOut"}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
    </Stack>
  );
  // Only a signed-in phone has a workspace; signing out drops it.
  return status === "signedIn" ? (
    <WorkspaceProvider fallback={<Loading />}>{stack}</WorkspaceProvider>
  ) : (
    stack
  );
}
