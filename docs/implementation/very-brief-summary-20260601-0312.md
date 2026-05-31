Fixed the Qwen realtime ASR stop lifecycle so provider close after a requested finish is not treated as fatal solely because `session.finished` was not observed.

Queued audio now waits for `session.updated`, stop drains pending audio before `session.finish`, provider errors are still surfaced clearly, and lifecycle debug logging records sent/received event types without API keys or raw audio.
