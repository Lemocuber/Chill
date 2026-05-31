# Qwen-ASR Realtime API Handoff

This handoff summarizes the Aliyun Model Studio / DashScope Qwen-ASR realtime WebSocket API behavior needed by this demo. It is written for an implementation agent that needs to maintain or rebuild the browser-to-Node proxy flow.

## Target Model

Use exactly:

```text
qwen3-asr-flash-realtime-2026-02-10
```

This is a Qwen-ASR realtime WebSocket model. Per Aliyun's model table, this snapshot is realtime, uses WebSocket, supports emotion recognition, does not support hot words, does not support speaker diarization, supports multilingual/dialect ASR, and has no documented realtime duration limit.

## Endpoints

Beijing / China mainland:

```text
wss://dashscope.aliyuncs.com/api-ws/v1/realtime?model=qwen3-asr-flash-realtime-2026-02-10
```

Singapore / international:

```text
wss://dashscope-intl.aliyuncs.com/api-ws/v1/realtime?model=qwen3-asr-flash-realtime-2026-02-10
```

Notes:

- Beijing and Singapore/international API keys are region-specific. A 401 can mean the key is missing, invalid, for the wrong region, or sent to the wrong endpoint.
- Do not use the older `/inference` path for this Qwen-ASR realtime flow. Use `/api-ws/v1/realtime`.

## Authentication and Security

Required upstream WebSocket headers:

```http
Authorization: Bearer ${DASHSCOPE_API_KEY}
OpenAI-Beta: realtime=v1
```

Critical security rule:

- Never expose `DASHSCOPE_API_KEY` to browser JavaScript.
- Browsers cannot reliably set the required upstream WebSocket auth headers anyway.
- Use a backend proxy, such as Node with the `ws` package. The browser connects to your backend; the backend connects to DashScope with the API key.
- Do not log API keys, full upstream headers, or large raw audio payloads.
- Add app auth and rate limits before public deployment because microphone streaming can consume paid quota continuously.

## Session Setup

After the upstream WebSocket opens, send `session.update` before audio. The demo uses text-only output, PCM audio, 16 kHz sample rate, and server-side VAD.

```json
{
  "event_id": "event_session_update_001",
  "type": "session.update",
  "session": {
    "modalities": ["text"],
    "input_audio_format": "pcm",
    "sample_rate": 16000,
    "input_audio_transcription": {
      "language": "zh"
    },
    "turn_detection": {
      "type": "server_vad",
      "threshold": 0.0,
      "silence_duration_ms": 400
    }
  }
}
```

Implementation notes:

- `input_audio_transcription.language` is optional, but set it when known. Omit it for auto language handling if that is the desired UX.
- For server VAD mode, the service decides utterance boundaries and emits speech start/stop plus completed transcript events.
- For manual mode, set `session.turn_detection` to `null`; then the client must send `input_audio_buffer.commit` when an utterance is complete. Aliyun recommends not continuously accumulating more than about 60 seconds before commit in non-VAD mode.

## Audio Format and Chunking

Required/recommended constraints for this demo:

- Mono audio.
- PCM16, little-endian.
- 16 kHz sample rate.
- Send audio as base64 in JSON `input_audio_buffer.append` events to DashScope.
- Recommended chunk size: about 100 ms of audio.
- At 16 kHz, 16-bit, mono, 100 ms equals 1,600 samples or 3,200 bytes.

Browser capture guidance:

- Use `navigator.mediaDevices.getUserMedia({ audio: ... })`.
- Use Web Audio to downmix to mono if needed.
- Browser input sample rates are commonly 44.1 kHz or 48 kHz, so resample to 16 kHz before sending.
- Convert Float32 samples in `[-1, 1]` to signed Int16 PCM.
- Prefer an `AudioWorklet` for stable low-latency processing; a `ScriptProcessorNode` fallback is acceptable for a small demo.
- Send binary PCM chunks from browser to local Node if convenient, then have Node base64-encode for the upstream JSON event.

## Client-to-Upstream Events

Append audio:

```json
{
  "event_id": "event_audio_001",
  "type": "input_audio_buffer.append",
  "audio": "<base64-encoded-pcm16-16khz-mono-chunk>"
}
```

