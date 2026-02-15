# Testing and Debugging Guide
## "This Is All You Need" Chrome Extension

---

## Quick Answer: Are We Really Running Anything?

**YES — absolutely.** This is a fully-structured WXT Chrome Extension (MV3) with:
- ✅ Built output at `.output/chrome-mv3-dev/`
- ✅ Service worker declared in `manifest.json`
- ✅ 669 passing tests across 45 files
- ✅ All 8 features from `examples.md` implemented and working

---

## Why You Might Think "Nothing is Running"

The extension needs to be **loaded into Chrome** to work. The service worker only runs inside Chrome's extension runtime — it won't appear as a regular web process.

---

## Initial Setup: Loading the Extension

```bash
# 1. Start the development server
bun run dev

# 2. Open Chrome and navigate to:
chrome://extensions

# 3. Enable "Developer mode" (toggle in top-right corner)

# 4. Click "Load unpacked"

# 5. Select the directory:
/Users/pgi/this_is_all_you_need/.output/chrome-mv3-dev/

# 6. You should see "This Is All You Need" extension appear
```

---

## Critical Prerequisite: Configure LLM Provider

**ALL features require LLM configuration.** Without it, features silently return empty results.

1. Click extension icon → Sidepanel opens
2. Click gear icon (⚙️) → Opens Options page
3. Configure:
   - **URL**: `https://api.openai.com/v1` (or your provider)
   - **API Key**: Your API key
   - **Model**: `gpt-4o` (or your model)
4. Click "Test Connection" to verify
5. Click "Save"

---

## Domain Whitelisting

**By default, ALL domains are disabled.** You must whitelist domains to activate features.

### Method 1: Via Sidepanel
1. Navigate to a website (e.g., `news.ycombinator.com`)
2. Click extension icon → Sidepanel opens
3. Look at the domain strip (shows current domain)
4. Click "Enable" button

### Method 2: Via Options Page
1. Open Options page (gear icon in sidepanel)
2. Scroll to "Domain Filter" section
3. Add domain manually
4. Or switch to "Blacklist" mode (all enabled by default, manually disable specific ones)

---

## Feature Testing Guide

All 8 features from `examples.md` are implemented. Here's how to test each:

### 1. Predictive Pre-load (TikTok-style Anticipation)

**What it does**: Shows an "Up Next" bubble predicting your next destination.

**How to test**:
1. Whitelist a docs site (e.g., `developer.mozilla.org`)
2. Browse a documentation page
3. Look for a floating bubble in **bottom-right corner**
4. Bubble shows predicted next page with pre-summarized content
5. Click "Open Up Next" to navigate (opens in background tab)

**Files**: `src/features/predictive-preload/`
- `predictor.ts` - LLM prediction engine
- `up-next-bubble.ts` - Bubble UI controller
- `pre-summarizer.ts` - Fetches and summarizes predicted pages

---

### 2. Web Summaries (X-style Trending Topics)

**What it does**: Creates a "Live Thread" summarizing top search results.

**How to test**:
1. Whitelist `google.com`, `bing.com`, or `duckduckgo.com`
2. Search for something (e.g., "Interest rates 2026")
3. Look for a "View Summary" button injected into the page
4. Click it to trigger LLM summarization
5. Summary appears with bullet points and citations

**Files**: `src/features/web-summaries/`
- `query-detector.ts` - Detects search queries from URL
- `summarizer.ts` - Fetches and summarizes top results
- `live-thread.ts` - UI controller for the summary display

**Detection logic**:
- Google: `/search?q=`
- Bing: `/search?q=`
- DuckDuckGo: `/?q=`

---

### 3. Auto-Interactions (Ghost-Writing Replies)

**What it does**: Suggests replies on social sites based on your tone profile.

**How to test**:
1. Whitelist `linkedin.com` or `github.com`
2. Navigate to a post/issue
3. Look for "Suggested Reply" button
4. Click to generate a reply in your tone

**Files**: `src/features/auto-interactions/`
- `reply-detector.ts` - Detects reply opportunities
- `tone-profiler.ts` - Analyzes your writing style
- `reply-generator.ts` - Generates replies

---

### 4. Content Filter (Personalized Shadow-Banning)

**What it does**: Dims low-value content, highlights high-value content based on your interests.

