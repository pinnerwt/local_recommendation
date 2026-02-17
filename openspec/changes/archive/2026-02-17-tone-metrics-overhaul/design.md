## Context

The tone pipeline currently flows: `tone-worker` (go_emotions model) → `emotion-mapper` (derive formality/sentiment/verbosity as string labels) → `tone-profiler` (merge profiles) → `auto-interactions/index.ts` (interpolate labels into LLM prompt). The derivation functions use crude heuristics: formality from neutral emotion dominance, sentiment from equal-weight positive/negative sums, verbosity from average sentence length. These produce low-resolution 3-bucket labels that lose information.

Separately, intent-labeling makes an LLM call (`generateReasons`) per batch of scored links to generate tooltip text. The badge color (from vector similarity) is the primary signal; the reason text is rarely read.

The project has no users yet, so breaking type changes require no migration strategy.

## Goals / Non-Goals

**Goals:**
- Replace 3-bucket string heuristics with continuous 0–1 scoring for formality, sentiment, and verbosity
- Use linguistically-grounded algorithms: Heylighen F-score for formality, NRC VAD valence weighting for sentiment, Coleman-Liau Index for verbosity
- Convert continuous scores to categorical+descriptor directives for the LLM prompt (research-backed approach)
- Remove the `generateReasons` LLM call from intent-labeling to eliminate unnecessary API cost
- Keep all new scoring computation local (no new LLM calls)

**Non-Goals:**
- Changing the go_emotions classifier or tone-worker — they are upstream and unaffected
- Changing the recommendation engine's `toneScore` — it uses `EmotionScores` directly, not ToneProfile fields
- Implementing syllable-based readability (Flesch-Kincaid) — Coleman-Liau is character-based by design
- Adding runtime NLP dependencies beyond wink-pos-tagger

## Decisions

### 1. POS tagger: wink-pos-tagger over compromise.js

**Choice**: `wink-pos-tagger` (160KB, Penn Treebank tagset)

**Alternatives considered**:
- `compromise.js` (~200KB): broader NLP toolkit but coarser POS tags, lacks the 8-category granularity (NN/VB/JJ/RB/IN/DT/PRP/UH) required for the Heylighen F-score formula
- No POS tagger (regex-only formality): insufficient for academic/professional text where POS distribution is the primary signal

**Rationale**: The F-score formula requires exactly 8 POS categories. wink-pos-tagger maps directly to Penn Treebank tags at 93.2% accuracy in a 160KB package. compromise.js would require tag translation and carries unused functionality.

### 2. POS tagger execution context: content script (per-tab)

**Choice**: Run wink-pos-tagger in the content script alongside the existing tone pipeline.

**Alternatives considered**:
- Service worker: would require async message-passing refactor for a synchronous operation, adding complexity for no benefit
- Offscreen document: same async overhead; the model is already loaded per-tab via the existing tone-worker

**Rationale**: 160KB per-tab is acceptable for a Chrome extension. The existing pipeline calls `buildToneProfile` synchronously in the content script; keeping the POS tagger there avoids an architectural refactor. wink-pos-tagger is CJS so Vite CJS→ESM interop must be verified (Task 1 spike test).

### 3. Formality: F-score + lexical features with length-adaptive blending

**Choice**: Blend Heylighen F-score (POS-tag-based) with lexical features (contractions, pronouns, slang, exclamations) using a length-adaptive weight α.

**Formula**: `α = min(wordCount / 200, 0.7)` → `score = α × fScore + (1 - α) × lexicalScore`

**Rationale**: The F-score needs ~200 words for statistical reliability. Social media comments are typically 10–50 words. The blending ensures short text relies on lexical features (contractions, slang markers) while long text leverages POS distribution. At 20 words, α = 0.1 (lexical dominates 90%); at 200+ words, α = 0.7 (F-score dominates 70%).

### 4. Sentiment: VAD valence-weighted with Plutchik intensity hierarchy

**Choice**: Weight each detected emotion's contribution by both its NRC VAD Lexicon valence score and its Plutchik intensity rank.

**Formula**: `valence = Σ(emotionScore × vadValence × plutchikIntensity) / Σ(emotionScore × plutchikIntensity)`

**Alternatives considered**:
- Equal-weight positive/negative sums (current approach): treats `approval` (mild) same as `love` (strong); loses intensity information
- VAD valence only (no intensity weighting): `approval` at score 0.5 and `love` at score 0.5 would contribute similarly despite different emotional intensity

