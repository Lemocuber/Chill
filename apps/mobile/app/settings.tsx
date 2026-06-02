import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { BackendHealth } from "@chill/shared";
import { Card } from "@/components/Card";
import { Screen } from "@/components/Screen";
import { StatusPill } from "@/components/StatusPill";
import { defaultBackendUrl, getBackendHealth, getBackendUrl, isValidBackendUrl, normalizeBackendUrl, resetBackendUrl, saveBackendUrl } from "@/lib/backend";
import { colors, font } from "@/theme";

export default function SettingsScreen() {
  const [health, setHealth] = useState<BackendHealth | null>(null);
  const [backendUrl, setBackendUrl] = useState(defaultBackendUrl);
  const [draftUrl, setDraftUrl] = useState(defaultBackendUrl);
  const [checking, setChecking] = useState(true);
  const [urlError, setUrlError] = useState("");

  useEffect(() => {
    void loadSettings();
  }, []);

  const loadSettings = async () => {
    const currentUrl = await getBackendUrl();
    setBackendUrl(currentUrl);
    setDraftUrl(currentUrl);
    await refreshHealth();
  };

  const refreshHealth = async () => {
    setChecking(true);
    setHealth(await getBackendHealth());
    setChecking(false);
  };

  const handleSave = async () => {
    const normalized = normalizeBackendUrl(draftUrl);
    if (!isValidBackendUrl(normalized)) {
      setUrlError("请输入有效的 http/https 地址");
      return;
    }
    try {
      setChecking(true);
      setUrlError("");
      const savedUrl = await saveBackendUrl(normalized);
      setBackendUrl(savedUrl);
      setDraftUrl(savedUrl);
      setHealth(await getBackendHealth());
    } catch {
      setUrlError("保存失败，请稍后重试");
    } finally {
      setChecking(false);
    }
  };

  const handleReset = async () => {
    try {
      setChecking(true);
      setUrlError("");
      const resetUrl = await resetBackendUrl();
      setBackendUrl(resetUrl);
      setDraftUrl(resetUrl);
      setHealth(await getBackendHealth());
    } catch {
      setUrlError("重置失败，请稍后重试");
    } finally {
      setChecking(false);
    }
  };

  const normalizedDraft = normalizeBackendUrl(draftUrl);
  const canSave = normalizedDraft !== backendUrl;

  return (
    <Screen contentStyle={styles.screenContent}>
      <Card>
        <View style={styles.headerRow}>
          <Text style={styles.sectionTitle}>后端连接</Text>
          <StatusPill label={checking ? "检查中" : health?.ok ? "在线" : "未连接"} tone={health?.ok ? "ok" : "idle"} />
        </View>
        <InfoRow icon="server-outline" label="当前地址" value={backendUrl} />
        <View style={styles.editor}>
          <Text style={styles.editorLabel}>后端 URL</Text>
          <TextInput
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            onChangeText={setDraftUrl}
            placeholder={defaultBackendUrl}
            placeholderTextColor={colors.muted}
            returnKeyType="done"
            style={[styles.input, urlError ? styles.inputError : null]}
            value={draftUrl}
          />
          {urlError ? <Text style={styles.errorText}>{urlError}</Text> : null}
          <View style={styles.buttonRow}>
            <ActionButton disabled={!canSave || checking} icon="save-outline" label="保存" onPress={handleSave} tone="primary" />
            <ActionButton disabled={checking} icon="refresh-outline" label="重置默认" onPress={handleReset} />
          </View>
        </View>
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

function ActionButton({
  disabled,
  icon,
  label,
  onPress,
  tone
}: {
  disabled?: boolean;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  tone?: "primary";
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        tone === "primary" ? styles.primaryButton : null,
        disabled ? styles.disabledButton : null,
        pressed && !disabled ? styles.pressedButton : null
      ]}
    >
      <Ionicons color={tone === "primary" ? colors.surface : colors.ink} name={icon} size={17} />
      <Text style={[styles.buttonText, tone === "primary" ? styles.primaryButtonText : null]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screenContent: { gap: 12, padding: 14, paddingBottom: 24 },
  headerRow: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", marginBottom: 8 },
  sectionTitle: { color: colors.ink, fontFamily: font, fontSize: 16, fontWeight: "800" },
  editor: { borderTopColor: colors.line, borderTopWidth: 1, gap: 8, paddingVertical: 12 },
  editorLabel: { color: colors.ink, fontFamily: font, fontSize: 14, fontWeight: "800" },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderRadius: 8,
    borderWidth: 1,
    color: colors.ink,
    fontFamily: font,
    fontSize: 14,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  inputError: { borderColor: colors.clay },
  errorText: { color: colors.clay, fontFamily: font, fontSize: 13, fontWeight: "700" },
  buttonRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: {
    alignItems: "center",
    backgroundColor: colors.quiet,
    borderColor: colors.line,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12
  },
  primaryButton: { backgroundColor: colors.moss, borderColor: colors.moss },
  disabledButton: { opacity: 0.45 },
  pressedButton: { opacity: 0.75 },
  buttonText: { color: colors.ink, fontFamily: font, fontSize: 14, fontWeight: "800" },
  primaryButtonText: { color: colors.surface },
  row: { alignItems: "flex-start", borderTopColor: colors.line, borderTopWidth: 1, flexDirection: "row", gap: 10, paddingVertical: 12 },
  label: { color: colors.ink, fontFamily: font, fontSize: 14, fontWeight: "800", width: 76 },
  value: { color: colors.muted, flex: 1, fontFamily: font, fontSize: 14, lineHeight: 20 },
  warning: { alignItems: "flex-start", flexDirection: "row", gap: 12 },
  warningCopy: { flex: 1, gap: 4 },
  warningTitle: { color: colors.ink, fontFamily: font, fontSize: 17, fontWeight: "800" },
  warningText: { color: colors.muted, fontFamily: font, fontSize: 14, lineHeight: 21 }
});
