import { useQuery } from "convex/react";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import { LogOut, RefreshCw, UserRound } from "lucide-react-native";
import { useSyncStatus, useWorkspace } from "~/lib/workspace";
import { useState } from "react";
import { View } from "react-native";
import { api } from "@convex/_generated/api";
import { Button, Caption, Docket, DocketHeader, Segmented, SheetBody, Text } from "~/components/ui";
import { useSession } from "~/lib/session";
import { fonts, setThemeMode, useTheme, useThemeMode } from "~/lib/theme";
import { showDialog, showToast } from "~/lib/ui-state";

export default function Account() {
  const theme = useTheme();
  const mode = useThemeMode();
  const user = useQuery(api.global.queries.getCurrentUser);
  const { signOut } = useSession();
  const [checking, setChecking] = useState(false);

  async function checkForUpdate() {
    setChecking(true);
    try {
      const result = await Updates.checkForUpdateAsync();
      if (!result.isAvailable) showToast("You have the latest version");
      else await Updates.fetchUpdateAsync();
    } catch {
      showToast("Couldn’t check for updates", "error");
    } finally {
      setChecking(false);
    }
  }

  return (
    <SheetBody>
      <View style={{ alignItems: "center", gap: 12, paddingVertical: 16 }}>
        <View style={{ width: 80, height: 80, alignItems: "center", justifyContent: "center", borderRadius: 28, backgroundColor: theme.muted }}>
          <UserRound size={32} strokeWidth={1.5} color={theme.accent} />
        </View>
        <Text style={{ fontSize: 28, fontFamily: fonts.serifSemiBold, letterSpacing: -0.5 }}>{user?.name ?? "Your account"}</Text>
        {user?.email ? <Caption style={{ fontSize: 12 }}>{user.email}</Caption> : null}
      </View>

      <SyncCard />

      <Docket>
        <DocketHeader label="Appearance" />
        <View style={{ gap: 12, padding: 16 }}>
          <Segmented
            value={mode}
            onChange={setThemeMode}
            options={[
              { value: "system", label: "System" },
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
            ]}
          />
          <Text style={{ fontSize: 14, lineHeight: 20, color: theme.mutedForeground }}>
            System follows your phone’s setting. The sun and moon button in the header switches between light and dark.
          </Text>
        </View>
      </Docket>

      <Docket>
        <DocketHeader label="App" />
        <View style={{ gap: 12, padding: 16 }}>
          <Text style={{ fontSize: 14, lineHeight: 20, color: theme.mutedForeground }}>
            Version {Constants.expoConfig?.version}
            {Updates.updateId ? ` · update ${Updates.updateId.slice(0, 8)}` : ""}. New versions download on their own and apply when you restart.
          </Text>
          {Updates.isEnabled && !__DEV__ && (
            <Button label={checking ? "Checking…" : "Check for updates"} icon={RefreshCw} variant="outline" size="sm" disabled={checking} onPress={() => void checkForUpdate()} />
          )}
        </View>
      </Docket>

      <Button
        label="Sign out"
        icon={LogOut}
        variant="outline"
        onPress={() =>
          showDialog("Sign out?", "Your notes stay in your account; sign in again to see them here.", [
            { text: "Cancel", style: "cancel" },
            { text: "Sign out", style: "destructive", onPress: () => void signOut() },
          ])
        }
      />
    </SheetBody>
  );
}

const SYNC_COPY = {
  synced: "Everything is saved to the cloud.",
  syncing: "Sending your latest changes…",
  loading: "Downloading your folders and notes…",
  offline: "You’re offline. Changes are saved on this phone and sync when you’re back online.",
  error: "Sync needs attention.",
} as const;

function SyncCard() {
  const theme = useTheme();
  const { store } = useWorkspace();
  const { status, error, pending } = useSyncStatus();
  return (
    <Docket>
      <DocketHeader label="Sync" />
      <View style={{ gap: 12, padding: 16 }}>
        <Text style={{ fontSize: 14, lineHeight: 20 }}>
          {SYNC_COPY[status]}
          {status === "offline" && pending ? " Some changes are waiting to be sent." : ""}
        </Text>
        {error ? (
          <>
            <Text style={{ fontSize: 14, lineHeight: 20, color: theme.destructive }}>{error} Your edits on this phone are kept.</Text>
            <Button label="Retry sync" icon={RefreshCw} variant="outline" size="sm" onPress={() => store.retry()} />
          </>
        ) : null}
      </View>
    </Docket>
  );
}
