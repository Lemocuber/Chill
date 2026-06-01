Updated decision context handling to use a 200 weighted-character cap shared by mobile and backend legacy request parsing.

Adjusted the DeepSeek system prompt so it primarily judges `latest`, using `context` only for ambiguity or continuity, and added tests for the weighted cap and latest-focused instruction.
