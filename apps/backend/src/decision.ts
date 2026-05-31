import type { DecisionInput, DecisionResult } from "@chill/shared";
import { appConfig } from "./config.js";
import { appendJsonl } from "./storage.js";

const safeNudges = ["先停一下，换个说法。", "语气放轻一点。", "先听孩子说完。", "慢一点，留个空白。"];

const id = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;

const mockDecision = (input: DecisionInput, startedAt: number): DecisionResult => {
  const text = input.transcript;
  const risky = /闭嘴|怎么这么|你总是|别哭|不许|烦死|没用|吼|快点/.test(text) || input.emotion === "angry";
  return {
    id: id("decision"),
    sessionId: input.sessionId,
    risk: risky ? "medium" : "none",
    reasonCode: risky ? "mock_mode" : "none",
    nudge: risky ? safeNudges[Math.floor(Math.random() * safeNudges.length)] : null,
    confidence: risky ? 0.72 : 0.28,
    cooldownMs: appConfig.alertCooldownMs,
    provider: "mock",
    latencyMs: Date.now() - startedAt,
    at: new Date().toISOString()
  };
};

const normalizeDecision = (input: DecisionInput, raw: unknown, startedAt: number): DecisionResult => {
  const parsed = typeof raw === "object" && raw ? (raw as Record<string, unknown>) : {};
  const nudge = typeof parsed.nudge === "string" && safeNudges.some(item => item === parsed.nudge)
    ? parsed.nudge
    : null;
  return {
    id: id("decision"),
    sessionId: input.sessionId,
    risk: ["none", "low", "medium", "high"].includes(String(parsed.risk)) ? (parsed.risk as DecisionResult["risk"]) : "none",
    reasonCode: ["none", "raised_voice", "harsh_words", "interrupting", "pressure", "cooldown"].includes(String(parsed.reasonCode))
      ? (parsed.reasonCode as DecisionResult["reasonCode"])
      : "none",
    nudge,
    confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0)),
    cooldownMs: Math.max(10_000, Number(parsed.cooldownMs) || appConfig.alertCooldownMs),
    provider: "deepseek",
    latencyMs: Date.now() - startedAt,
    at: new Date().toISOString()
  };
};

export const decide = async (input: DecisionInput): Promise<DecisionResult> => {
  const startedAt = Date.now();
  await appendJsonl(input.sessionId, "decision-inputs.jsonl", { ...input, at: new Date().toISOString() });

  if (!appConfig.deepseek.apiKey) {
    const result = mockDecision(input, startedAt);
    await appendJsonl(input.sessionId, "decisions.jsonl", result);
    return result;
  }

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
            "你是家庭对话实时提醒分类器。只输出 JSON，不要解释。字段：risk(none|low|medium|high), reasonCode(none|raised_voice|harsh_words|interrupting|pressure|cooldown), nudge(必须是空值或以下中文之一：先停一下，换个说法。/语气放轻一点。/先听孩子说完。/慢一点，留个空白。), confidence(0-1), cooldownMs。提醒必须温和、短、非评判。"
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
  const result = normalizeDecision(input, JSON.parse(content), startedAt);
  await appendJsonl(input.sessionId, "decisions.jsonl", result);
  return result;
};
