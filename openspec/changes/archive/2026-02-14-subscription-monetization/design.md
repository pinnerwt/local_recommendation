## Context

The extension is currently free with all 8 features enabled by default. The codebase follows a layered architecture:

- **Messaging**: `@webext-core/messaging` RPC via `ProtocolMap` in `contracts.ts`. Content scripts call `sendMessage()`, background worker handles via `onMessage()`.
- **Storage**: WXT `storage.defineItem()` in `settings.ts`, wrapped by async getter/setter functions in `state-store.ts`.
- **Feature activation**: `FeatureRegistry.activateAll(container, context, toggles)` in `src/infra/ui/feature-registry.ts`. Toggles are a `Record<string, boolean>` — if `toggles[featureId] === false`, the feature is skipped.
- **Handler registration**: `registerMessageHandlers(deps)` in `handlers.ts` uses a DI pattern with `BackgroundHandlerDeps` interface.
- **Content bootstrap**: `bootstrapContentScript(deps: BootstrapDeps)` fetches toggles via messaging, then calls `registry.activateAll()`.

The subscription system must integrate at each of these layers without modifying individual feature modules in `src/features/*/`.

## Goals / Non-Goals

**Goals:**
- Gate 4 premium features (discovery-feed, web-summaries, browser-agent, temporal-routines) behind a subscription, keeping 4 free (predictive-preload, intent-labeling, content-filter, auto-interactions)
- Provide a self-hosted Python backend for license management and Stripe integration
- Cache license state for 72h offline resilience
- Merge subscription entitlements with user toggle preferences at the registry layer
- Maintain full backward compatibility — existing features work identically for premium users

**Non-Goals:**
- Email/notification system (Stripe handles receipts)
- Admin dashboard (use Stripe Dashboard directly)
- Usage metering or rate limiting per feature (binary tier gating only)
- Multi-tenant / team plans
- Analytics or conversion tracking
- Changes inside `src/features/*/` modules
- Server-side rendering for the landing page
- Stripe SDK inside the extension (all Stripe interaction via backend or browser redirect)

## Decisions

### 1. Gating at the toggle layer, not inside features

**Decision**: Subscription entitlements are merged with user toggles *before* passing to `activateAll()`. The registry sees a single `Record<string, boolean>` — it doesn't know about subscriptions.

**Rationale**: The existing `activateAll(container, context, toggles)` already skips features where `toggles[id] === false`. By computing `mergedToggles = mergeTogglesWithEntitlements(userToggles, subscriptionStatus)` upstream, we get gating without touching the registry or any feature module.

**Alternative considered**: Adding a `tier` parameter to `activateAll()` and checking entitlements inside the registry. Rejected because it couples the registry to subscription concepts and requires modifying its interface.

### 2. Subscription state in extension storage, not in-memory

**Decision**: Store `licenseToken` and `subscriptionStatus` as WXT `storage.defineItem()` items in `chrome.storage.local`, following the existing pattern in `settings.ts`.

**Rationale**: Matches the existing storage pattern exactly. Survives service worker restarts. Enables `watch()` for reactive UI updates. The 72h offline cache is simply the `cachedAt` timestamp on the stored status object.

**Alternative considered**: In-memory state in the background service worker. Rejected because service workers can be killed and restarted by Chrome, losing subscription state.

### 3. JWT license token for offline validation

**Decision**: The backend issues a signed JWT containing `{user_id, tier, features, trial, expires_at, issued_at}`. The extension stores the raw token and can decode (but not verify the signature) for quick local checks. Full validation requires calling the backend.

**Rationale**: JWTs are self-describing — the extension can read `expires_at` and `tier` without a network call. This enables the 72h offline grace period: if the cached token's `expires_at` hasn't passed and `cachedAt` is within 72h, the extension trusts the cached status.

**Alternative considered**: Opaque tokens requiring server validation on every check. Rejected because it would make the extension non-functional offline.

### 4. Backend in Python FastAPI with SQLite

**Decision**: `backend/` directory with Python 3.12, managed by `uv`. FastAPI for the API framework, SQLite via `aiosqlite` for persistence, `stripe` library for Stripe API, `pyjwt` for JWT signing.

**Rationale**: User requirement (Python 3.12 + `uv`). FastAPI gives async performance with automatic OpenAPI docs. SQLite is sufficient for a single-server deployment — the database is small (users, subscriptions, trial tracking). No need for PostgreSQL at this scale.

**Alternative considered**: Node.js/Express to stay in the TypeScript ecosystem. Rejected per user preference.

### 5. Trial tracking via fingerprint + server-side state

