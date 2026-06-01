Removed `reason` from the first-class LLM/app decision contract.

Updated shared types, backend normalization/logging, mobile pipeline events, settings copy, tests, and docs so normalized decisions and alerts use `alert`, `level`, and `message` only while still tolerating old raw provider fields.
