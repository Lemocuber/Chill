import path from "node:path";
import process from "node:process";
import { config as loadEnv } from "dotenv";
import { defaultCooldownMs } from "@chill/shared";

loadEnv({ path: path.resolve(process.cwd(), "../../.env") });
loadEnv();

const bool = (value: string | undefined, fallback: boolean) =>
  value == null ? fallback : ["1", "true", "yes", "on"].includes(value.toLowerCase());

const number = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const appConfig = {
  host: process.env.HOST || "127.0.0.1",
  port: number(process.env.PORT, 3000),
  dataDir: path.resolve(process.cwd(), process.env.CHILL_DATA_DIR || "./.data"),
  mockAsr: bool(process.env.CHILL_MOCK_ASR, !process.env.DASHSCOPE_API_KEY),
  mockDecision: bool(process.env.CHILL_MOCK_DECISION, !process.env.DEEPSEEK_API_KEY),
  alertCooldownMs: number(process.env.CHILL_ALERT_COOLDOWN_MS, defaultCooldownMs),
  qwen: {
    apiKey: process.env.DASHSCOPE_API_KEY || "",
    model: process.env.DASHSCOPE_ASR_MODEL || process.env.ALIYUN_ASR_MODEL || "qwen3-asr-flash-realtime-2026-02-10",
    baseUrl:
      process.env.DASHSCOPE_REALTIME_WS_BASE ||
      process.env.ALIYUN_REALTIME_WS_BASE ||
      "wss://dashscope.aliyuncs.com/api-ws/v1/realtime",
    sampleRate: number(process.env.DASHSCOPE_ASR_SAMPLE_RATE || process.env.ALIYUN_ASR_SAMPLE_RATE, 16_000),
    audioFormat: process.env.DASHSCOPE_ASR_AUDIO_FORMAT || process.env.ALIYUN_ASR_AUDIO_FORMAT || "pcm"
  },
  deepseek: {
    apiKey: process.env.DEEPSEEK_API_KEY || "",
    baseUrl: (process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com").replace(/\/$/, ""),
    model: process.env.DEEPSEEK_MODEL || "deepseek-v4-flash"
  }
} as const;
