import http from "node:http";
import cors from "cors";
import express from "express";
import { z } from "zod";
import { decisionContextCharLimit } from "@chill/shared";
import type { BackendHealth, DecisionInput } from "@chill/shared";
import { appConfig } from "./config.js";
import { attachAsrServer } from "./asrSocket.js";
import { decide } from "./decision.js";

const startedAt = new Date().toISOString();
const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));

const text = z.string().transform(value => value.trim());
const cappedContext = (transcripts: string[], latest: string) => {
  const prior = transcripts.at(-1)?.trim() === latest ? transcripts.slice(0, -1) : transcripts;
  const pieces: string[] = [];
  for (let i = prior.length - 1; i >= 0; i -= 1) {
    const piece = prior[i].trim();
    if (!piece) continue;
    const next = [piece, ...pieces].join("\n");
    if ([...next].length > decisionContextCharLimit) break;
    pieces.unshift(piece);
  }
  return pieces.join("\n");
};

const decisionSchema = z.object({
  sessionId: z.string().min(1),
  latest: text.refine(Boolean, "latest cannot be empty"),
  context: text.default(""),
  sessionStartedAt: z.string()
}).or(z.object({
  sessionId: z.string().min(1),
  transcript: text.refine(Boolean, "transcript cannot be empty"),
  recentTranscripts: z.array(z.string()).default([]),
  emotion: z.enum(["neutral", "happy", "sad", "angry", "fearful", "disgusted", "surprised", "unknown"]).optional(),
  sessionStartedAt: z.string()
})).transform(input => "latest" in input
  ? input
  : {
    sessionId: input.sessionId,
    latest: input.transcript,
    context: cappedContext(input.recentTranscripts, input.transcript),
    sessionStartedAt: input.sessionStartedAt
  });

const health = (): BackendHealth => ({
  ok: true,
  service: "chill-backend",
  mode: appConfig.mockAsr || !appConfig.qwen.apiKey ? "mock" : "provider",
  qwen: {
    enabled: Boolean(appConfig.qwen.apiKey) && !appConfig.mockAsr,
    model: appConfig.qwen.model,
    sampleRate: appConfig.qwen.sampleRate
  },
  deepseek: {
    enabled: Boolean(appConfig.deepseek.apiKey) && !appConfig.mockDecision,
    model: appConfig.deepseek.model
  },
  debug: {
    dataDir: appConfig.dataDir,
    retention: "always_on"
  },
  startedAt
});

app.get("/health", (_request, response) => response.json(health()));
app.get("/config", (_request, response) => response.json(health()));
app.post("/decision", async (request, response, next) => {
  try {
    const input = decisionSchema.parse(request.body) as DecisionInput;
    response.json(await decide(input));
  } catch (error) {
    next(error);
  }
});

app.use((error: Error, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  response.status(400).json({ ok: false, error: error.message });
});

const server = http.createServer(app);
attachAsrServer(server);

server.listen(appConfig.port, appConfig.host, () => {
  console.log(`chill-backend listening on http://${appConfig.host}:${appConfig.port}`);
  console.log(`debug retention: ${appConfig.dataDir}`);
});