Manual mode only, after an utterance is complete:

```json
{
  "event_id": "event_commit_001",
  "type": "input_audio_buffer.commit"
}
```

Finish session:

```json
{
  "event_id": "event_finish_001",
  "type": "session.finish"
}
```

Stop lifecycle gotcha:

- On user Stop, send `session.finish` upstream.
- Stop the microphone locally so no more audio is produced.
- Keep the WebSocket open long enough to receive final `conversation.item.input_audio_transcription.completed`, final `emotion`, and `session.finished`.
- After `session.finished`, close the upstream and local sockets.
- Do not immediately close the socket on Stop, or the app can drop the final transcript/emotion.

## Important Server Events

Handle these event families at minimum:

- `session.created`: session was created.
- `session.updated`: session config accepted/updated.
- `input_audio_buffer.speech_started`: server VAD detected speech start.
- `input_audio_buffer.speech_stopped`: server VAD detected speech end.
- `input_audio_buffer.committed`: audio buffer committed, either by VAD or manual commit.
- `conversation.item.created`: a conversation item was created.
- `conversation.item.input_audio_transcription.text`: partial/live transcript.
- `conversation.item.input_audio_transcription.completed`: final transcript for an item.
- `conversation.item.input_audio_transcription.failed`: ASR failed for an item.
- `error` or events with an `error` object: upstream API error.
- `session.finished`: recognition session ended; client should now close/recycle the socket.

Partial transcript example:

```json
{
  "event_id": "event_R7Pfu8QVBfP5HmpcbEFSd",
  "type": "conversation.item.input_audio_transcription.text",
  "item_id": "item_MpJQPNQzqVRc9aC9zMwSj",
  "content_index": 0,
  "language": "zh",
  "emotion": "neutral",
  "text": "",
  "stash": "北京的"
}
```

Completed transcript example:

```json
{
  "event_id": "event_B3GGEjPT2sLzjBM74W6kB",
  "type": "conversation.item.input_audio_transcription.completed",
  "item_id": "item_B3GGC53jGOuIFcjZkmEQ9",
  "content_index": 0,
  "language": "zh",
  "emotion": "neutral",
  "transcript": "今天天气怎么样"
}
```

## Transcript Semantics

- Partial/live preview event: `conversation.item.input_audio_transcription.text`.
- For the current best partial display, concatenate `text + stash`.
- `text` is the more stable recognized prefix.
- `stash` is the provisional tail.
- Final event: `conversation.item.input_audio_transcription.completed`.
- For final history, use `transcript`, not `text` or `stash`.

## Emotion / Sentiment Semantics

The Qwen-ASR realtime API returns emotion directly. Do not compute it client-side for this demo.

- The `emotion` field is top-level on both partial transcript events and completed transcript events.
- Known values: `surprised`, `neutral`, `happy`, `sad`, `disgusted`, `angry`, `fearful`.
- The current emotion display should be the last API-provided emotion unless a product requirement adds smoothing or aggregation.
- If the product wants a sentiment taxonomy, map from API emotion labels explicitly. Example: `happy` to positive; `neutral` and often `surprised` to neutral/mixed; `sad`, `disgusted`, `angry`, and `fearful` to negative.

## Minimal Node Proxy Pseudocode

