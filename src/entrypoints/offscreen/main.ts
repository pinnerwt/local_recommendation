// Offscreen bootstrap wiring will happen here.
// 1) Initialize OpenAI-compatible LLM client using persisted settings (url, apiKey, model).
// 2) Attach job queue consumer to process background jobs that require DOM/network isolation.
// 3) Compose recommendation engine pipeline and expose handlers for background RPC.