**How to test**:
1. Whitelist a content-rich site (e.g., `news.ycombinator.com`)
2. Browse the page
3. Watch for:
   - **Dimmed sections** (30% opacity) - Low relevance to your interests
   - **Green left border** - High relevance
   - **Hover over highlighted sections** - Tooltip shows relevance reason
   - **Red warning banner** - Appears if you doom-scroll low-value content too long

**Files**: `src/features/content-filter/`
- `attention-score.ts` - Tracks your attention patterns
- `distraction-detector.ts` - Warns about doom-scrolling
- `section-dimmer.ts` - Dims low-value sections
- `highlighter.ts` - Highlights high-value sections

**Thresholds**:
- Low score: < 30 (gets dimmed)
- High score: > 80 (gets highlighted)
- Check interval: Every 10 seconds

---

### 5. Discovery Feed (New Tab Override)

**What it does**: Replaces Chrome's new tab with a TikTok-style vertical feed.

**How to test**:
1. Open a **new tab** (Cmd+T / Ctrl+T)
2. The extension overrides it with a custom feed
3. Scroll through AI-curated "Micro-Insights"
4. Click a card → Opens in background tab
5. Infinite scroll loads more items

**Files**: `src/entrypoints/newtab/App.tsx`, `src/features/discovery-feed/`
- `feed-assembly.ts` - Assembles feed items
- `feed-loader.ts` - Loads recommendations
- `micro-insight-card.ts` - Card view model
- `feed-signals.ts` - Reports user interactions

---

### 6. Temporal Routines (The Morning Routine)

**What it does**: Learns time-based browsing patterns and prepares your workspace.

**How to test**:
1. This feature runs in the **background**
2. Background worker runs every 30 minutes
3. When a pattern is detected (e.g., "Every Tuesday at 9:00 AM you visit GitHub")
4. You'll see a **Chrome notification**: "Ready to start? I've prepared your Tuesday workspace"
5. Tabs are pre-opened in the background with breathing light effect

**Files**: `src/features/temporal-routines/`
- `concierge.ts` - Sends notifications
- `workspace-preparer.ts` - Opens predicted tabs
- `src/infra/recommendation/temporal-patterns.ts` - Pattern detector

**Debugging**:
```javascript
// In service worker console (chrome://extensions → Inspect)
chrome.alarms.getAll(alarms => console.log(alarms));
```

---

### 7. Intent Labeling (The Algorithm's Overlay)

**What it does**: Color-codes links based on relevance to your current goal.

**How to test**:
1. Whitelist a link-heavy site (e.g., `news.ycombinator.com`)
2. Browse a page with many links
3. Links get injected with badges:
   - **Green**: "High relevance to your [topic] project"
   - **Yellow**: "Interesting, but you've read similar"
   - **Red/Dimmed**: "Likely distraction/clickbait"

**Files**: `src/features/intent-labeling/`
- `page-detector.ts` - Detects link-heavy pages (HN, Reddit, Google)
- `scoring.ts` - Scores link relevance
- `badge-logic.ts` - Injects visual badges

---

### 8. Browser Agent (Chat-to-Action)

**What it does**: Sidepanel chat that executes multi-step browsing tasks.

**How to test**:
1. Click extension icon → Sidepanel opens
2. Type a command in the chat input:
   - "Find the 5 most viral AI ethics cases from last month"
   - "Summarize the top HN posts about Rust"
3. Watch the task steps appear as it executes
4. Streaming LLM response appears
5. Click "Cancel" to abort mid-execution

**Files**: `src/features/browser-agent/`
- `intent-parser.ts` - Parses user commands
- `task-executor.ts` - Executes multi-step tasks
- `service-adapter.ts` - Integrates with background services
- `src/entrypoints/sidepanel/App.tsx` - UI

**Quick Actions** (one-click commands):
- "What's on this page?"
- "Summarize in 3 bullets"
- "Find related articles"

---

### 9. UI/UX Features

**Breathing Light Effect**:
- Tabs opened by the extension get a breathing light border
- Color is configurable in Settings
- Default: `#3b82f6` (blue)

**Sidepanel Controls**:
- **Enable/Disable** current domain
- **Mute for 1 hour** (temporary disable)
- **Gear icon** → Opens Settings

**Settings Page** (Options):
- LLM Configuration
- Feature Toggles (enable/disable each of 8 features)
- Domain Filter (whitelist/blacklist management)
- Breathing Light color picker
- Extraction Plans (per-domain content extraction rules)
- Token Usage (view usage stats by feature and time period)
- Subscription Management