```js
import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';

const MODEL = 'qwen3-asr-flash-realtime-2026-02-10';
const API_KEY = process.env.DASHSCOPE_API_KEY;
const BASE_URLS = {
  beijing: 'wss://dashscope.aliyuncs.com/api-ws/v1/realtime',
  singapore: 'wss://dashscope-intl.aliyuncs.com/api-ws/v1/realtime'
};

const server = http.createServer(/* serve static browser app */);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (browserWs, req) => {
  const region = new URL(req.url, 'http://localhost').searchParams.get('region') || 'beijing';
  const baseUrl = BASE_URLS[region] || BASE_URLS.beijing;
  let finishRequested = false;
  let sessionFinished = false;

  const upstream = new WebSocket(`${baseUrl}?model=${encodeURIComponent(MODEL)}`, {
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      'OpenAI-Beta': 'realtime=v1'
    }
  });

  upstream.on('open', () => {
    upstream.send(JSON.stringify({
      type: 'session.update',
      session: {
        modalities: ['text'],
        input_audio_format: 'pcm',
        sample_rate: 16000,
        turn_detection: { type: 'server_vad', threshold: 0.0, silence_duration_ms: 400 }
      }
    }));
  });

  browserWs.on('message', (data, isBinary) => {
    if (isBinary) {
      upstream.send(JSON.stringify({
        event_id: `audio_${Date.now()}`,
        type: 'input_audio_buffer.append',
        audio: Buffer.from(data).toString('base64')
      }));
      return;
    }

    const event = JSON.parse(data.toString());
    if (event.type === 'client.finish' && !finishRequested) {
      finishRequested = true;
      upstream.send(JSON.stringify({ type: 'session.finish' }));
    }
  });

  upstream.on('message', raw => {
    const event = JSON.parse(raw.toString());
    browserWs.send(JSON.stringify(event));
    if (event.type === 'session.finished') {
      sessionFinished = true;
      upstream.close();
      browserWs.close(1000, 'Session finished');
    }
  });

  browserWs.on('close', () => {
    if (!sessionFinished && !finishRequested && upstream.readyState === WebSocket.OPEN) {
      upstream.send(JSON.stringify({ type: 'session.finish' }));
    }
    upstream.close();
  });
});
```

Production hardening to add around this pseudocode:

- Validate region names.
- Check origin/session auth before accepting browser WebSocket connections.
- Bound chunk size and message rate.
- Handle upstream JSON parse errors and upstream close codes.
- Avoid closing the upstream immediately after sending `session.finish`; wait for `session.finished` or a timeout.

## Minimal Browser Handling Pseudocode

```js
const ws = new WebSocket(`ws://${location.host}/ws?region=beijing`);
ws.binaryType = 'arraybuffer';

ws.onmessage = event => {
  const msg = JSON.parse(event.data);

  if (msg.type === 'conversation.item.input_audio_transcription.text') {
    showPartial(`${msg.text || ''}${msg.stash || ''}`);
    if (msg.emotion) showEmotion(msg.emotion);
  }

  if (msg.type === 'conversation.item.input_audio_transcription.completed') {
    addFinalTranscript(msg.transcript || '', msg.emotion);
    if (msg.emotion) showEmotion(msg.emotion);
  }

  if (msg.type === 'input_audio_buffer.speech_started') showSpeechState('speaking');
  if (msg.type === 'input_audio_buffer.speech_stopped') showSpeechState('stopped');
  if (msg.type === 'session.finished') ws.close();
  if (msg.type?.includes('error') || msg.error) showError(msg.message || msg.error?.message);
};

async function startMic() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
  const audioContext = new AudioContext();
  const source = audioContext.createMediaStreamSource(stream);

  // In an AudioWorklet or fallback processor:
  // 1. read Float32 samples
  // 2. downmix to mono
  // 3. resample to 16000 Hz
  // 4. convert to Int16 little-endian PCM
  // 5. batch 1600 samples / 3200 bytes per chunk
  // 6. send chunk as ArrayBuffer to the local proxy
  onPcmChunk = arrayBuffer => {
    if (ws.readyState === WebSocket.OPEN) ws.send(arrayBuffer);
  };
}

