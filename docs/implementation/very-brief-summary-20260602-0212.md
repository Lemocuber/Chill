Changed the decision path so DeepSeek is only called for non-empty final ASR utterances with conservative negative Qwen emotions: `sad`, `angry`, `fearful`, and `disgusted`.

Updated the LLM input to use `latest` plus one capped prior-context string, removed emotion and latency budget from the prompt payload, kept backend legacy request parsing for transition, and documented the current schema.