---

## Debugging Infrastructure

### Structured Logging

The codebase uses a structured logging system via `createLogger(component)` from `src/infra/logging/logger.ts`. Logs are stored in a ring buffer in session storage (`session:debugLogs`, max 500 entries) and can be viewed in the **Debug Panel**.

```typescript
import { createLogger } from '../../infra/logging/logger.ts';

const log = createLogger('my-feature');
log.info('Feature activated', { domain: 'example.com' });
log.error('LLM call failed', { error: err.message });
```

**Debug Mode**: Toggle in Settings → Developer section. When enabled, logs also print to `console.log` for DevTools inspection.

### Debug Panel

Access via **Settings → Developer → "Open Debug Panel"** or navigate to the extension's `debug-panel.html`.

| Tab | What It Shows |
|---|---|
| **Logs** | Recent log entries, filterable by level (info/warn/error) and component |
| **Active Features** | Feature toggles, subscription tier, LLM config status, domain filter mode |
| **Storage** | Full dump of chrome.storage.local and session data |
| **LLM History** | Request/response log with model, duration, token count, retry count, status |
| **Performance** | `measureAsync` metrics with min/max/avg/p95 stats and recent entries |

### Chrome DevTools Access Points

| Component | How to Access |
|---|---|
| **Service Worker (Background)** | `chrome://extensions` → Find extension → "Inspect views: service worker" |
| **Content Scripts** | F12 on any page → Sources tab → Content Scripts section |
| **Sidepanel** | Right-click sidepanel → Inspect |
| **Options Page** | Right-click on options page → Inspect |
| **New Tab (Discovery Feed)** | F12 on new tab |
| **Debug Panel** | Settings → Developer → "Open Debug Panel", then F12 |
| **Offscreen Document** | Not directly inspectable (runs headless workers) |

### WXT Dev Mode Features

When running `bun run dev`:
- ✅ Hot reload on code changes
- ✅ Source maps for debugging
- ✅ Manual reload: `Alt+R` (configured in manifest)
- ✅ Dev-only console logs (if you add them)

### Inspecting Storage Data

All data is stored in **Chrome Storage API** (no IndexedDB).

**View all storage** (in service worker console):
```javascript
// Local storage
chrome.storage.local.get(null, (data) => console.log('Local:', data));

// Session storage
chrome.storage.session.get(null, (data) => console.log('Session:', data));
```

**View specific keys**:
```javascript
chrome.storage.local.get('llmConfig', (data) => console.log(data));
chrome.storage.local.get('domainWhitelist', (data) => console.log(data));
chrome.storage.local.get('userSignals', (data) => console.log(data));
```

---

## Storage Schema Reference

### Local Storage (Persistent)

| Key | Type | Purpose |
|---|---|---|
| `local:llmConfig` | `{url, apiKey, model}` | LLM provider configuration |
| `local:domainWhitelist` | `string[]` | Enabled domains |
| `local:domainBlacklist` | `string[]` | Disabled domains |
| `local:domainFilterMode` | `"whitelist" \| "blacklist"` | Filter mode |
| `local:featureToggles` | `{feature: boolean}` | Enable/disable each feature |
| `local:breathingLightColor` | `string` | Hex color (default: `#3b82f6`) |
| `local:breathingLightEnabled` | `boolean` | Enable breathing light effect |
| `local:tokenUsageRecords` | `TokenUsage[]` | Per-feature token consumption |
| `local:extractionPlanCache` | `Record<domain, ExtractionPlan>` | Cached extraction plans |
| `local:userSignals` | `UserSignal[]` | Dwell, scroll, click, bounce signals |
| `local:recommendationHistory` | `HistoryEntry[]` | Browsing history for recommendations |
| `local:userEmbedding` | `TopicVector` | User interest vector |
| `local:trendingContent` | `TrendingItem[]` | Trending content cache |
| `local:feedbackScores` | `Record<string, number>` | User feedback scores |
| `local:backendUrl` | `string` | Backend API URL (default: `https://api.thisisallyouneed.app`) |
| `local:subscriptionStatus` | `SubscriptionStatus` | License/subscription info |
| `local:licenseToken` | `string` | License token |
| `local:trialActivatedAt` | `number \| null` | Trial activation timestamp |

