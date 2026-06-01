import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { BackendHealth } from "@chill/shared";
import { Card } from "@/components/Card";
import { PageTitle, Screen } from "@/components/Screen";
import { StatusPill } from "@/components/StatusPill";
import { backendUrl, getBackendHealth } from "@/lib/backend";
import { colors, font } from "@/theme";

export default function SettingsScreen() {
  const [health, setHealth] = useState<BackendHealth | null>(null);

  useEffect(() => {
    getBackendHealth().then(setHealth);
  }, []);

  const repeatSuppression = health ? `${Math.round(health.alertCooldownMs / 1000)} 秒` : "后端返回后显示";

  return (
    <Screen>
      <PageTitle title="调试设置" subtitle="后端、提供商和本地留存状态集中放在这里，不占用监听主屏。" />
      <Card>
        <View style={styles.headerRow}>
          <Text style={styles.sectionTitle}>后端连接</Text>
          <StatusPill label={health?.ok ? "在线" : "未连接"} tone={health?.ok ? "ok" : "idle"} />
        </View>
        <InfoRow icon="server-outline" label="地址" value={backendUrl} />
        <InfoRow icon="pulse-outline" label="模式" value={health?.mode === "provider" ? "真实提供商" : health?.mode === "mock" ? "本机模拟" : "等待连接"} />
        <InfoRow icon="time-outline" label="启动" value={health?.startedAt || "等待连接"} />
      </Card>
      <Card>
        <Text style={styles.sectionTitle}>提供商状态</Text>
        <InfoRow icon="radio-outline" label="ASR" value={health?.qwen.enabled ? health.qwen.model : "模拟 ASR"} />
        <InfoRow icon="speedometer-outline" label="采样率" value={health ? `${health.qwen.sampleRate} Hz` : "等待连接"} />
        <InfoRow icon="flash-outline" label="决策" value={health?.deepseek.enabled ? health.deepseek.model : "模拟决策"} />
        <InfoRow icon="notifications-outline" label="提醒抑制" value={repeatSuppression} />
      </Card>
      <Card tone="quiet">
        <Text style={styles.sectionTitle}>Android 包与存储</Text>
        <InfoRow icon="cube-outline" label="包名" value="dev.lemoc.chill" />
        <InfoRow icon="folder-open-outline" label="移动端目录" value="/sdcard/Android/data/dev.lemoc.chill/files" />
        <InfoRow icon="desktop-outline" label="服务端目录" value={health?.debug.dataDir || "启动后由后端返回"} />
        <InfoRow icon="archive-outline" label="本地留存" value={health?.debug.retention === "always_on" ? "MVP 调试默认开启" : "等待连接"} />
      </Card>
      <Card tone="leaf">
        <View style={styles.warning}>
          <Ionicons color={colors.clay} name="warning-outline" size={22} />
          <View style={styles.warningCopy}>
            <Text style={styles.warningTitle}>调试保留已开启</Text>
            <Text style={styles.warningText}>当前 MVP 会保留转写、情绪、决策和提醒事件。不要把 API Key 写入移动端或调试文件。</Text>
          </View>
        </View>
      </Card>
    </Screen>
  );
}

function InfoRow({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Ionicons color={colors.moss} name={icon} size={19} />
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", marginBottom: 8 },
  sectionTitle: { color: colors.ink, fontFamily: font, fontSize: 16, fontWeight: "800" },
  row: { alignItems: "flex-start", borderTopColor: colors.line, borderTopWidth: 1, flexDirection: "row", gap: 10, paddingVertical: 12 },
  label: { color: colors.ink, fontFamily: font, fontSize: 14, fontWeight: "800", width: 76 },
  value: { color: colors.muted, flex: 1, fontFamily: font, fontSize: 14, lineHeight: 20 },
  warning: { alignItems: "flex-start", flexDirection: "row", gap: 12 },
  warningCopy: { flex: 1, gap: 4 },
  warningTitle: { color: colors.ink, fontFamily: font, fontSize: 17, fontWeight: "800" },
  warningText: { color: colors.muted, fontFamily: font, fontSize: 14, lineHeight: 21 }
});
