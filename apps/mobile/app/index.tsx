import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, Text, Vibration, View } from "react-native";
import type { AlertEvent, ChillEmotion, PipelineEvent, RiskLevel, SessionState } from "@chill/shared";
import { PageTitle, Screen } from "@/components/Screen";
import { StatusPill } from "@/components/StatusPill";
import { createPipeline, type ChillPipeline } from "@/pipeline";
import { colors, font } from "@/theme";

const emotionLabel: Record<ChillEmotion, string> = {
  neutral: "平稳",
  happy: "轻松",
  sad: "低落",
  angry: "紧绷",
  fearful: "担心",
  disgusted: "抗拒",
  surprised: "意外",
  unknown: "未知"
};

const riskLabel: Record<RiskLevel, string> = {
  none: "平稳",
  low: "留意",
  medium: "需要提醒",
  high: "马上停一下"
};

const reasonLabel: Record<AlertEvent["reasonCode"], string> = {
  none: "没有风险",
  raised_voice: "音量升高",
  harsh_words: "措辞变重",
  interrupting: "打断变多",
  pressure: "压力升高",
  mock_mode: "模拟提醒",
  cooldown: "冷却中"
};

const playNudgeSignal = () => {
  if (Platform.OS === "web") {
    const webWindow = window as Window & typeof globalThis & { webkitAudioContext?: typeof AudioContext };
    const AudioContextCtor = webWindow.AudioContext || webWindow.webkitAudioContext;
    if (!AudioContextCtor) return;
    const context = new AudioContextCtor();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 660;
    oscillator.type = "sine";
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.04, context.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.28);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.3);
    oscillator.onended = () => context.close();
    return;
  }
  Vibration.vibrate([0, 70, 45, 70]);
};

