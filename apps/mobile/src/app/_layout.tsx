import "~/lib/crypto";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { useColorScheme } from "react-native";
import { SessionProvider, useSession } from "~/lib/session";
import { usePalette } from "~/lib/theme";
import { WorkspaceProvider } from "~/lib/workspace";

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const scheme = useColorScheme();
  const palette = usePalette();
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider
      value={{
        ...base,
        colors: {
          ...base.colors,
          background: palette.background,
          card: palette.background,
          text: palette.text,
          primary: palette.accent,
          border: palette.border,
        },
      }}
    >
      <SessionProvider>
        <Routes />
      </SessionProvider>
      <StatusBar style="auto" />
    </ThemeProvider>
  );
}

function Routes() {
  const { status } = useSession();
  useEffect(() => {
    if (status !== "loading") void SplashScreen.hideAsync();
  }, [status]);
  if (status === "loading") return null;

  return (
    // Keyed so signing out drops the previous account's notes.
    <WorkspaceProvider key={status}>
      <Stack
        screenOptions={{
          headerShadowVisible: false,
          headerBackButtonDisplayMode: "minimal",
        }}
      >
        <Stack.Protected guard={status === "signedIn"}>
          <Stack.Screen
            name="index"
            options={{ title: "Notes", headerLargeTitle: true }}
          />
          <Stack.Screen name="folder/[id]" options={{ title: "" }} />
          <Stack.Screen name="note/[id]" options={{ title: "" }} />
          <Stack.Screen
            name="search"
            options={{ title: "Search", presentation: "modal" }}
          />
        </Stack.Protected>
        <Stack.Protected guard={status === "signedOut"}>
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </WorkspaceProvider>
  );
}
