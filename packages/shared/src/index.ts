export type ChillEmotion =
  | "neutral"
  | "happy"
  | "sad"
  | "angry"
  | "fearful"
  | "disgusted"
  | "surprised"
  | "unknown";

export type RiskLevel = "none" | "low" | "medium" | "high";

export type SessionState = "idle" | "connecting" | "listening" | "finishing" | "stopped" | "error";

export type BackendHealth = {
  ok: boolean;
  service: "chill-backend";
  mode: "mock" | "provider";
  qwen: {
    enabled: boolean;
    model: string;
    sampleRate: number;
  };
  deepseek: {
    enabled: boolean;
    model: string;
  };
  debug: {
    dataDir: string;
    retention: "always_on";
  };
  alertCooldownMs: number;
  startedAt: string;
};

export type TranscriptEvent = {
  id: string;
  type: "transcript.partial" | "transcript.final";
  sessionId: string;
  text: string;
  emotion: ChillEmotion;
  providerEventId?: string;
  at: string;
};

export type DecisionInput = {
  sessionId: string;
  transcript: string;
  recentTranscripts: string[];
  emotion: ChillEmotion;
  lastAlertAt?: string;
  sessionStartedAt: string;
};

export type DecisionResult = {
  id: string;
  sessionId: string;
  risk: RiskLevel;
  reasonCode:
    | "none"
    | "raised_voice"
    | "harsh_words"
    | "interrupting"
    | "pressure"
    | "mock_mode"
    | "cooldown";
  nudge: string | null;
  confidence: number;
  cooldownMs: number;
  provider: "mock" | "deepseek";
  latencyMs: number;
  at: string;
};

export type AlertEvent = {
  id: string;
  type: "alert";
  sessionId: string;
  nudge: string;
  reasonCode: DecisionResult["reasonCode"];
  risk: RiskLevel;
  at: string;
};

export type PipelineEvent =
  | { type: "connection"; status: "offline" | "connecting" | "connected" | "mock"; detail?: string; at: string }
  | { type: "session"; state: SessionState; sessionId?: string; detail?: string; at: string }
  | TranscriptEvent
  | { type: "emotion"; sessionId: string; emotion: ChillEmotion; at: string }
  | {
      type: "audio";
      status: "permission" | "capturing" | "stopped" | "unsupported" | "error";
      detail?: string;
      platform?: string;
      at: string;
    }
  | { type: "decision"; decision: DecisionResult }
  | AlertEvent
  | { type: "error"; message: string; at: string };

export type DailySummary = {
  date: string;
  label: string;
  rating: number;
  sessions: number;
  nudges: number;
  note: string;
};

export const gentleNudges = [
  "先停一下，换个说法。",
  "语气放轻一点。",
  "先听孩子说完。",
  "慢一点，留个空白。"
] as const;

export const defaultCooldownMs = 45_000;