export default function ListeningScreen() {
  const pipeline = useRef<ChillPipeline | null>(null);
  const unsubscribe = useRef<(() => void) | null>(null);
  const [state, setState] = useState<SessionState>("idle");
  const [connection, setConnection] = useState("未连接");
  const [audio, setAudio] = useState("麦克风待命");
  const [errorText, setErrorText] = useState("");
  const [emotion, setEmotion] = useState<ChillEmotion>("unknown");
  const [partial, setPartial] = useState("");
  const [transcript, setTranscript] = useState("");
  const [risk, setRisk] = useState<RiskLevel>("none");
  const [nudge, setNudge] = useState("当前没有提醒，保持自然对话。");
  const [reason, setReason] = useState<AlertEvent["reasonCode"]>("none");
  const [decisionProvider, setDecisionProvider] = useState("决策待命");
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [alert, setAlert] = useState<{ visible: boolean; text: string; risk: RiskLevel; reason: AlertEvent["reasonCode"] }>({
    visible: false,
    text: "",
    risk: "none",
    reason: "none"
  });

  const live = state === "listening" || state === "connecting" || state === "finishing";
  const cooldownSeconds = Math.max(0, Math.ceil((cooldownUntil - now) / 1000));
  const stateLabel = useMemo(() => {
    if (state === "listening") return "正在倾听";
    if (state === "connecting") return "连接中";
    if (state === "finishing") return "收尾中";
    if (state === "error") return "需要处理";
    return "已暂停";
  }, [state]);

  useEffect(() => {
    const timer = cooldownUntil > now || alert.visible ? setInterval(() => setNow(Date.now()), 1000) : undefined;
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [alert.visible, cooldownUntil, now]);

  useEffect(() => {
    if (!alert.visible) return undefined;
    const timer = setTimeout(() => setAlert(current => ({ ...current, visible: false })), 12_000);
    return () => clearTimeout(timer);
  }, [alert.visible, alert.text]);

  useEffect(() => () => {
    unsubscribe.current?.();
    pipeline.current?.stop();
  }, []);

  const onEvent = useCallback((event: PipelineEvent) => {
    if (event.type === "connection") {
      setConnection(event.status === "connected" ? "Qwen 在线" : event.status === "mock" ? "ASR 模拟" : event.status === "connecting" ? "连接 Qwen" : "离线");
    }
    if (event.type === "session") setState(event.state);
    if (event.type === "audio") {
      setAudio(event.status === "permission" ? "等待授权" : event.status === "capturing" ? "麦克风已开启" : event.status === "stopped" ? "麦克风已停止" : event.status === "unsupported" ? "平台不支持" : "麦克风错误");
      if (event.status === "error" || event.status === "unsupported") setErrorText(event.detail || "麦克风启动失败。");
    }
    if (event.type === "emotion") setEmotion(event.emotion);
    if (event.type === "transcript.partial") {
      setPartial(event.text);
      setEmotion(event.emotion);
    }
    if (event.type === "transcript.final") {
      setPartial("");
      setEmotion(event.emotion);
      setTranscript(current => (current ? `${current} ${event.text}` : event.text));
    }
    if (event.type === "alert") {
      setNudge(event.nudge);
      setRisk(event.risk);
      setReason(event.reasonCode);
      setAlert({ visible: true, text: event.nudge, risk: event.risk, reason: event.reasonCode });
      setCooldownUntil(Date.now() + 45_000);
      playNudgeSignal();
    }
    if (event.type === "decision") {
      setRisk(event.decision.risk);
      setReason(event.decision.reasonCode);
      setDecisionProvider(event.decision.provider === "deepseek" ? "DeepSeek 决策" : "模拟决策");
      if (event.decision.nudge) setNudge(event.decision.nudge);
      if (event.decision.cooldownMs) setCooldownUntil(Date.now() + event.decision.cooldownMs);
    }
    if (event.type === "error") {
      setState("error");
      setErrorText(event.message);
    }
  }, []);

  const start = async () => {
    setErrorText("");
    setAudio("麦克风待命");
    setTranscript("");
    setPartial("");
    setRisk("none");
    setReason("none");
    setNudge("当前没有提醒，保持自然对话。");
    setDecisionProvider("决策待命");
    unsubscribe.current?.();
    pipeline.current = await createPipeline();
    unsubscribe.current = pipeline.current.subscribe(onEvent);
    await pipeline.current.start();
  };

  const stop = async () => {
    await pipeline.current?.stop();
    unsubscribe.current?.();
    unsubscribe.current = null;
    pipeline.current = null;
  };

  return (
    <Screen>
      <PageTitle title="家庭对话" subtitle="前台监听对话节奏；需要时用弹出提醒打断升级。" />

      <View style={styles.monitor}>
        <View style={styles.statusRail}>
          <StatusPill label={stateLabel} tone={live ? "live" : state === "error" ? "warn" : "idle"} />
          <StatusPill label={connection} tone={connection.includes("在线") ? "ok" : connection.includes("模拟") ? "warn" : "idle"} />
          <StatusPill label={audio} tone={audio.includes("开启") ? "ok" : audio.includes("错误") || audio.includes("不支持") ? "warn" : "idle"} />
        </View>

        <View style={styles.controlDeck}>
          <View style={[styles.listenOrb, live && styles.listenOrbLive, state === "error" && styles.listenOrbWarn]}>
            <Ionicons color={live ? colors.surface : colors.moss} name={live ? "radio" : "radio-outline"} size={30} />
            <Text style={[styles.orbTitle, live && styles.orbTitleLive]}>{live ? "正在听" : "待开始"}</Text>
            <Text style={[styles.orbMeta, live && styles.orbMetaLive]}>{emotionLabel[emotion]} · {riskLabel[risk]}</Text>
          </View>

          <View style={styles.actionStack}>
            <Pressable disabled={live} onPress={start} style={({ pressed }) => [styles.primaryAction, pressed && styles.pressed, live && styles.disabled]}>
              <Ionicons color={colors.surface} name="play" size={22} />
              <Text style={styles.primaryText}>开始监听</Text>
            </Pressable>
            <Pressable disabled={!live} onPress={stop} style={({ pressed }) => [styles.secondaryAction, pressed && styles.pressed, !live && styles.disabled]}>
              <Ionicons color={colors.ink} name="stop" size={21} />
              <Text style={styles.secondaryText}>停止</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.nudgePanel}>
          <View style={styles.nudgeHeader}>
            <Text style={styles.panelLabel}>提醒状态</Text>
            <Text style={styles.cooldown}>{cooldownSeconds ? `冷却 ${cooldownSeconds}s` : decisionProvider}</Text>
          </View>
          <Text style={styles.nudgeText}>{nudge}</Text>
          <Text style={styles.nudgeMeta}>{reasonLabel[reason]}</Text>
        </View>
      </View>

      <View style={styles.transcriptPanel}>
        <View style={styles.transcriptHeader}>
          <Text style={styles.panelLabel}>对话流</Text>
          <Ionicons color={colors.muted} name="chatbubble-ellipses-outline" size={18} />
        </View>
        <Text style={[styles.transcript, !transcript && !partial && styles.empty]}>
          {transcript || partial ? transcript : "开始后，转写会在这里合并成一段低强调文字。"}
          {partial ? <Text style={styles.partial}> {partial}</Text> : null}
        </Text>
        {errorText ? <Text style={styles.error}>{errorText}</Text> : null}
      </View>

      <Modal transparent visible={alert.visible} animationType="fade" onRequestClose={() => setAlert(current => ({ ...current, visible: false }))}>
        <View style={styles.alertBackdrop}>
          <View style={styles.alertBox}>
            <View style={styles.alertIcon}>
              <Ionicons color={colors.surface} name="notifications" size={24} />
            </View>
            <Text style={styles.alertTitle}>{riskLabel[alert.risk]}</Text>
            <Text style={styles.alertText}>{alert.text}</Text>
            <Text style={styles.alertMeta}>{reasonLabel[alert.reason]} · {cooldownSeconds ? `冷却 ${cooldownSeconds}s` : "可以继续观察"}</Text>
            <Pressable onPress={() => setAlert(current => ({ ...current, visible: false }))} style={({ pressed }) => [styles.dismiss, pressed && styles.pressed]}>
              <Text style={styles.dismissText}>我知道了</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  monitor: { backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 8, borderWidth: 1, gap: 18, padding: 16 },
  statusRail: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  controlDeck: { alignItems: "stretch", flexDirection: "row", gap: 14 },
  listenOrb: { alignItems: "center", aspectRatio: 1, backgroundColor: colors.leaf, borderRadius: 999, flex: 1, justifyContent: "center", minWidth: 142, padding: 14 },
  listenOrbLive: { backgroundColor: colors.moss },
  listenOrbWarn: { backgroundColor: colors.clay },
  orbTitle: { color: colors.ink, fontFamily: font, fontSize: 28, fontWeight: "800", letterSpacing: 0, marginTop: 8 },
  orbTitleLive: { color: colors.surface },
  orbMeta: { color: colors.muted, fontFamily: font, fontSize: 13, fontWeight: "800", marginTop: 4 },
  orbMetaLive: { color: colors.leaf },
  actionStack: { flex: 1, gap: 10, justifyContent: "center", minWidth: 130 },
  primaryAction: { alignItems: "center", backgroundColor: colors.moss, borderRadius: 8, flexDirection: "row", gap: 8, justifyContent: "center", minHeight: 58, paddingHorizontal: 12 },
  secondaryAction: { alignItems: "center", backgroundColor: colors.quiet, borderColor: colors.line, borderRadius: 8, borderWidth: 1, flexDirection: "row", gap: 8, justifyContent: "center", minHeight: 52, paddingHorizontal: 12 },
  disabled: { opacity: 0.42 },
  pressed: { transform: [{ scale: 0.98 }] },
  primaryText: { color: colors.surface, fontFamily: font, fontSize: 16, fontWeight: "800" },
  secondaryText: { color: colors.ink, fontFamily: font, fontSize: 16, fontWeight: "800" },
  nudgePanel: { backgroundColor: colors.quiet, borderRadius: 8, gap: 8, padding: 14 },
  nudgeHeader: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", gap: 10 },
  panelLabel: { color: colors.ink, fontFamily: font, fontSize: 13, fontWeight: "800" },
  cooldown: { color: colors.muted, fontFamily: font, fontSize: 12, fontWeight: "800" },
  nudgeText: { color: colors.ink, fontFamily: font, fontSize: 22, fontWeight: "800", lineHeight: 30 },
  nudgeMeta: { color: colors.muted, fontFamily: font, fontSize: 13, fontWeight: "700" },
  transcriptPanel: { backgroundColor: "#F8F6EF", borderColor: colors.line, borderRadius: 8, borderWidth: 1, gap: 10, padding: 16 },
  transcriptHeader: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  transcript: { color: colors.muted, fontFamily: font, fontSize: 16, lineHeight: 27, minHeight: 132 },
  partial: { color: colors.ink, fontWeight: "700" },
  empty: { color: colors.muted },
  error: { color: colors.clay, fontFamily: font, fontSize: 13, fontWeight: "800", lineHeight: 20 },
  alertBackdrop: { alignItems: "center", backgroundColor: "rgba(37,49,47,0.36)", flex: 1, justifyContent: "center", padding: 22 },
  alertBox: { alignItems: "center", backgroundColor: colors.surface, borderRadius: 8, gap: 10, maxWidth: 420, padding: 22, width: "100%" },
  alertIcon: { alignItems: "center", backgroundColor: colors.clay, borderRadius: 999, height: 50, justifyContent: "center", width: 50 },
  alertTitle: { color: colors.clay, fontFamily: font, fontSize: 17, fontWeight: "800" },
  alertText: { color: colors.ink, fontFamily: font, fontSize: 28, fontWeight: "800", lineHeight: 36, textAlign: "center" },
  alertMeta: { color: colors.muted, fontFamily: font, fontSize: 13, fontWeight: "700" },
  dismiss: { backgroundColor: colors.ink, borderRadius: 8, marginTop: 8, minWidth: 132, paddingHorizontal: 18, paddingVertical: 13 },
  dismissText: { color: colors.surface, fontFamily: font, fontSize: 15, fontWeight: "800", textAlign: "center" }
});
