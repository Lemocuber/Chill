Simplified the decision contract to `alert`, `level`, `message`, and `reason`, removed hard cooldown suppression from alert display, and rewrote the DeepSeek prompt with few-shot family-conversation examples.

Added sanitized DeepSeek request logging and raw response logging for session debugging. The broader monitor and calendar UI experiment from this commit was later reverted while keeping the simplified LLM decision path.
