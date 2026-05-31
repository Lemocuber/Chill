import type { IncomingMessage, Server } from "node:http";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import type { ChillEmotion, TranscriptEvent } from "@chill/shared";
import { appConfig } from "./config.js";
import { appendBinary, appendJsonl, ensureSession } from "./storage.js";
import { connectQwen, normalizeAsrEvent, qwenSessionUpdate, toQwenAudioAppend } from "./qwenProxy.js";

const id = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
const finishDrainMs = 12_000;

const send = (ws: WebSocket, value: unknown) => {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(value));
};

const now = () => new Date().toISOString();

const toBuffer = (data: RawData) => {
  if (Buffer.isBuffer(data)) return data;
  if (Array.isArray(data)) return Buffer.concat(data);
  return Buffer.from(data);
};

const parseClientEvent = (data: RawData) => {
  try {
    return JSON.parse(toBuffer(data).toString()) as { type?: string };
  } catch {
    return {};
  }
};

const storeAudioChunk = async (sessionId: string, data: Buffer, sequence: number, forwarded: boolean) => {
  await appendBinary(sessionId, "audio/input.pcm", data);
  await appendJsonl(sessionId, "audio/audio-events.jsonl", {
    sequence,
    bytes: data.byteLength,
    format: "pcm16le",
    channels: 1,
    sampleRate: appConfig.qwen.sampleRate,
    forwarded,
    at: now()
  });
};

const normalizeTranscript = (raw: Record<string, unknown>, sessionId: string): TranscriptEvent | null => {
  if (raw.type === "conversation.item.input_audio_transcription.text") {
    return {
      id: id("partial"),
      type: "transcript.partial",
      sessionId,
      text: `${raw.text || ""}${raw.stash || ""}`,
      emotion: (raw.emotion as ChillEmotion) || "unknown",
      providerEventId: raw.event_id as string | undefined,
      at: now()
    };
  }
  if (raw.type === "conversation.item.input_audio_transcription.completed") {
    return {
      id: id("final"),
      type: "transcript.final",
      sessionId,
      text: String(raw.transcript || ""),
      emotion: (raw.emotion as ChillEmotion) || "unknown",
      providerEventId: raw.event_id as string | undefined,
      at: now()
    };
  }
  return null;
};

const attachMockAsr = (client: WebSocket, sessionId: string) => {
  let audioSequence = 0;
  const script: Array<{ text: string; emotion: ChillEmotion; delay: number }> = [
    { text: "先把作业拿出来，我们一起看。", emotion: "neutral", delay: 900 },
    { text: "别急，慢慢说。", emotion: "neutral", delay: 2400 },
    { text: "我刚才声音有点大，我们停一下。", emotion: "angry", delay: 4100 }
  ];
  const timers = script.map((item, index) =>
    setTimeout(async () => {
      const partial: TranscriptEvent = {
        id: id("partial"),
        type: "transcript.partial",
        sessionId,
        text: item.text.slice(0, Math.max(4, Math.floor(item.text.length / 2))),
        emotion: item.emotion,
        at: now()
      };
      const final: TranscriptEvent = {
        ...partial,
        id: id("final"),
        type: "transcript.final",
        text: item.text,
        at: now()
      };
      send(client, partial);
      await appendJsonl(sessionId, "asr-events.jsonl", partial);
      setTimeout(async () => {
        send(client, final);
        await appendJsonl(sessionId, "asr-events.jsonl", final);
        if (index === script.length - 1) send(client, { type: "session.ready_for_finish", sessionId, at: now() });
      }, 350);
    }, item.delay)
  );
  client.on("message", (raw, isBinary) => {
    if (isBinary) {
      storeAudioChunk(sessionId, toBuffer(raw), ++audioSequence, false).catch(console.error);
      return;
    }
    if (parseClientEvent(raw).type === "client.finish") {
      timers.forEach(clearTimeout);
      send(client, { type: "session.finished", sessionId, mode: "mock", at: now() });
      setTimeout(() => client.close(1000, "Mock session finished"), 250);
    }
  });
  client.on("close", () => timers.forEach(clearTimeout));
};