**Decision**: Trial activation requires an `extension_id` (from `chrome.runtime.id`) and a `fingerprint` (SHA-256 hash of runtime ID + user agent + screen resolution). The server tracks fingerprints in a `trial_tracking` table to prevent re-trials after uninstall/reinstall.

**Rationale**: No-card trials are easy to abuse. The fingerprint is deterministic across reinstalls (same browser profile = same fingerprint), making it harder to reset trials. Not perfect (new profile = new fingerprint), but raises the bar sufficiently.

**Alternative considered**: Requiring email for trial activation. Rejected because it adds friction — the goal is zero-barrier trial start.

### 6. Subscription messages added to existing ProtocolMap

**Decision**: Add 5 new messages to `ProtocolMap` in `contracts.ts`:
- `getSubscriptionStatus() → SubscriptionStatus`
- `activateTrial(data: {fingerprint: string}) → {licenseToken: string, status: SubscriptionStatus}`
- `refreshLicense() → SubscriptionStatus`
- `getCheckoutUrl(data: {plan: 'monthly'|'annual', email: string}) → {checkoutUrl: string}`
- `getBillingPortalUrl() → {portalUrl: string}`

**Rationale**: Follows the existing messaging pattern exactly. All Stripe-related network calls happen in the background service worker (which has full `fetch` access). Content scripts and options page communicate via these typed messages.

### 7. License refresh via chrome.alarms (12h interval)

**Decision**: Background service worker creates a `chrome.alarms` alarm every 12 hours. On alarm fire, it calls the backend's `/license/validate` endpoint and updates the cached subscription status.

**Rationale**: Chrome alarms persist across service worker restarts. 12h is frequent enough to catch subscription changes within a day but doesn't hammer the backend. Combined with the 72h cache TTL, this means the extension checks every 12h when online, and gracefully degrades after 72h offline.

**Alternative considered**: Checking on every content script activation. Rejected because it would add latency to every page load and create unnecessary backend traffic.

### 8. Checkout flow via redirect, not embedded

**Decision**: "Upgrade" button calls `getCheckoutUrl()` → backend creates a Stripe Checkout Session → returns URL → extension opens it via `openBackgroundTab`. User completes payment on Stripe's hosted page. After completion, the extension listens for the success URL pattern on tabs to trigger an immediate license refresh.

**Rationale**: No Stripe SDK needed in the extension. Stripe's hosted checkout handles PCI compliance entirely. The `openBackgroundTab` pattern already exists for no-focus-stealing. Tab URL monitoring for checkout completion is lightweight.

### 9. Existing user grandfathering (30-day extended trial)

**Decision**: For the first 30 days after deployment, any `/trial/activate` call receives a 30-day trial instead of 14-day. This gives existing users extra time to decide.

**Rationale**: Existing users installed a free extension. Suddenly gating features would feel like a bait-and-switch. The 30-day grace period communicates good faith. After the deployment window closes, all new users get the standard 14-day trial.

### 10. Subscription section as first settings section

**Decision**: The new "Subscription" section is positioned first in `SECTION_DEFINITIONS`, above "LLM Configuration".

**Rationale**: Subscription status is the most prominent user-facing concern. Users need to see their plan status immediately when opening settings. Premium features show lock icons (🔒) in the feature toggles section that link back to the subscription section.

## Risks / Trade-offs

**[Risk] Service worker killed during license refresh** → Mitigation: State is in `chrome.storage.local`, not memory. On restart, the alarm re-registers and the cached state persists.

**[Risk] Trial abuse via new browser profiles** → Mitigation: Fingerprint raises the bar but isn't foolproof. Accepted trade-off — low-value users gaming trials aren't worth blocking legitimate users with heavy-handed DRM.

**[Risk] Backend downtime locks out paying users** → Mitigation: 72h cached license means users are unaffected for 3 days. This is generous for a single-server deployment and can be extended if needed.

**[Risk] Stripe webhook delivery failure** → Mitigation: Stripe retries webhooks for up to 3 days. The webhook handler is idempotent (checks if subscription already exists before creating). Users can also trigger a manual license refresh from settings.

**[Risk] JWT secret compromise** → Mitigation: JWTs are convenience tokens for offline reads, not security tokens. Full validation always goes through the backend. Rotating the secret invalidates all cached tokens but users just re-validate on next refresh.

**[Risk] SQLite concurrency under load** → Mitigation: At expected scale (hundreds to low thousands of users), SQLite with WAL mode handles concurrent reads/writes fine. If scale exceeds this, migrate to PostgreSQL — the async interface (`aiosqlite`) makes the switch straightforward.

**[Trade-off] No real-time subscription status push** → The extension polls every 12h rather than receiving push notifications. This means a user who cancels won't see the change until the next refresh cycle. Acceptable because cancellation doesn't revoke access immediately — Stripe lets users keep access until period end.
