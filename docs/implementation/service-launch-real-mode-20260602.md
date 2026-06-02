# Service Launch: Real Backend/Web Mode

Date: 2026-06-02

## Difficulty Encountered

- Starting Expo inside the sandbox without elevated network access stalled after `Starting project...`.
- The shell had proxy variables pointing at `127.0.0.1:10809`; when that proxy was unavailable, Expo could not reach its external endpoints and fell back into unreliable offline behavior.
- Running Expo with elevated access allowed it to fetch/start normally.
- Expo printed a non-fatal simulator warning:
  - `Unable to run simctl: Error: xcrun simctl help exited with non-zero code: 72`
  - This did not block web serving.
- A sandboxed `curl` could not reach the backend started outside the sandbox. Running the health check with elevated/local access worked.

## Final Working Commands

Start the real backend first:

```sh
npm run dev:backend
```

Start mobile web with the backend URL explicitly set:

```sh
cd apps/mobile
EXPO_PUBLIC_BACKEND_URL=http://127.0.0.1:3000 npm run web -- --host localhost
```

Equivalent root/backend context:

```sh
npm run dev:backend
```

```sh
cd apps/mobile
EXPO_PUBLIC_BACKEND_URL=http://127.0.0.1:3000 npm run web -- --host localhost
```

## URLs And Checks

- Backend: `http://127.0.0.1:3000`
- Mobile web: `http://localhost:8081`
- Backend health check:

```sh
curl --noproxy '*' -s http://127.0.0.1:3000/health
```

For real mode, health should include:

```json
{
  "ok": true,
  "service": "chill-backend",
  "mode": "provider",
  "qwen": { "enabled": true },
  "deepseek": { "enabled": true }
}
```

## Mock Vs Real Caveats

- The mobile app chooses `BackendChillPipeline` only when backend `/health` returns `ok: true`; otherwise it falls back to `MockChillPipeline`.
- Backend real mode requires:
  - `CHILL_MOCK_ASR=false`
  - `CHILL_MOCK_DECISION=false`
  - `DASHSCOPE_API_KEY` set
  - `DEEPSEEK_API_KEY` set
- `EXPO_PUBLIC_BACKEND_URL` must point at the running backend. For local desktop web testing, use:

```sh
EXPO_PUBLIC_BACKEND_URL=http://127.0.0.1:3000
```

- For testing from a phone on the LAN, `127.0.0.1` will point at the phone, not the computer. Use the computer LAN IP and set backend `HOST=0.0.0.0` if needed.
