export type ChillEmotion =
  | "neutral"
  | "happy"
  | "sad"
  | "angry"
  | "fearful"
  | "disgusted"
  | "surprised"
  | "unknown";

export type AlertLevel = "none" | "soft" | "urgent";

// Conservative negative-connotation Qwen-ASR emotions from the local handoff.
// `surprised` stays neutral/mixed until product validation says otherwise.
export const decisionTriggerEmotions = ["sad", "angry", "fearful", "disgusted"] as const satisfies readonly ChillEmotion[];
export const decisionContextWeightedCharLimit = 200;

export const decisionContextWeightedLength = (text: string) =>
  [...text].reduce((sum, char) => sum + (char.codePointAt(0)! <= 0x7f ? 1 : 3), 0) / 3;

export const buildDecisionContext = (transcripts: string[], latest = "", limit = decisionContextWeightedCharLimit) => {
  const prior = latest && transcripts.at(-1)?.trim() === latest.trim() ? transcripts.slice(0, -1) : transcripts;
  const pieces: string[] = [];
  for (let i = prior.length - 1; i >= 0; i -= 1) {
    const piece = prior[i].trim();
    if (!piece) continue;
    const next = [piece, ...pieces].join("\n");
    if (decisionContextWeightedLength(next) > limit) break;
    pieces.unshift(piece);
  }
  return pieces.join("\n");
};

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
  latest: string;
  context: string;
  sessionStartedAt: string;
};

export type DecisionResult = {
  id: string;
  sessionId: string;
  alert: boolean;
  level: AlertLevel;
  message: string | null;
  provider: "mock" | "deepseek";
  latencyMs: number;
  at: string;
};

export type AlertEvent = {
  id: string;
  type: "alert";
  sessionId: string;
  message: string;
  level: AlertLevel;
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
  | { type: "audio.volume"; volume: number; at: string }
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