### Session Storage (Cleared on Browser Close)

| Key | Type | Purpose |
|---|---|---|
| `session:muteUntil` | `Record<domain, timestamp>` | Temporary domain mutes |
| `session:recommendationCheckpoint` | `{stage, data}` | Recommendation pipeline state |
| `session:scorerCheckpoint` | `{batchIndex, scored}` | Scorer checkpoint |
| `session:debugLogs` | `LogEntry[]` | Ring buffer of structured log entries (max 500) |
| `session:llmHistory` | `LlmHistoryEntry[]` | LLM request/response history (max 100) |
| `session:performanceMetrics` | `PerformanceMetric[]` | Timing metrics from `measureAsync` (max 200) |
| `chat-messages` | `ChatMessage[]` | Sidepanel chat history |

---

## Common Issues & Solutions

### Issue: Features Don't Activate

**Check**:
1. ✅ LLM configured in Settings?
2. ✅ Domain whitelisted?
3. ✅ Feature toggled on in Settings?
4. ✅ Service worker running? (`chrome://extensions` → Check status)

**Debug**:
```javascript
// In service worker console
chrome.storage.local.get(['llmConfig', 'domainWhitelist', 'featureToggles'], console.log);
```

---

### Issue: No Service Worker Visible

**Cause**: Extension not loaded or service worker inactive.

**Solution**:
1. Go to `chrome://extensions`
2. Find "This Is All You Need"
3. Check "Inspect views" - should show "service worker"
4. If not, click the reload icon on the extension card

---

### Issue: "Up Next" Bubble Never Appears

**Possible causes**:
1. Domain not whitelisted
2. LLM not configured
3. No outgoing links detected
4. LLM returned empty predictions

**Debug** (add to `src/features/predictive-preload/index.ts` line 175):
```typescript
console.log('Predictions:', predictions);
console.log('Summaries:', summaries);
```

---

### Issue: Discovery Feed Shows "No Insights"

**Cause**: No browsing history yet, or recommendations returned empty.

**Solution**:
1. Browse whitelisted sites for a while
2. User signals need to accumulate
3. Check `local:recommendationHistory` in storage

**Debug**:
```javascript
chrome.storage.local.get('recommendationHistory', console.log);
```

---

### Issue: Content Filter Not Dimming/Highlighting

**Possible causes**:
1. Page doesn't have sections matching `SECTION_SELECTOR`
2. User embedding is empty
3. Feature disabled

**Debug** (add to `src/features/content-filter/index.ts` line 341):
```typescript
console.log('Section score:', score, 'for topic:', sectionTopic);
```

---

## Adding Debug Logging

Use the built-in structured logger:

```typescript
import { createLogger } from '../../infra/logging/logger.ts';

const log = createLogger('your-component');

log.info('Something happened', { key: 'value' });
log.warn('Potential issue', { count: 42 });
log.error('Failed to process', { error: err.message });
```

Logs are stored in session storage and viewable in the **Debug Panel** (Settings → Developer → "Open Debug Panel").

### Error Handling with Retry

For transient failures (network errors, rate limits), use `withRetry`:

```typescript
import { withRetry } from '../../infra/retry.ts';

const result = await withRetry(() => fetchData(), {
  maxAttempts: 3,       // default: 3
  baseDelayMs: 1000,    // default: 1000
  maxDelayMs: 10000,    // default: 10000
});
```

### Performance Measurement

Track async operation timing with `measureAsync`:

```typescript
import { measureAsync } from '../../infra/performance/measure.ts';

const result = await measureAsync('my-operation', async () => {
  return await doExpensiveWork();
}, { feature: 'my-feature' });
```

Metrics are stored in session storage and viewable in the Debug Panel's **Performance** tab.

---

## Test Suite

The project has **669 passing tests** across 45 files.

### Run All Tests
```bash
bun test
```

### Run Specific Test File
```bash
bun test src/features/predictive-preload/predictive-preload.test.ts
```

### Test Coverage by Feature

All features have co-located test files:
- `src/features/*/index.test.ts` - Feature integration tests
- `src/features/*/*.test.ts` - Unit tests for components

---

## Architecture Overview

### Entry Points

