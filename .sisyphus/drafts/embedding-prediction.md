# Draft: Replace LLM Prediction with Embedding-Based Scoring

## Requirements (confirmed)
- Replace LLM call in `predictor.ts` with embedding-based cosine similarity scoring
- User's rationale: LLM has no math tool, confidence scores are unreliable hallucinated floats
- Use weighted average of cluster embeddings related to current page

## Existing Infrastructure (research)
- `topic-preference-store.ts` already has `score()` → embeds topics → cosine similarity → Top-K weighted average
- `denseCosineSimilarity()` exists and is used by page-topic-extractor clustering
- `scorer.ts` already does `cosineSimilarity(userEmbedding, topicsToVector(candidate.topics))`
- Local embedder uses `all-MiniLM-L6-v2`, produces 384-dim vectors
- `page-topic-extractor.ts` already extracts + clusters page topics via embeddings

## Technical Decisions
- Replace LLM prediction call → embedding cosine similarity (user confirmed)
- Pre-summarization: Keep LLM summary for TOP-1 only (cuts from 3 calls to 1)
- Scope: Both `predictor.ts` AND `scorer.ts` (remove batchLlmScore, redistribute 30% weight)
- TDD: Yes (mandated by AGENTS.md, test infra exists with `bun test`)

## Proposed Approach
### Predictor (new flow):
1. Page topics → cluster embeddings (Stage 1, already exists)
2. Each outgoing link text → embed via local embedder
3. For each link: cosine similarity against page cluster embeddings (weighted by cluster size)
4. Factor in user topic preference scores via `topicPreferenceStore.score()`
5. Combine: `score = w1 * pageSimilarity + w2 * preferenceScore`
6. Rank → return top 3

### Scorer (weight redistribution):
- Current: 0.3 relevance + 0.2 recency + 0.2 engagement + 0.3 llmScore
- Proposed: 0.5 relevance + 0.25 recency + 0.25 engagement (remove llmScore, boost relevance)

### Pre-summarizer:
- Only summarize top-1 prediction (change MAX_SUMMARIES to 1 or just .slice(0, 1))

## Open Questions
1. Bubble UI: If only top-1 gets a summary, what do items 2-3 show?

## Scope Boundaries
- INCLUDE: predictor.ts, scorer.ts, pre-summarizer.ts, up-next-bubble UI (if needed)
- EXCLUDE: Other features using LLM, local-embedder infra itself
