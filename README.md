# Chill

Chill is a Chinese-language mobile app concept for smoothing family conversations, mainly parent-to-child. The current MVP target is Android real-device testing with user-started recording, a persistent foreground-service notification, realtime ASR, and gentle Chinese nudges.

Current direction:

- React Native + Expo app.
- Android custom dev build for background-ish microphone testing; iOS is deferred.
- Local Node proxy on LAN for provider access and secret isolation.
- Qwen realtime ASR via server proxy.
- DeepSeek low-latency classification for alert decisions.
- Web/local harness for foreground UI, ASR, and decision-loop testing only.

## MVP Baseline

This repo now contains an npm workspace with:

- `apps/mobile`: Expo + React Native + Expo Router app, with web support and Android package id `dev.lemoc.chill`.
- `apps/backend`: TypeScript Node backend with health, decision, and ASR WebSocket boundaries.
- `packages/shared`: shared event and decision types.

The web path now uses a real microphone capture loop. Audio stays local to the browser until it is sent as PCM16 chunks to the local backend; the backend is the only process that can call Qwen or DeepSeek.

## Run Locally

```sh
cp .env.example .env
npm install
npm run dev:backend
npm run dev:mobile
```

Open the Expo web URL printed by `npm run dev:mobile`, usually `http://localhost:8081`. Press Start, grant microphone permission, speak Mandarin, then press Stop. With no provider keys the backend still stores real PCM chunks but emits mock ASR/decision events. With keys configured it proxies to Qwen realtime ASR and DeepSeek.

To test providers, edit `.env`:

```sh
CHILL_MOCK_ASR=false
DASHSCOPE_API_KEY=sk-...
DASHSCOPE_ASR_MODEL=qwen3-asr-flash-realtime-2026-02-10
DASHSCOPE_REALTIME_WS_BASE=wss://dashscope.aliyuncs.com/api-ws/v1/realtime
DASHSCOPE_ASR_SAMPLE_RATE=16000
DASHSCOPE_ASR_AUDIO_FORMAT=pcm

CHILL_MOCK_DECISION=false
DEEPSEEK_API_KEY=sk-...
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_MODEL=deepseek-v4-flash
```

Debug files are written under `apps/backend/.data/sessions/<sessionId>/` by default:

- `audio/input.pcm`: raw PCM16 little-endian mono 16 kHz chunks from the app/browser.
- `audio/audio-events.jsonl`: chunk sizes, sequence numbers, and forward status.
- `asr-events.jsonl`, `decision-inputs.jsonl`, `decisions.jsonl`, `alerts.jsonl`: normalized provider and app events.

For Android device testing, set `EXPO_PUBLIC_BACKEND_URL` in `.env` to your computer's LAN URL, for example `http://192.168.1.10:3000`.
Also set the backend host to listen on the LAN:

```sh
HOST=0.0.0.0
EXPO_PUBLIC_BACKEND_URL=http://<computer-lan-ip>:3000
```

The default `HOST=127.0.0.1` is intentionally loopback-only for local desktop development. `HOST=0.0.0.0` exposes the dev backend to devices on reachable networks, so use it only on trusted LANs and keep provider keys in your local `.env`.
The installed app also has a Settings field for the backend URL, so device tests can change LAN addresses without rebuilding.

## Android GitHub Build

Run the `Android APK` GitHub Actions workflow manually and enter a backend URL reachable from the Android device, for example `http://192.168.1.10:3000`.
The workflow prebuilds the Expo Android project on GitHub-hosted Linux, limits native architectures to `arm64-v8a`, assembles a release APK, and uploads it as the `chill-android-arm64-release` artifact.

Android notes:

- The app id remains `dev.lemoc.chill`.
- `expo-audio` AudioStream is wired for native Android PCM capture in the app code, with microphone/background-recording/foreground-service permissions in `apps/mobile/app.config.js`.
- Real Android background behavior still requires a custom dev build and physical-device validation. Avoid treating Expo web results as proof of foreground-service, screen-off, or OEM battery behavior.
- Android external debug storage under `/sdcard/Android/data/dev.lemoc.chill/files` is not yet implemented; current audio/debug artifacts are persisted by the backend data dir.

Useful scripts:

- `npm run dev`: backend and mobile web together.
- `npm run dev:backend`: Node backend only.
- `npm run dev:mobile`: Expo web dev server.
- `npm run typecheck`: TypeScript checks for all workspaces.
- `npm run verify`: typecheck plus lint scripts.

Provider keys stay server-side in `.env`. The app/browser never calls Qwen or DeepSeek directly. Without `DASHSCOPE_API_KEY`, the backend uses mock ASR. Without `DEEPSEEK_API_KEY`, the decision endpoint uses deterministic mock classification.
Decision output uses the minimal `alert`, `level`, `message` schema. DeepSeek request messages are stored without secrets in `decision-requests.jsonl`, raw provider content/status/latency in `decision-raw-responses.jsonl`, normalized decisions in `decisions.jsonl`, and displayed alerts in `alerts.jsonl`. Raw provider content may contain extra fields from older prompts, but normalized decisions and alerts do not retain `reason`.

## Docs

- [Product definition](docs/product.md)
- [Architecture](docs/architecture.md)
- [Implementation tasks](docs/tasks.md)
- [Qwen ASR realtime API handoff](qwen-asr-realtime-api-handoff.md)