**Rationale**: The Plutchik intensity hierarchy captures that `love` (intensity 1.0) should dominate over `approval` (intensity 0.5) at equal classification scores. Combined with VAD valence, this produces a sentiment score that reflects both the positivity/negativity and the strength of detected emotions.

### 5. Verbosity: Coleman-Liau Index + Type-Token Ratio composite

**Choice**: `0.7 × normalizedCLI + 0.3 × (1 - TTR)`

**Formula**: CLI = `0.0588L − 0.296S − 15.8` (L = letters per 100 words, S = sentences per 100 words), normalized to 0–1 via `clamp(CLI / 16, 0, 1)`. TTR = unique words / total words, inverted (low TTR = repetitive = verbose).

**Alternatives considered**:
- Flesch-Kincaid: requires syllable counting, adding a dependency or complex heuristic
- Words-per-sentence only (current approach): ignores vocabulary complexity entirely
- MATTR (Moving Average TTR): addresses TTR's length dependence, but adds complexity for a secondary (30%) signal

**Rationale**: Coleman-Liau is character-based (no syllable counting), zero-dependency, and captures structural complexity. TTR is a lightweight vocabulary diversity signal. Making TTR secondary (30%) mitigates its known length-dependence issue.

### 6. LLM prompt format: categorical directives over raw continuous scores

**Choice**: Map continuous 0–1 scores to 3-tier categorical labels with descriptive guidance strings.

**Example**: `computeFormality(text) → 0.82 → "Tone: Formal. Use complete sentences, avoid contractions, professional vocabulary."`

**Alternatives considered**:
- Raw numbers in prompt (`formality=0.82`): research (arXiv:2505.13448, arXiv:2602.06692) shows LLMs respond more reliably to categorical labels + descriptors than raw floating-point values
- 5+ tier categorization: diminishing returns; 3 tiers per dimension keeps the prompt concise

**Rationale**: The continuous scores enable fine-grained computation and merging. The categorical mapping is a presentation-layer concern — it converts precision into actionable guidance that LLMs follow more consistently.

### 7. Intent labeling: remove generateReasons entirely, static percentage tooltips

**Choice**: Remove the `generateReasons` LLM call. Replace dynamic reason text with `"High relevance (64%)"` / `"Moderate relevance (30%)"`.

**Alternatives considered**:
- Keep LLM call but make it lazy (on hover): still costs API credits, adds complexity for rarely-viewed content
- Cache reasons permanently: stale reasons; still costs credits on first encounter

**Rationale**: The badge color is the primary UX signal. The reason text in tooltips was a nice-to-have that costs an LLM call per batch of links on every link-heavy page. Static percentage tooltips communicate the same information without API cost.

### 8. POSITIVE_EMOTIONS / NEGATIVE_EMOTIONS arrays

**Choice**: Remove from `emotion-mapper.ts` — they are only used internally by `deriveSentiment()` which is being deleted. No external consumers exist (verified via codebase grep).

## Risks / Trade-offs

**[CJS→ESM interop failure]** → wink-pos-tagger is CommonJS; Vite/WXT build may fail to resolve it. Mitigation: Task 1 is a dedicated spike test that verifies import works before any scorer depends on it. If it fails, fall back to a regex-only formality scorer (lexical features only, no F-score).

**[F-score unreliable on short text]** → Heylighen F-score was designed for 200+ word samples. Mitigation: length-adaptive blending ensures short text (< 30 words) is 90%+ lexical-driven. The F-score only dominates at 200+ words where it's statistically reliable.

**[TTR length dependence]** → Type-Token Ratio naturally decreases with longer texts. Mitigation: TTR is a secondary signal (30% weight) behind Coleman-Liau (70%). Its length sensitivity is dampened by the composite weighting.

**[Breaking ToneProfile type]** → All consumers of `.formality`, `.sentiment`, `.verbosity` must handle `number` instead of string unions. Mitigation: no users yet (no migration needed), and numbers interpolate cleanly into template strings (existing prompt code compiles without changes). TypeScript compiler catches all mismatches.

**[VAD valence hardcoded constants]** → Values sourced from NRC VAD Lexicon v2.1 are baked into source code, not loaded at runtime. Mitigation: these are academic reference values that change rarely (last update 2025). If the lexicon updates, the constants file is trivially updatable.
