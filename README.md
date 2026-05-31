# Chill

Chill is a Chinese-language mobile app concept for smoothing family conversations, mainly parent-to-child. The current MVP target is Android real-device testing with user-started recording, a persistent foreground-service notification, realtime ASR, and gentle Chinese nudges.

Current direction:

- React Native + Expo app.
- Android custom dev build for background-ish microphone testing; iOS is deferred.
- Local Node proxy on LAN for provider access and secret isolation.
- Qwen realtime ASR via server proxy.
- DeepSeek low-latency classification for alert decisions.
- Web/local harness for foreground UI, ASR, and decision-loop testing only.

## Docs

- [Product definition](docs/product.md)
- [Architecture](docs/architecture.md)
- [Implementation tasks](docs/tasks.md)
- [Qwen ASR realtime API handoff](qwen-asr-realtime-api-handoff.md)
