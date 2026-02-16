# Draft: Replace Keyword Extraction with Paragraph-Level RAG

## Requirements (confirmed)
- Eliminate the entire keyword extraction pipeline (unigram/bigram/consensus/clustering) in `page-topic-extractor.ts`
- Replace with: split page text into paragraphs → `embedTexts(paragraphs)` → N candidates (each paragraph = one candidate)
- **Both sides**: query side (page analysis) AND store side (preference storage) use paragraph-level embeddings
- Clean approach: no hybrid, no keyword fallback

## What Gets Eliminated
- `extractCandidates()` — all 65 lines of tokenize/stopword/unigram/bigram/consensus scoring
- `STOPWORDS` set (120 words) in page-topic-extractor.ts
- `MIN_TOKEN_LENGTH`, `MAX_CANDIDATES`, `consensusBoost()`, `bigramFreq`, `unigramFreq`, `paragraphPresence`
- The duplicated primitive `extractTopicsFromText()` in content-filter/index.ts (lines 86-104)
- The duplicated primitive `extractTopicsFromText()` in intent-labeling/index.ts (lines 62-78)
- Both duplicated mini STOPWORDS sets (16 words each) in those features

## What Stays
- `embedTexts()` API — same signature, just called with paragraph strings instead of keywords
- `scoreTopics()` API — same signature `{ topics: string[] }` → now receives paragraph strings
- `vectorStore.score()` — unchanged, cosine similarity still works
- `denseCosineSimilarity()` — unchanged
- `preference-batch-processor.ts` — same flow, but embeds paragraph text instead of keyword strings
- CUSUM detector — unchanged

## New Architecture (both sides)

### Query Side (replaces page-topic-extractor.ts)
1. Get page text (via extraction plan's contentSelector or document.body)
2. Split into paragraphs → N text chunks
3. `embedTexts(paragraphs)` → N embeddings
4. Each {text, embedding} = one candidate
5. Score: `vectorStore.score(embedding)` per candidate

### Store Side (preference-batch-processor.ts)
1. User engages (click/scroll/dismiss)
2. Engagement event carries paragraph text (not keywords)
3. `embedTexts([paragraphText])` → embedding
4. `insertVectorEntry(paragraphText, weight, embedding)`

### API Compatibility
- `scoreTopics({ topics: string[] })` — signature unchanged, now receives paragraphs
- `bufferEngagementEvent({ topics: string[] })` — signature unchanged, now carries paragraphs
- `embedTexts({ texts: string[] })` — unchanged
- Net API change: ZERO breaking changes at the messaging contract level

## Affected Features (from previous analysis)
- **#1 Predictive Pre-load**: Replace page-topic-extractor, update engagement signals
- **#4 Content Filter**: Replace extractTopicsFromText, section text → embed directly
- **#7 Intent Labeling**: Replace extractTopicsFromText, page context for reason generation
- **#5 Discovery Feed**: feed-assembly topic matching → embedding-based similarity
- **#6 Temporal Routines**: temporal-patterns topic aggregation → embedding-based
- **Infra**: preference-batch-processor.ts (already embeds, just different input granularity)

## Migration
- Not needed — AGENTS.md says "Ignore migration. There is no user yet."
- Existing vector store entries (keyword-level) can be flushed on model/approach change
- `invalidateOnModelChange()` already exists in vector-store.ts

## Open Questions
1. Paragraph splitting strategy — HTML-aware (<p>, <div> boundaries) or text-based (double newline)?
2. Scope — All 5 affected features in one plan, or #1 first then others?
