import { Tabs } from "expo-router";
import { PillTabBar } from "~/components/pill-tab-bar";

export default function TabsLayout() {
  return (
    <Tabs backBehavior="history" tabBar={(props) => <PillTabBar {...props} />} screenOptions={{ headerShown: false, animation: "shift" }}>
      <Tabs.Screen name="index" options={{ title: "Recent" }} />
      <Tabs.Screen name="folders" options={{ title: "Folders" }} />
      <Tabs.Screen name="search" options={{ title: "Search" }} />
    </Tabs>
  );
}
