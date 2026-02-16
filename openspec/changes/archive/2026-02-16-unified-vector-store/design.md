## Context

The extension scores content relevance in 4 features, each with its own formula and data source:

| Feature | Current Formula | Data Source | Output Range |
|---------|----------------|-------------|--------------|
| Predictive preload | `0.6 × dot(linkEmb, pageAvg) + 0.4 × norm(scoreTopics())` | Dense embeddings + topic-preference-store | [-1, 1] |
| Content filter | `cosineSim(sparseUserEmb, sparseTopicVec) × 100` | Sparse user-embedding (EMA of topic frequencies) | [0, 100] |
| Discovery feed | `0.5 × cosineSim(sparseUserEmb, sparseTopicVec) + 0.25 × recency + 0.25 × engagement` | Sparse user-embedding | [0, 1] |
| Intent labeling | LLM `batchScore` → `{url, score, reason}` | LLM call (no local preference data) | [0, 1] |

Two parallel embedding worlds exist:
- **Sparse**: `Record<string, number>` topic frequency maps — used by scorer, candidate-gen, content-filter, user-embedding
- **Dense**: `number[384]` from all-MiniLM-L6-v2 — used by topic-preference-store, predictor, page-topic-extractor

The `topic-preference-store.ts` already implements the core vector store pattern: embed → store with weight → cosine search → `Σ(sim × weight) / K`. This design generalizes that into a unified service.

### Constraints
- Chrome MV3 service worker environment — no persistent in-memory state
- IndexedDB for persistence (current DB_VERSION=3, 8 object stores)
- Embedding model fixed at all-MiniLM-L6-v2 (384-dim, L2-normalized outputs)
- CUSUM anomaly detection in engagement pipeline must remain unchanged

## Goals / Non-Goals

**Goals:**
- Single VectorStore service that all 4 features query for relevance scoring
- Eliminate the sparse/dense embedding duality — everything uses dense 384-dim vectors
- Preserve existing scoring behavior (EMA constants, dedup threshold, TOP_K)
- IndexedDB persistence that survives service worker restarts
- Migration path for existing `topicPreferences` data
- Maintain data portability (export/import) with new store format

**Non-Goals:**
- EdgeVec/WASM integration (brute-force first, optimize when vector count warrants it)
- Provider abstraction for the vector store (one concrete implementation)
- Changing the embedding model or dimension
- Changing engagement detection logic (ContentItemTracker, CUSUM, dwell thresholds)
- Changing UI components (bubble, badges, dimmer, highlighter)
- Changing the RPC message protocol shape

## Decisions

### D1: Query model — page context as query, preferences as stored vectors

**Decision**: The VectorStore stores preference vectors (topics the user has engaged with, weighted by engagement strength). Features query it by embedding their current context (link text, page topics, candidate topics) and searching for similar stored preferences.

**Rationale**: This mirrors how the proto-vector store already works. Cosine similarity between current context and stored preferences naturally answers "how relevant is this to what the user cares about?" without per-feature formula tuning.

**Alternative considered**: Store page embeddings, query by preference profile. Rejected because it inverts the natural query pattern — you'd need to search "which stored pages are similar to my preferences" which is less intuitive and requires maintaining a growing page corpus.

### D2: Brute-force cosine similarity, not EdgeVec/WASM

**Decision**: Implement k-NN search with a linear scan over all stored vectors using `denseCosineSimilarity` (dot product of L2-normalized vectors).

**Rationale**: The proto-vector store already uses this approach. Expected vector count is <1K (one per distinct topic the user engages with), making brute-force ~1ms. EdgeVec's value (170KB bundle, <3ms at 50K vectors) only matters at scale we won't hit for months.

**Alternative considered**: EdgeVec from day one. Rejected because it adds WASM complexity in service workers (lazy-load pattern needed), increases bundle size, and the performance benefit is negligible at <1K vectors.

**Upgrade path**: The `VectorStore` interface's `search()` and `score()` methods are implementation-agnostic. Swapping brute-force for EdgeVec later requires only changing the internal implementation, not the callers.

### D3: New `vectorEntries` object store alongside existing schema

**Decision**: Add a `vectorEntries` object store to the existing `tiayn-memory` IndexedDB database. Bump DB_VERSION from 3 to 4. Key by auto-generated UUID `id`.

**Schema**:
```typescript
interface VectorEntry {
  id: string;                // UUID
  embedding: number[];       // 384-dim, L2-normalized
  metadata: {
    label: string;           // human-readable topic
    weight: number;          // [-1, 1] preference score
    domain: string;          // source domain
    lastSeen: number;        // timestamp
    modelId: string;         // embedding model version
  };
}
```

**Rationale**: Follows the established pattern in `db.ts` — each store is created in `onupgradeneeded` with `if (!db.objectStoreNames.contains(...))`. The `id` key (vs `topic` in the old store) allows multiple entries for semantically distinct topics that happen to share a label.

**Alternative considered**: Reuse the `topicPreferences` store with an expanded schema. Rejected because the key path changes (`topic` → `id`), the record shape is different (metadata object vs flat fields), and a clean new store enables parallel existence during migration.

### D4: Direction-aware EMA weight merging — preserve existing constants

**Decision**: Keep `ALPHA_CHANGE=0.13` and `ALPHA_REINFORCE=0.048` for the EMA weight update formula. When a new signal opposes the current weight (e.g., positive signal on a negatively-weighted topic), use the higher alpha (faster adaptation). When reinforcing, use the lower alpha (stability).

```
newWeight = alpha * incomingWeight + (1 - alpha) * existingWeight
```

**Rationale**: These constants are already tuned and in production via the proto-vector store. Changing them would alter user preference learning behavior, which is out of scope.

