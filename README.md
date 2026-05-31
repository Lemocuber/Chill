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

The first buildable baseline uses mock ASR/decision paths by default, so the UI can run on web before Android foreground recording and real provider streaming are validated.

## Run Locally

```sh
cp .env.example .env
npm install
npm run dev:backend
npm run dev:mobile
```

For Android device testing, set `EXPO_PUBLIC_BACKEND_URL` in `.env` to your computer's LAN URL, for example `http://192.168.1.10:3000`.

Useful scripts:

- `npm run dev`: backend and mobile web together.
- `npm run dev:backend`: Node backend only.
- `npm run dev:mobile`: Expo web dev server.
- `npm run typecheck`: TypeScript checks for all workspaces.
- `npm run verify`: typecheck plus lint scripts.

Provider keys stay server-side in `.env`. Without `DASHSCOPE_API_KEY`, the backend uses mock ASR. Without `DEEPSEEK_API_KEY`, the decision endpoint uses deterministic mock classification.

## Docs

- [Product definition](docs/product.md)
- [Architecture](docs/architecture.md)
- [Implementation tasks](docs/tasks.md)
- [Qwen ASR realtime API handoff](qwen-asr-realtime-api-handoff.md)
