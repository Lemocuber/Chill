import type { DecisionInput, DecisionResult } from "@chill/shared";
import { appConfig } from "./config.js";
import { appendJsonl } from "./storage.js";

const safeNudges = ["先停一下，换个说法。", "语气放轻一点。", "先听孩子说完。", "慢一点，留个空白。"];
const lastAlertBySession = new Map<string, number>();
const reasonCodes = ["none", "raised_voice", "harsh_words", "interrupting", "pressure", "cooldown"] as readonly string[];
const riskLevels = ["none", "low", "medium", "high"] as const;

const id = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
const stableNudge = (text: string) =>
  safeNudges[[...text].reduce((sum, char) => sum + char.codePointAt(0)!, 0) % safeNudges.length];

type StoredAlertEvent = {
  id: string;
  type: "alert";
  status: "emitted" | "suppressed";
  sessionId: string;
  decisionId: string;
  risk: DecisionResult["risk"];
  reasonCode: DecisionResult["reasonCode"];
  nudge: string | null;
  cooldownMs: number;
  lastAlertAt?: string;
  suppressedReason?: "cooldown";
  at: string;
};

const toMs = (value?: string) => {
  const parsed = value ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : 0;
};

const lastAlertAt = (input: DecisionInput) => Math.max(lastAlertBySession.get(input.sessionId) || 0, toMs(input.lastAlertAt));

const alertEvent = (
  input: DecisionInput,
  decision: DecisionResult,
  status: StoredAlertEvent["status"],
  atMs: number,
  lastAtMs?: number
): StoredAlertEvent => ({
  id: id("alert"),
  type: "alert",
  status,
  sessionId: input.sessionId,
  decisionId: decision.id,
  risk: decision.risk,
  reasonCode: decision.reasonCode,
  nudge: decision.nudge,
  cooldownMs: appConfig.alertCooldownMs,
  lastAlertAt: lastAtMs ? new Date(lastAtMs).toISOString() : undefined,
  suppressedReason: status === "suppressed" ? "cooldown" : undefined,
  at: new Date(atMs).toISOString()
});

const applyAlertPolicy = async (input: DecisionInput, decision: DecisionResult): Promise<DecisionResult> => {
  if (!decision.nudge || decision.risk === "none") return decision;

  const now = toMs(decision.at) || Date.now();
  const previous = lastAlertAt(input);
  if (previous && now - previous < appConfig.alertCooldownMs) {
    await appendJsonl(input.sessionId, "alerts.jsonl", alertEvent(input, decision, "suppressed", now, previous));
    return { ...decision, reasonCode: "cooldown", nudge: null, cooldownMs: appConfig.alertCooldownMs };
  }

  lastAlertBySession.set(input.sessionId, now);
  await appendJsonl(input.sessionId, "alerts.jsonl", alertEvent(input, decision, "emitted", now));
  return { ...decision, cooldownMs: appConfig.alertCooldownMs };
};

const mockDecision = (input: DecisionInput, startedAt: number): DecisionResult => {
  const text = input.transcript;
  const risky = /闭嘴|怎么这么|你总是|别哭|不许|烦死|没用|吼|快点/.test(text) || input.emotion === "angry";
  return {
    id: id("decision"),
    sessionId: input.sessionId,
    risk: risky ? "medium" : "none",
    reasonCode: risky ? "mock_mode" : "none",
    nudge: risky ? stableNudge(text) : null,
    confidence: risky ? 0.72 : 0.28,
    cooldownMs: appConfig.alertCooldownMs,
    provider: "mock",
    latencyMs: Date.now() - startedAt,
    at: new Date().toISOString()
  };
};