### D5: Dedup threshold at 0.95 cosine similarity

**Decision**: On `insert()`, find the nearest existing entry by cosine similarity. If similarity > 0.95, merge weights via EMA instead of creating a new entry.

**Rationale**: Directly preserves the proto-vector store's behavior. Prevents vector bloat from semantically identical topics (e.g., "machine learning" and "ML algorithms" with sim=0.97).

### D6: Score formula — `Σ(similarity × weight) / K`

**Decision**: The `score()` method returns the mean of `(cosine_similarity × weight)` over the top-K nearest entries. If no entries exist or none exceed a minimum similarity threshold, return 0 (cold start).

**Rationale**: This is the exact formula from `topic-preference-store.score()`. It naturally produces values in [-1, 1] because similarities are in [0, 1] and weights are in [-1, 1].

**Per-feature mapping**:
| Feature | VectorStore score [-1, 1] | Mapped output |
|---------|--------------------------|---------------|
| Predictive preload | Used directly as `confidence` | [-1, 1] — no mapping needed |
| Content filter | `(score + 1) / 2 × 100` | [0, 100] — matches existing UI thresholds |
| Discovery feed | `(score + 1) / 2` | [0, 1] — plugs into `0.5 × relevance + 0.25 × recency + 0.25 × engagement` |
| Intent labeling | `(score + 1) / 2` | [0, 1] — maps to badge colors (>0.7 green, 0.4-0.7 yellow, <0.4 red) |

### D7: Intent labeling — split scoring from reasoning

**Decision**: Replace the single LLM `batchScore` call with two steps:
1. **Score** (VectorStore): Embed link text → `vectorStore.score(embedding)` → numeric score. Fast, local, no LLM cost.
2. **Reason** (LLM): For links above a display threshold, call LLM with a lighter prompt to generate only the reason text. Optional, async.

**Rationale**: The current LLM call produces both score and reason, but the score is the expensive part (requires understanding user context). VectorStore can produce equivalent numeric scores from stored preferences. The reason text ("High relevance to your React project") still needs LLM generation for natural language, but this is a simpler prompt.

**Cache impact**: Score and reason are cached independently. VectorStore scores update as preferences change; cached reasons remain valid longer.

### D8: Engagement pipeline adapter — embed before adjustWeight

**Decision**: Update `PreferenceBatchProcessor`'s dependency interface. The current `adjustWeight(topic: string, delta: number)` becomes embedding-aware:
1. Embed the topic string
2. Call `vectorStore.adjustWeight(embedding, delta)` — finds nearest entry by cosine similarity, applies EMA
3. If no match found (new topic), call `vectorStore.insert(topic, delta, embedding)`

**Rationale**: The engagement pipeline's buffering, CUSUM detection, and batch processing logic remain untouched. Only the storage backend changes. The `PreferenceBatchDeps` interface gains `embedTexts` and `vectorStore` instead of the topic-string-based `adjustWeight`.

### D9: Data migration — read-once from old store

**Decision**: On VectorStore initialization, check if `topicPreferences` store has records. If so, read all records and insert them into `vectorEntries` (embeddings are already dense 384-dim vectors in the old format). After successful migration, the old store remains but is no longer read.

**Rationale**: `TopicPreferenceRecord` already contains `{ topic, weight, embedding, modelId, updatedAt }` — all fields needed for `VectorEntry`. Migration is a straightforward record-by-record copy with field remapping. Keeping the old store during transition enables rollback if issues arise.

**Cleanup**: Task 7 removes the old store references. The `topicPreferences` object store itself persists in IndexedDB (deleting object stores requires a version bump), but is no longer referenced in code.

## Risks / Trade-offs

**[Behavioral drift in predictive preload]** → The current formula uses a weighted blend of page similarity (dense dot product) and topic preferences (proto-vector store score). The new approach collapses both signals into a single VectorStore query. This may produce different confidence distributions.
→ **Mitigation**: The VectorStore score inherently captures both signals — stored preference vectors already encode what the user liked, and cosine similarity to link text captures topical relevance. Test with known inputs to verify comparable confidence ranges.

**[Content filter cold start changes from 0 to 50]** → The current sparse cosine similarity returns 0 when no user embedding exists (empty topic map). The new VectorStore returns 0 (neutral in [-1, 1]), which maps to 50 in the [0, 100] scale. This means new users see neutral attention scores instead of zero.
→ **Mitigation**: This is arguably better UX — new users shouldn't see everything dimmed. The idle decay still applies normally from the 50 baseline.

**[Brute-force scaling limit]** → Linear scan becomes slow at >10K vectors.
→ **Mitigation**: Expected vector count is <1K. If profiling shows issues, swap internal implementation to EdgeVec without changing the interface. The `search()` and `score()` API remains stable.

**[IndexedDB version bump (3→4)]** → If version bump fails or user has corrupted IndexedDB, the database won't open.
→ **Mitigation**: Existing `db.ts` already wraps init in try/catch with `dbDisabled` fallback. The `onupgradeneeded` handler uses `if (!db.objectStoreNames.contains(...))` guards, so it's idempotent.

**[Intent labeling reason quality]** → Splitting score from reason means the LLM no longer sees the scoring context when generating reasons. Reason text may be less specific.
→ **Mitigation**: Pass the VectorStore score and matched preference labels as context to the reason-generation prompt. The LLM can reference "similar to your interests in [matched topics]" without computing the score itself.

**[Portability format break]** → Export format changes from `topicPreferences` to `vectorEntries`. Old exports can't be imported into the new format without transformation.
→ **Mitigation**: Import logic should handle both formats — if `topicPreferences` key exists and `vectorEntries` doesn't, transform records during import. Include format version in `_meta`.
