import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import { colors } from "@/theme";

export default function Layout() {
  const { height, width } = useWindowDimensions();
  const landscapeWeb = Platform.OS === "web" && width > height && width >= 760;
  const appFrameSize = landscapeWeb ? { height: Math.floor(height * 0.95), width: Math.min(430, Math.floor(width * 0.95)) } : null;

  return (
    <View style={[styles.root, landscapeWeb && styles.rootLandscapeWeb]}>
      <View style={[styles.appFrame, landscapeWeb ? [styles.appFrameLandscapeWeb, appFrameSize] : styles.appFrameFull]}>
        <StatusBar style="dark" />
        <Tabs
          screenOptions={{
            headerShown: false,
            tabBarActiveTintColor: colors.ink,
            tabBarInactiveTintColor: colors.muted,
            tabBarStyle: styles.tabBar,
            tabBarLabelStyle: styles.tabBarLabel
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
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.bg, flex: 1 },
  rootLandscapeWeb: { alignItems: "center", justifyContent: "center" },
  appFrame: { width: "100%" },
  appFrameFull: { flex: 1 },
  appFrameLandscapeWeb: { borderColor: colors.line, borderRadius: 18, borderWidth: 1, overflow: "hidden" },
  tabBar: { borderTopColor: colors.line, backgroundColor: colors.surface, height: 68, paddingBottom: 10, paddingTop: 8 },
  tabBarLabel: { fontSize: 12, fontWeight: "700" }
});
