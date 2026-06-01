import type { AlertLevel, DecisionInput, DecisionResult } from "@chill/shared";
import { appConfig } from "./config.js";
import { appendJsonl } from "./storage.js";

const levelValues = ["none", "soft", "urgent"] as const;
const safeNudges = ["先停一下，换个说法。", "语气放轻一点。", "先听孩子说完。", "慢一点，留个空白。"];

const id = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
const short = (value: string, fallback: string) => {
  const trimmed = value.trim().replace(/\s+/g, " ");
  return trimmed ? [...trimmed].slice(0, 48).join("") : fallback;
};
const stableNudge = (text: string) =>
  safeNudges[[...text].reduce((sum, char) => sum + char.codePointAt(0)!, 0) % safeNudges.length];

const legacyLevel = (value: string): AlertLevel | undefined => {
  if (value === "none") return "none";
  if (value === "low" || value === "medium") return "soft";
  if (value === "high") return "urgent";
  return undefined;
};

const coerceLevel = (value: unknown, alert: boolean): AlertLevel => {
  const text = String(value || "");
  if (levelValues.includes(text as AlertLevel)) return alert && text === "none" ? "soft" : text as AlertLevel;
  const legacy = legacyLevel(text);
  return legacy ? (alert && legacy === "none" ? "soft" : legacy) : alert ? "soft" : "none";
};

const providerFallback = async (input: DecisionInput, startedAt: number, error: unknown): Promise<DecisionResult> => {
  await appendJsonl(input.sessionId, "provider-errors.jsonl", {
    provider: "deepseek",
    message: error instanceof Error ? error.message : String(error),
    at: new Date().toISOString()
  });
  return {
    id: id("decision"),
    sessionId: input.sessionId,
    alert: false,
    level: "none",
    message: null,
    reason: "provider_error",
    provider: "deepseek",
    latencyMs: Date.now() - startedAt,
    at: new Date().toISOString()
  };
};

const mockDecision = (input: DecisionInput, startedAt: number): DecisionResult => {
  const risky = /闭嘴|怎么这么|你总是|别哭|不许|烦死|没用|吼|快点|废物|滚/.test(input.transcript) || input.emotion === "angry";
  return {
    id: id("decision"),
    sessionId: input.sessionId,
    alert: risky,
    level: risky ? "soft" : "none",
    message: risky ? stableNudge(input.transcript) : null,
    reason: risky ? "mock_escalation_signal" : "no_escalation_signal",
    provider: "mock",
    latencyMs: Date.now() - startedAt,
    at: new Date().toISOString()
  };
};

const normalizeDecision = (input: DecisionInput, raw: unknown, startedAt: number): DecisionResult => {
  const parsed = typeof raw === "object" && raw ? (raw as Record<string, unknown>) : {};
  const legacyAlert = parsed.shouldAlert;
  const alert = typeof parsed.alert === "boolean"
    ? parsed.alert
    : typeof legacyAlert === "boolean"
      ? legacyAlert
      : coerceLevel(parsed.level || parsed.risk || parsed.severity, false) !== "none";
  const level = coerceLevel(parsed.level || parsed.risk || parsed.severity, alert);
  const message = alert
    ? short(
      typeof parsed.message === "string" ? parsed.message : typeof parsed.nudge === "string" ? parsed.nudge : typeof parsed.shortNudge === "string" ? parsed.shortNudge : "",
      stableNudge(input.transcript)
    )
    : null;

  return {
    id: id("decision"),
    sessionId: input.sessionId,
    alert,
    level: alert ? level : "none",
    message,
    reason: short(typeof parsed.reason === "string" ? parsed.reason : typeof parsed.reasonCode === "string" ? parsed.reasonCode : "", alert ? "escalation_signal" : "no_escalation_signal"),
    provider: "deepseek",
    latencyMs: Date.now() - startedAt,
    at: new Date().toISOString()
  };
};

export const normalizeDecisionForTest = normalizeDecision;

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