function stop() {
  stopMicrophoneTracksImmediately();
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'client.finish' }));
  }
  // Keep ws open until final transcript/emotion/session.finished arrives, or close on timeout.
}
```

## Environment Variables

Recommended local environment:

```sh
DASHSCOPE_API_KEY=sk-...
PORT=3000
HOST=127.0.0.1
ALIYUN_ASR_MODEL=qwen3-asr-flash-realtime-2026-02-10
ALIYUN_REALTIME_WS_BASE=wss://dashscope.aliyuncs.com/api-ws/v1/realtime
ALIYUN_ASR_SAMPLE_RATE=16000
ALIYUN_ASR_AUDIO_FORMAT=pcm
```

The current demo hard-codes the model and region base URLs in `server.js`, reads `DASHSCOPE_API_KEY`, `PORT`, and `HOST` from environment or `.env`, and defaults to `127.0.0.1:3000`.

## Run and Deployment Notes

Local run pattern:

```sh
cp .env.example .env
# edit .env and set DASHSCOPE_API_KEY
npm install
npm start
```

Open:

```text
http://localhost:3000
```

Deployment notes:

- Keep the API key in server-side environment only.
- For non-localhost browser microphone access, serve the page over HTTPS.
- Use `HOST=0.0.0.0` only when intentionally exposing the demo beyond localhost.
- If public, add authentication, origin checks, rate limiting, quotas, request logging that excludes secrets/audio, and operational monitoring.
- Provide region selection only if you also ensure users have a matching region API key.

## Implementation Checklist

- Use model `qwen3-asr-flash-realtime-2026-02-10`.
- Connect upstream to Beijing or Singapore `/api-ws/v1/realtime?model=...`.
- Add `Authorization: Bearer ${DASHSCOPE_API_KEY}` and `OpenAI-Beta: realtime=v1` headers from backend only.
- Send `session.update` after upstream open and before audio.
- Configure `modalities: ["text"]`, `input_audio_format: "pcm"`, `sample_rate: 16000`, and server VAD.
- Capture browser mic and produce mono PCM16 16 kHz audio.
- Send approximately 100 ms / 3,200 byte chunks.
- Base64-encode chunks in upstream `input_audio_buffer.append` JSON.
- If VAD is disabled, send `input_audio_buffer.commit` at utterance boundaries.
- Display partial transcript as `text + stash`.
- Store completed transcript from `transcript`.
- Display current emotion from the latest API-provided `emotion`.
- On Stop: stop mic, send `session.finish`, wait for final events and `session.finished`, then close.
- Handle `error`, `conversation.item.input_audio_transcription.failed`, upstream close, and finish timeout.

## Common Failure Modes

- 401 Unauthorized: missing/invalid `DASHSCOPE_API_KEY`, wrong region key, wrong endpoint region, malformed `Authorization` header, or missing `OpenAI-Beta: realtime=v1`.
- Browser direct connection fails: browser WebSocket APIs cannot set required arbitrary upstream auth headers; use a backend proxy.
- No transcription: audio is not mono PCM16, wrong sample rate, no resampling from 44.1/48 kHz, byte order is wrong, chunks are empty, or `session.update` was not accepted before audio.
- Garbled transcription: sample-rate mismatch, Float32 sent instead of PCM16, stereo interleaving sent as mono, clipping during Float32-to-Int16 conversion, or poor microphone constraints.
- Missing final transcript/emotion: app closes WebSocket immediately after Stop instead of waiting for `conversation.item.input_audio_transcription.completed` and `session.finished`.
- Partial text flickers or duplicates: UI treats `stash` as append-only. Always render current partial preview as current event `text + stash`.
- Manual mode never finalizes: `turn_detection` was set to `null` but `input_audio_buffer.commit` was not sent.
- Finish hangs: upstream did not receive `session.finish`, network close happened first, or app lacks a reasonable finish timeout.
- Region selection confusion: Beijing and Singapore/international use different base URLs and can use different API keys.
- Costs spike: public demo lacks auth/rate limits or leaves mic streaming after user thinks it stopped.

## Sources

- Aliyun Model Studio ASR model selection and Qwen-ASR model table: https://help.aliyun.com/zh/model-studio/asr-model/
- Aliyun realtime speech recognition user guide and sample code: https://help.aliyun.com/zh/model-studio/real-time-speech-recognition-user-guide
- Aliyun Qwen-ASR realtime VAD/manual interaction process: https://help.aliyun.com/zh/model-studio/qwen-asr-realtime-interaction-process
- Aliyun Qwen-ASR realtime server events: https://help.aliyun.com/zh/model-studio/qwen-asr-realtime-server-events
- Local demo notes: `/Users/lemoc/Projects/ASRDemo/docs/asr-research.md`
- Local demo implementation: `/Users/lemoc/Projects/ASRDemo/server.js`, `/Users/lemoc/Projects/ASRDemo/public/app.js`
