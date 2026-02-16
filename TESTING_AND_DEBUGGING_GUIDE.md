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
