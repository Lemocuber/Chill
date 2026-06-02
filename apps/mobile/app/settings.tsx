import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { BackendHealth } from "@chill/shared";
import { Card } from "@/components/Card";
import { Screen } from "@/components/Screen";
import { StatusPill } from "@/components/StatusPill";
import { getBackendHealth, getDefaultBackendUrl, loadBackendUrl, normalizeBackendUrl, resetBackendUrl, setBackendUrl } from "@/lib/backend";
import { colors, font } from "@/theme";

export default function SettingsScreen() {
  const [health, setHealth] = useState<BackendHealth | null>(null);
  const [url, setUrl] = useState(getDefaultBackendUrl());
  const [draft, setDraft] = useState(getDefaultBackendUrl());
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const refreshHealth = useCallback(async (targetUrl?: string) => setHealth(await getBackendHealth(targetUrl)), []);

  useEffect(() => {
    loadBackendUrl().then(current => {
      setUrl(current);
      setDraft(current);
      refreshHealth(current);
    });
  }, [refreshHealth]);

  const saveBackendUrl = async () => {
    const next = normalizeBackendUrl(draft);
    if (!next) {
      setMessage("请输入后端地址。");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const saved = await setBackendUrl(next);
      setUrl(saved);
      setDraft(saved);
      await refreshHealth(saved);
      setMessage("已保存。重新开始监听后生效。");
    } catch {
      setMessage("保存失败。");
    } finally {
      setSaving(false);
    }
  };

  const restoreDefault = async () => {
    setSaving(true);
    setMessage("");
    const next = await resetBackendUrl();
    setUrl(next);
    setDraft(next);
    await refreshHealth(next);
    setSaving(false);
    setMessage("已恢复默认地址。");
  };

  return (
    <Screen contentStyle={styles.screenContent}>
      <Card>
        <View style={styles.headerRow}>
          <Text style={styles.sectionTitle}>后端连接</Text>
          <StatusPill label={health?.ok ? "在线" : "未连接"} tone={health?.ok ? "ok" : "idle"} />
        </View>
        <TextInput
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          onChangeText={setDraft}
          placeholder="http://192.168.1.10:3000"
          placeholderTextColor={colors.muted}
          style={styles.input}
          value={draft}
        />
        <View style={styles.actions}>
          <Pressable disabled={saving} onPress={saveBackendUrl} style={({ pressed }) => [styles.actionButton, pressed && styles.pressed, saving && styles.disabled]}>
            <Ionicons color={colors.surface} name="save-outline" size={17} />
            <Text style={styles.actionButtonText}>{saving ? "保存中" : "保存"}</Text>
          </Pressable>
          <Pressable disabled={saving} onPress={restoreDefault} style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed, saving && styles.disabled]}>
            <Ionicons color={colors.moss} name="refresh-outline" size={17} />
            <Text style={styles.secondaryButtonText}>默认</Text>
          </Pressable>
        </View>
        <InfoRow icon="server-outline" label="当前" value={url} />
        {message ? <Text style={styles.message}>{message}</Text> : null}
        <InfoRow icon="pulse-outline" label="模式" value={health?.mode === "provider" ? "真实提供商" : health?.mode === "mock" ? "本机模拟" : "等待连接"} />
        <InfoRow icon="time-outline" label="启动" value={health?.startedAt || "等待连接"} />
      </Card>
      <Card>
        <Text style={styles.sectionTitle}>提供商状态</Text>
        <InfoRow icon="radio-outline" label="ASR" value={health?.qwen.enabled ? health.qwen.model : "模拟 ASR"} />
        <InfoRow icon="speedometer-outline" label="采样率" value={health ? `${health.qwen.sampleRate} Hz` : "等待连接"} />
        <InfoRow icon="flash-outline" label="决策" value={health?.deepseek.enabled ? health.deepseek.model : "模拟决策"} />
        <InfoRow icon="notifications-outline" label="提醒输出" value="alert / level / message" />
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
            <Text style={styles.warningText}>当前 MVP 会保留转写、情绪、决策和提醒事件。</Text>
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
  screenContent: { gap: 12, padding: 14, paddingBottom: 24 },
  headerRow: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", marginBottom: 8 },
  sectionTitle: { color: colors.ink, fontFamily: font, fontSize: 16, fontWeight: "800" },
  input: {
    backgroundColor: colors.quiet,
    borderColor: colors.line,
    borderRadius: 8,
    borderWidth: 1,
    color: colors.ink,
    fontFamily: font,
    fontSize: 15,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 11
  },
  actions: { flexDirection: "row", gap: 10, paddingTop: 10 },
  actionButton: {
    alignItems: "center",
    backgroundColor: colors.moss,
    borderRadius: 8,
    flexDirection: "row",
    gap: 7,
    justifyContent: "center",
    minHeight: 42,
    paddingHorizontal: 16
  },
  actionButtonText: { color: colors.surface, fontFamily: font, fontSize: 14, fontWeight: "800" },
  secondaryButton: {
    alignItems: "center",
    borderColor: colors.line,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    gap: 7,
    justifyContent: "center",
    minHeight: 42,
    paddingHorizontal: 16
  },
  secondaryButtonText: { color: colors.moss, fontFamily: font, fontSize: 14, fontWeight: "800" },
  message: { color: colors.moss, fontFamily: font, fontSize: 13, paddingTop: 8 },
  pressed: { opacity: 0.72 },
  disabled: { opacity: 0.56 },
  row: { alignItems: "flex-start", borderTopColor: colors.line, borderTopWidth: 1, flexDirection: "row", gap: 10, paddingVertical: 12 },
  label: { color: colors.ink, fontFamily: font, fontSize: 14, fontWeight: "800", width: 76 },
  value: { color: colors.muted, flex: 1, fontFamily: font, fontSize: 14, lineHeight: 20 },
  warning: { alignItems: "flex-start", flexDirection: "row", gap: 12 },
  warningCopy: { flex: 1, gap: 4 },
  warningTitle: { color: colors.ink, fontFamily: font, fontSize: 17, fontWeight: "800" },
  warningText: { color: colors.muted, fontFamily: font, fontSize: 14, lineHeight: 21 }
});