export const attachAsrServer = (server: Server) => {
  const wss = new WebSocketServer({ server, path: "/ws/asr" });

  wss.on("connection", async (client: WebSocket, request: IncomingMessage) => {
    const params = new URL(request.url || "/ws/asr", "http://localhost").searchParams;
    const sessionId = params.get("sessionId") || id("session");
    await ensureSession(sessionId);
    await appendJsonl(sessionId, "session-events.jsonl", {
      type: "client.connected",
      remoteAddress: request.socket.remoteAddress,
      mode: appConfig.mockAsr || !appConfig.qwen.apiKey ? "mock" : "provider",
      at: now()
    });

    if (appConfig.mockAsr || !appConfig.qwen.apiKey) {
      send(client, { type: "connection", status: "mock", sessionId, detail: "Backend ASR mock mode", at: now() });
      attachMockAsr(client, sessionId);
      return;
    }

    let finishRequested = false;
    let sessionFinished = false;
    let audioSequence = 0;
    const pendingAudio: Buffer[] = [];
    let finishTimer: NodeJS.Timeout | undefined;
    const upstream = connectQwen();
    send(client, { type: "connection", status: "connecting", sessionId, detail: "Connecting Qwen realtime ASR", at: now() });
    upstream.on("open", () => {
      upstream.send(JSON.stringify(qwenSessionUpdate()));
      pendingAudio.splice(0).forEach(chunk => upstream.send(JSON.stringify(toQwenAudioAppend(chunk))));
      send(client, { type: "connection", status: "connected", sessionId, detail: "Qwen realtime ASR connected", at: now() });
      appendJsonl(sessionId, "session-events.jsonl", { type: "qwen.open", model: appConfig.qwen.model, at: now() }).catch(console.error);
    });
    upstream.on("message", raw => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw.toString());
      } catch {
        send(client, { type: "error", message: "Qwen returned an unreadable event.", at: now() });
        return;
      }
      const event = normalizeAsrEvent(parsed);
      const transcript = normalizeTranscript(event, sessionId);
      const payload = transcript || event;
      send(client, payload);
      appendJsonl(sessionId, "asr-events.jsonl", payload).catch(console.error);
      if (event.type === "session.finished") {
        sessionFinished = true;
        if (finishTimer) clearTimeout(finishTimer);
        upstream.close();
        client.close(1000, "Session finished");
      }
    });
    upstream.on("error", error => {
      const payload = { type: "error", message: `Qwen realtime ASR failed: ${error.message}`, at: now() };
      send(client, payload);
      appendJsonl(sessionId, "asr-events.jsonl", payload).catch(console.error);
    });
    upstream.on("close", (code, reason) => {
      appendJsonl(sessionId, "session-events.jsonl", {
        type: "qwen.close",
        code,
        reason: reason.toString(),
        sessionFinished,
        at: now()
      }).catch(console.error);
      if (!sessionFinished) send(client, { type: "error", message: "Qwen connection closed before session.finished.", at: now() });
    });

    client.on("message", (data, isBinary) => {
      if (isBinary) {
        const chunk = toBuffer(data);
        storeAudioChunk(sessionId, chunk, ++audioSequence, upstream.readyState === WebSocket.OPEN).catch(console.error);
        if (upstream.readyState === WebSocket.OPEN) upstream.send(JSON.stringify(toQwenAudioAppend(chunk)));
        else if (upstream.readyState === WebSocket.CONNECTING && pendingAudio.length < 20) pendingAudio.push(chunk);
        return;
      }
      const event = parseClientEvent(data);
      if (event.type === "client.finish" && !finishRequested && upstream.readyState === WebSocket.OPEN) {
        finishRequested = true;
        upstream.send(JSON.stringify({ event_id: id("finish"), type: "session.finish" }));
        finishTimer = setTimeout(() => {
          if (!sessionFinished) {
            send(client, { type: "error", message: "Timed out waiting for Qwen final session events.", at: now() });
            upstream.close();
            client.close(1011, "Provider finish timeout");
          }
        }, finishDrainMs);
      }
    });
    client.on("close", () => {
      if (!sessionFinished && !finishRequested && upstream.readyState === WebSocket.OPEN) {
        upstream.send(JSON.stringify({ event_id: id("finish"), type: "session.finish" }));
      }
      if (finishTimer) clearTimeout(finishTimer);
      setTimeout(() => upstream.close(), sessionFinished ? 0 : 2500);
    });
  });
};