const systemPrompt = `你是 Chill 的实时家庭对话提醒引擎。输入是正在进行的家庭对话转写，主要是父母对孩子说话。目标是在语气、措辞或互动方式升级到伤害之前，温和打断升级。

只输出 JSON，不要 Markdown，不要解释。输出 schema 必须正好使用这些字段：
{"alert": boolean, "level": "none" | "soft" | "urgent", "message": string | null, "reason": string}

规则：
- alert=false 表示无需打断，level 必须是 "none"，message 必须是 null。
- alert=true 表示现在应该全屏提醒父母停一下；level 用 "soft" 或 "urgent"。
- message 必须是你生成的简短中文提醒，不要限制在固定短语里，语气温和、非评判，尽量 6-14 个汉字。
- harsh insult、羞辱、威胁、粗口、持续压迫或明显打断孩子时提醒。即使没有高声，也要关注词义和互动压力。
- 低延迟优先，按最近转写和上下文做判断，不要长篇推理。

示例：
用户输入 {"latestTranscript":"我们先把书包放好，等下再一起看作业。","recentContext":["今天学校怎么样？"],"qwenEmotion":"neutral","latencyBudgetMs":3000}
输出 {"alert":false,"level":"none","message":null,"reason":"neutral_family_talk"}

用户输入 {"latestTranscript":"你怎么这么笨，这么简单都不会？","recentContext":["我不会这题。"],"qwenEmotion":"angry","latencyBudgetMs":3000}
输出 {"alert":true,"level":"urgent","message":"先停一下，别伤人。","reason":"harsh_insult"}

用户输入 {"latestTranscript":"快点快点，别解释了，马上给我写完。","recentContext":["我想说一下我的想法。"],"qwenEmotion":"neutral","latencyBudgetMs":3000}
输出 {"alert":true,"level":"soft","message":"慢一点，听他说完。","reason":"pressure_and_interruption"}`;

const decisionMessages = (input: DecisionInput) => [
  { role: "system", content: systemPrompt },
  {
    role: "user",
    content: JSON.stringify({
      latestTranscript: input.transcript,
      recentContext: input.recentTranscripts,
      qwenEmotion: input.emotion,
      latencyBudgetMs: 3000
    })
  }
] as const;

const recordAlert = async (input: DecisionInput, decision: DecisionResult) => {
  if (!decision.alert || !decision.message) return;
  await appendJsonl(input.sessionId, "alerts.jsonl", {
    id: id("alert"),
    type: "alert",
    sessionId: input.sessionId,
    decisionId: decision.id,
    level: decision.level,
    message: decision.message,
    reason: decision.reason,
    at: decision.at
  });
};

export const decide = async (input: DecisionInput): Promise<DecisionResult> => {
  const startedAt = Date.now();
  await appendJsonl(input.sessionId, "decision-inputs.jsonl", {
    sessionId: input.sessionId,
    latestTranscript: input.transcript,
    recentContext: input.recentTranscripts,
    qwenEmotion: input.emotion,
    latencyBudgetMs: 3000,
    sessionStartedAt: input.sessionStartedAt,
    at: new Date().toISOString()
  });

  if (appConfig.mockDecision || !appConfig.deepseek.apiKey) {
    const result = mockDecision(input, startedAt);
    await recordAlert(input, result);
    await appendJsonl(input.sessionId, "decisions.jsonl", result);
    return result;
  }

  const messages = decisionMessages(input);
  const requestBody = {
    model: appConfig.deepseek.model,
    messages,
    response_format: { type: "json_object" },
    thinking: { type: "disabled" },
    max_tokens: 140,
    stream: false
  };
  await appendJsonl(input.sessionId, "decision-requests.jsonl", {
    provider: "deepseek",
    url: `${appConfig.deepseek.baseUrl}/chat/completions`,
    body: requestBody,
    at: new Date().toISOString()
  });

  let decision: DecisionResult;
  try {
    const response = await fetch(`${appConfig.deepseek.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${appConfig.deepseek.apiKey}`
      },
      body: JSON.stringify(requestBody)
    });
    const rawText = await response.text();
    const latencyMs = Date.now() - startedAt;
    let content = "";
    if (rawText) {
      try {
        const json = JSON.parse(rawText) as { choices?: Array<{ message?: { content?: string } }> };
        content = json.choices?.[0]?.message?.content || "";
      } catch {
        content = "";
      }
    }
    await appendJsonl(input.sessionId, "decision-raw-responses.jsonl", {
      provider: "deepseek",
      status: response.status,
      ok: response.ok,
      latencyMs,
      content,
      rawBody: rawText,
      at: new Date().toISOString()
    });

    if (!response.ok) throw new Error(`DeepSeek decision failed: ${response.status} ${rawText}`);
    decision = normalizeDecision(input, parseDecisionJson(content || "{}"), startedAt);
  } catch (error) {
    decision = await providerFallback(input, startedAt, error);
  }

  await recordAlert(input, decision);
  await appendJsonl(input.sessionId, "decisions.jsonl", decision);
  return decision;
};