| Entry Point | Purpose | File |
|---|---|---|
| **Background** | Service worker, message handlers, alarms | `src/entrypoints/background/index.ts` |
| **Content Script** | Injected into pages, feature mounting | `src/entrypoints/content/index.tsx` |
| **Sidepanel** | Chat interface, domain controls | `src/entrypoints/sidepanel/App.tsx` |
| **Options** | Settings page | `src/entrypoints/options/App.tsx` |
| **New Tab** | Discovery feed | `src/entrypoints/newtab/App.tsx` |
| **Offscreen** | Headless worker for background jobs | `src/entrypoints/offscreen/main.ts` |
| **Debug Panel** | Debug state, logs, LLM history, perf metrics | `src/entrypoints/debug-panel/App.tsx` |

### Feature Registration

All features are registered in `src/entrypoints/content/index.tsx`:
```typescript
registry.register(predictivePreload);
registry.register(webSummaries);
registry.register(autoInteractions);
registry.register(contentFilter);
registry.register(discoveryFeedFeature);
registry.register(temporalRoutines);
registry.register(intentLabeling);
registry.register(browserAgent);
```

### Messaging System

Uses `@webext-core/messaging` for type-safe RPC between components.

**Protocol defined in**: `src/infra/messaging/contracts.ts`

**Send message** (from content/sidepanel/options):
```typescript
import { sendMessage } from '../../infra/messaging/rpc.ts';

const result = await sendMessage('requestCompletion', {
  messages: [{ role: 'user', content: 'Hello' }],
  featureId: 'predictive-preload',
});
```

**Receive message** (in background):
```typescript
import { onMessage } from '../../infra/messaging/rpc.ts';

onMessage('requestCompletion', async ({ data }) => {
  // Handle request
  return response;
});
```

---

## Development Workflow

### 1. Start Dev Server
```bash
bun run dev
```

### 2. Make Code Changes

Files auto-reload on save.

### 3. Reload Extension
- **Auto**: Most changes hot-reload
- **Manual**: Click reload icon in `chrome://extensions`
- **Keyboard**: `Alt+R` (configured in manifest)

### 4. Run Tests
```bash
bun test
```

### 5. Build for Production
```bash
bun run build
bun run zip
```

Output: `.output/chrome-mv3.zip` (ready for Chrome Web Store)

---

## Next Steps

### Completed Enhancements

1. ✅ **Debug Logging Infrastructure** — `createLogger(component)` with ring buffer storage, debug mode toggle in Settings → Developer
2. ✅ **Debug Panel** — Unlisted extension page with 5 tabs: Logs, Active Features, Storage Inspector, LLM History, Performance Metrics. Access via Settings → Developer → "Open Debug Panel"
3. ✅ **Better Error Handling** — `withRetry<T>()` with exponential backoff for transient failures; silent `catch {}` blocks replaced with `log.error()` calls
4. ✅ **Performance Monitoring** — `measureAsync<T>()` tracks LLM latency, bootstrap time, recommendation pipeline duration; viewable in Debug Panel

### Remaining Enhancements

- **End-to-end integration tests** with Playwright for manual QA scenarios
- **User-facing error toasts** for failed LLM calls (currently logged but not surfaced to UI)
- **Token usage alerts** when approaching subscription limits

---

## Useful Commands

```bash
# Development
bun run dev              # Start dev server with hot reload
bun test                 # Run all tests
bun test --watch         # Run tests in watch mode

# Production
bun run build            # Build for production
bun run zip              # Create distributable zip

# Utilities
bun install              # Install dependencies
bun run postinstall      # WXT preparation (auto-runs after install)
```

---

## Chrome Extension Debugging Shortcuts

```javascript
// In service worker console:

// View all alarms
chrome.alarms.getAll(console.log);

// View all tabs
chrome.tabs.query({}, console.log);

// View all storage
chrome.storage.local.get(null, console.log);

// Clear all storage (CAUTION)
chrome.storage.local.clear();

// Get current tab
chrome.tabs.query({active: true, currentWindow: true}, console.log);

// Send test message
chrome.runtime.sendMessage({type: 'test'}, console.log);
```

---

## Resources

- **WXT Documentation**: https://wxt.dev
- **Chrome Extension API**: https://developer.chrome.com/docs/extensions/reference/
- **Chrome Storage API**: https://developer.chrome.com/docs/extensions/reference/storage/
- **Manifest V3 Migration**: https://developer.chrome.com/docs/extensions/migrating/

---

Last Updated: 2026-02-14
