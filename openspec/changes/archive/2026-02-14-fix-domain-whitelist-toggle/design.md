## Context

The sidepanel domain strip (Enable/Disable whitelist toggle, Mute button) is conditionally rendered in `App.tsx` line 340:

```tsx
{domainState.domain && !domainState.loading && ( <domainStrip /> )}
```

`loadDomainState()` in `chat-controller.ts` has 7 code paths that return `domain: null` — covering no-tab, unsupported protocol, URL parse failure, and messaging errors. All of these silently hide the strip. There is no `reason` field to distinguish why the domain is null, so the UI cannot show contextual feedback.

The sidepanel currently refreshes domain state only on mount and on `visibilitychange`. It does not listen for `chrome.tabs.onActivated` or `chrome.tabs.onUpdated`, so switching tabs without hiding/showing the sidepanel leaves stale state.

## Goals / Non-Goals

**Goals:**
- The domain strip always renders — loading indicator, resolved domain + toggle, unsupported page notice, or error + retry
- `DomainState` carries a `reason` field so the UI can branch on failure mode
- Tab switch and navigation events trigger domain state refresh
- Full test coverage for error paths and tab-switch scenarios

**Non-Goals:**
- Changing the storage layer, background handlers, or content script
- Redesigning the domain strip visual layout (keep existing `panelStyles.domainStrip` structure)
- Adding domain state caching or persistence across sidepanel sessions
- Handling edge cases like incognito mode or multiple windows

## Decisions

### 1. Add `reason` field to `DomainState` as a string union

**Decision:** Extend `DomainState` with `reason: 'unsupported-page' | 'no-tab' | 'error' | null`.

**Rationale:** A discriminated union on `reason` (when `domain` is null) gives the UI a clean switch to render the right state. Using a string literal union is simpler than an enum and matches the codebase's existing pattern of inline types.

**Alternative considered:** A separate `DomainError` type wrapping an Error object — rejected because we don't need stack traces or error chaining; the UI just needs to know which notice to show.

**Changes to `loadDomainState()`:**
- No-tab / missing URL path → `{ domain: null, reason: 'no-tab', ... }`
- Non-http/https protocol → `{ domain: null, reason: 'unsupported-page', ... }`
- URL parse failure → `{ domain: null, reason: 'unsupported-page', ... }` (malformed URL is treated as unsupported)
- Outer catch (messaging error) → `{ domain: null, reason: 'error', ... }`
- Success → `{ domain: hostname, reason: null, ... }`

**`INITIAL_DOMAIN_STATE`** changes to `{ domain: null, reason: null, whitelisted: false, muted: false, loading: true }`.

### 2. Always-render domain strip with state branching in `App.tsx`

**Decision:** Replace the conditional render `{domainState.domain && !domainState.loading && (...)}` with an always-rendered `<div style={panelStyles.domainStrip}>` that branches internally:

```
loading=true          → spinner/pulse dot + "Detecting page..."
domain=non-null       → hostname + Enable/Disable + Mute (existing UI, unchanged)
reason='unsupported-page' → "Not available on this page" (muted text, no buttons)
reason='no-tab'       → "No active tab detected" (muted text, no buttons)
reason='error'        → "Could not detect page" + Retry button
```

**Rationale:** Keeps the strip as a single always-present element. The existing `panelStyles.domainStrip` style (flex row, 8px/16px padding, bottom border, `#fafafa` bg) is reused for all states — only the inner content changes. No new style objects needed for the strip container itself; only small inline styles for the notice text and retry button.

**Alternative considered:** Extracting a `<DomainStrip>` component — rejected for now since the branching logic is ~30 lines and doesn't warrant a new file. Can be extracted later if the component grows.

### 3. Tab event listeners via `chrome.tabs.onActivated` and `chrome.tabs.onUpdated`

**Decision:** Add a new `useEffect` in `App.tsx` that registers:
- `chrome.tabs.onActivated` → calls `refreshDomainState()` on any tab switch
- `chrome.tabs.onUpdated` → calls `refreshDomainState()` when `changeInfo.url` is present (navigation) on the active tab

Both listeners are cleaned up on unmount via their `.removeListener()` methods.

**Rationale:** The background script already uses this exact pattern in `icon-toggle.ts` (lines 29-36). Mirroring it in the sidepanel ensures consistent behavior. The `visibilitychange` listener is kept as a complementary mechanism (handles sidepanel being minimized/restored).

**Alternative considered:** Using a `chrome.runtime.onMessage` broadcast from the background when tabs change — rejected because it adds unnecessary complexity and coupling. The sidepanel can listen directly since it has access to `chrome.tabs` APIs.

### 4. Inject tab listeners via `DomainStateDeps` for testability

**Decision:** Do NOT add tab listeners inside `loadDomainState()`. Instead, the `useEffect` in `App.tsx` registers the chrome listeners directly and calls the existing `refreshDomainState()` callback. This keeps `loadDomainState()` a pure async function (query → resolve → return) and avoids making it event-aware.

**Rationale:** `loadDomainState()` is well-tested as a stateless function with dependency injection. Adding subscription logic would change its contract. The `useEffect` approach is standard React and testable by mocking `chrome.tabs.onActivated.addListener`.

## Risks / Trade-offs

**[Rapid-fire refreshes on fast tab switching]** → Mitigated by the fact that `loadDomainState` is lightweight (one `chrome.tabs.query` + two `sendMessage` calls, all cached in memory). If this becomes an issue in the future, a debounce can be added to `refreshDomainState`, but it's premature now.

**[`chrome.tabs` API availability in sidepanel context]** → Chrome sidepanels run as extension pages with full extension API access. The background script already uses `chrome.tabs.onActivated` successfully. No permission changes needed — `tabs` permission is not required for `onActivated` (it fires for all tabs; URL access requires `tabs` permission, but we only use `chrome.tabs.query` which we already call).

**[Test complexity for chrome.tabs listeners]** → Mitigated by keeping the listener registration in `useEffect` (React testing patterns) separate from `loadDomainState` (pure function testing). Tests mock `chrome.tabs.onActivated.addListener` to verify the callback triggers `refreshDomainState()`.
