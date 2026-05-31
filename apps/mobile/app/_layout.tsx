import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { colors } from "@/theme";

export default function Layout() {
  return (
    <>
      <StatusBar style="dark" />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.ink,
          tabBarInactiveTintColor: colors.muted,
          tabBarStyle: {
            borderTopColor: colors.line,
            backgroundColor: colors.surface,
            height: 68,
            paddingBottom: 10,
            paddingTop: 8
          },
          tabBarLabelStyle: { fontSize: 12, fontWeight: "700" }
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: "监听",
            tabBarIcon: ({ color, size }) => <Ionicons color={color} name="radio-outline" size={size} />
          }}
        />
        <Tabs.Screen
          name="history"
          options={{
            title: "日历",
            tabBarIcon: ({ color, size }) => <Ionicons color={color} name="calendar-clear-outline" size={size} />
          }}
        />
        <Tabs.Screen
          name="settings"
          options={{
            title: "调试",
            tabBarIcon: ({ color, size }) => <Ionicons color={color} name="options-outline" size={size} />
          }}
        />
      </Tabs>
    </>
  );
}