const normalizeDecision = (input: DecisionInput, raw: unknown, startedAt: number): DecisionResult => {
  const parsed = typeof raw === "object" && raw ? (raw as Record<string, unknown>) : {};
  const riskValue = String(parsed.risk || parsed.severity || "none");
  const shouldAlert = typeof parsed.shouldAlert === "boolean" ? parsed.shouldAlert : riskValue !== "none";
  const nudge = typeof parsed.nudge === "string" && safeNudges.some(item => item === parsed.nudge)
    ? parsed.nudge
    : typeof parsed.shortNudge === "string" && safeNudges.some(item => item === parsed.shortNudge)
      ? parsed.shortNudge
    : null;
  const risk = riskLevels.includes(riskValue as DecisionResult["risk"])
    ? (riskValue as DecisionResult["risk"])
    : shouldAlert
      ? "low"
      : "none";
  return {
    id: id("decision"),
    sessionId: input.sessionId,
    risk,
    reasonCode: reasonCodes.includes(String(parsed.reasonCode) as DecisionResult["reasonCode"])
      ? (parsed.reasonCode as DecisionResult["reasonCode"])
      : risk === "none"
        ? "none"
        : "pressure",
    nudge: shouldAlert && risk !== "none" ? nudge || stableNudge(input.transcript) : null,
    confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0)),
    cooldownMs: appConfig.alertCooldownMs,
    provider: "deepseek",
    latencyMs: Date.now() - startedAt,
    at: new Date().toISOString()
  };
};

const parseDecisionJson = (content: string) => {
  try {
    return JSON.parse(content);
  } catch {
    const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
    if (fenced) return JSON.parse(fenced);
    const object = content.match(/\{[\s\S]*\}/)?.[0];
    if (object) return JSON.parse(object);
    throw new Error("DeepSeek returned malformed JSON");
  }
};

const fallbackDecision = async (input: DecisionInput, startedAt: number, error: unknown) => {
  await appendJsonl(input.sessionId, "provider-errors.jsonl", {
    provider: "deepseek",
    message: error instanceof Error ? error.message : String(error),
    at: new Date().toISOString()
  });
  return mockDecision(input, startedAt);
};

export const decide = async (input: DecisionInput): Promise<DecisionResult> => {
  const startedAt = Date.now();
  await appendJsonl(input.sessionId, "decision-inputs.jsonl", { ...input, at: new Date().toISOString() });

  if (appConfig.mockDecision || !appConfig.deepseek.apiKey) {
    const result = await applyAlertPolicy(input, mockDecision(input, startedAt));
    await appendJsonl(input.sessionId, "decisions.jsonl", result);
    return result;
  }

  let decision: DecisionResult;
  try {
    const response = await fetch(`${appConfig.deepseek.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${appConfig.deepseek.apiKey}`
      },
      body: JSON.stringify({
        model: appConfig.deepseek.model,
        messages: [
          {
            role: "system",
            content:
              "你是家庭对话实时提醒分类器。只输出严格 JSON，不要解释。字段：shouldAlert(boolean), severity(none|low|medium|high), risk(none|low|medium|high), reasonCode(none|raised_voice|harsh_words|interrupting|pressure|cooldown), shortNudge(必须是空值或以下中文之一：先停一下，换个说法。/语气放轻一点。/先听孩子说完。/慢一点，留个空白。), nudge(同 shortNudge), confidence(0-1)。提醒必须温和、短、非评判。"
          },
          {
            role: "user",
            content: JSON.stringify({
              latest: input.transcript,
              recent: input.recentTranscripts,
              emotion: input.emotion,
              lastAlertAt: input.lastAlertAt,
              latencyBudgetMs: 3000
            })
          }
        ],
        response_format: { type: "json_object" },
        thinking: { type: "disabled" },
        max_tokens: 180,
        stream: false
      })
    });

    if (!response.ok) throw new Error(`DeepSeek decision failed: ${response.status} ${await response.text()}`);

    const json = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = json.choices?.[0]?.message?.content || "{}";
    decision = normalizeDecision(input, parseDecisionJson(content), startedAt);
  } catch (error) {
    decision = await fallbackDecision(input, startedAt, error);
  }

  const result = await applyAlertPolicy(input, decision);
  await appendJsonl(input.sessionId, "decisions.jsonl", result);
  return result;
};
