## 1. Backend API — Python FastAPI with Stripe (Wave 1)

- [x] 1.1 Initialize `backend/` Python project with `uv init`, add dependencies (fastapi, uvicorn, stripe, pyjwt, aiosqlite) to `pyproject.toml`, add dev dependencies (pytest, pytest-asyncio, httpx)
- [x] 1.2 Create database schema module (`backend/app/db.py`) with `users`, `subscriptions`, and `trial_tracking` tables using aiosqlite; include init, migration, and connection helpers
- [x] 1.3 Write tests for trial activation endpoint (`backend/tests/test_trial.py`): new trial succeeds (201), duplicate fingerprint rejected (409), grandfathering period gives 30-day trial
- [x] 1.4 Implement `POST /api/v1/trial/activate` endpoint: create user record, generate JWT license token, store trial in `subscriptions` and fingerprint in `trial_tracking`
- [x] 1.5 Write tests for license validation endpoint (`backend/tests/test_license.py`): active trial returns premium, expired trial returns free, active subscription returns premium, missing/invalid token returns 401
- [x] 1.6 Implement `GET /api/v1/license/validate` endpoint: decode JWT, check subscription/trial status, return tier + features_enabled array using exact feature IDs from `section-config.ts`
- [x] 1.7 Write tests for checkout endpoint (`backend/tests/test_checkout.py`): monthly session created, annual session created, missing auth returns 401
- [x] 1.8 Implement `POST /api/v1/checkout/create` endpoint: create Stripe Checkout Session with metadata linking to extension user, return checkout_url
- [x] 1.9 Write tests for webhook endpoint (`backend/tests/test_webhooks.py`): checkout.session.completed creates subscription, subscription.updated records changes, subscription.deleted downgrades to free, payment_failed sets past_due, invalid signature rejected, idempotent processing
- [x] 1.10 Implement `POST /api/v1/webhooks/stripe` endpoint: verify Stripe signature, handle 4 event types, update user/subscription records
- [x] 1.11 Implement `GET /api/v1/billing-portal` endpoint: create Stripe billing portal session for subscribed users, return portal_url
- [x] 1.12 Implement `GET /health` endpoint returning `{"status": "ok"}`
- [x] 1.13 Add JWT token generation helper with claims: user_id, tier, features, trial, expires_at, issued_at
- [x] 1.14 Add rate limiting middleware (5 req/min per IP on trial activation)
- [x] 1.15 Run `cd backend && uv run pytest -v` — all tests pass

## 2. Extension Subscription Storage + Messaging (Wave 1)

- [x] 2.1 Create `src/infra/subscription/types.ts` with `SubscriptionTier`, `SubscriptionStatus`, `CheckoutRequest`, `CheckoutResponse` types
- [x] 2.2 Create `src/infra/subscription/constants.ts` with `FREE_FEATURES`, `PREMIUM_FEATURES` arrays and `LICENSE_CACHE_TTL` (72h in ms)
- [x] 2.3 Create `src/infra/subscription/storage.ts` with WXT `storage.defineItem()` for `licenseToken`, `subscriptionStatus`, `trialActivatedAt` following the pattern in `settings.ts`
- [x] 2.4 Write tests for license logic (`src/infra/subscription/license.test.ts`): `isFeatureUnlocked` for all 8 features × 3 tiers, `isLicenseCacheValid` within and beyond 72h, `shouldRefreshLicense` threshold, `mergeTogglesWithEntitlements` for premium/free/trial with user prefs
- [x] 2.5 Create `src/infra/subscription/license.ts` with `isFeatureUnlocked()`, `isLicenseCacheValid()`, `shouldRefreshLicense()`, `mergeTogglesWithEntitlements()` — pure functions, no side effects
- [x] 2.6 Add 5 new messages to `ProtocolMap` in `contracts.ts`: `getSubscriptionStatus`, `activateTrial`, `refreshLicense`, `getCheckoutUrl`, `getBillingPortalUrl` with correct type signatures
- [x] 2.7 Add subscription getter/setter functions to `state-store.ts`: `getSubscriptionStatus()`, `setSubscriptionStatus()`, `getLicenseToken()`, `setLicenseToken()`, `getTrialActivatedAt()`, `setTrialActivatedAt()`
- [x] 2.8 Run `bun test src/infra/subscription/` — all tests pass

## 3. Extension Feature Gating at Registry Layer (Wave 2, depends: 2)

- [x] 3.1 Write tests for subscription-aware activation (`src/infra/ui/feature-registry.test.ts` or update existing): free tier → only 4 features mount, premium tier → all 8 mount, trial → all 8 mount, user-disabled free feature stays off on premium, expired trial with no subscription → only 4 free
- [x] 3.2 Add `getSubscriptionStatus` to `BootstrapDeps` interface in `content/index.tsx`
- [x] 3.3 Modify `bootstrapContentScript()` to fetch subscription status via `deps.getSubscriptionStatus()`, call `mergeTogglesWithEntitlements(userToggles, status)`, and pass merged toggles to `registry.activateAll()`
- [x] 3.4 Update the `main()` default implementation in `content/index.tsx` to wire `getSubscriptionStatus` to `sendMessage('getSubscriptionStatus')`
- [x] 3.5 Run `bun test src/infra/ui/feature-registry` and `bun test src/entrypoints/content/` — all pass

## 4. Extension Subscription Settings UI (Wave 2, depends: 2)

- [x] 4.1 Add `'subscription'` to `SectionId` type and insert `{ id: 'subscription', title: 'Subscription' }` as first entry in `SECTION_DEFINITIONS`
- [x] 4.2 Add subscription deps type and `createSectionDeps('subscription', send)` case to `section-config.ts`
- [x] 4.3 Create `src/entrypoints/options/sections/SubscriptionSection.tsx` with three states: trial active (days remaining + progress bar + upgrade button), free tier (locked features list + upgrade buttons for monthly and annual), premium active (status + renewal date + manage button)
- [x] 4.4 Wire upgrade buttons to call `getCheckoutUrl` → `openBackgroundTab` and manage button to call `getBillingPortalUrl` → `openBackgroundTab`
- [x] 4.5 Modify feature toggles rendering in `App.tsx` to show lock icon (🔒) for premium features on free tier, with click-to-scroll to subscription section
- [x] 4.6 Write tests for SubscriptionSection (`src/entrypoints/options/sections/SubscriptionSection.test.tsx`): trial state shows days remaining, free state shows upgrade CTA, premium state shows manage button, upgrade button calls getCheckoutUrl
- [x] 4.7 Run `bun test src/entrypoints/options/` — all pass

## 5. Extension ↔ Backend Integration Wiring (Wave 3, depends: 1, 3, 4)

- [x] 5.1 Add `backendUrl` storage item to `settings.ts` with production URL default
- [x] 5.2 Implement subscription message handlers in `handlers.ts`: `getSubscriptionStatus` reads from storage + checks cache validity, `activateTrial` calls backend + stores token/status, `refreshLicense` calls backend + updates cache, `getCheckoutUrl` calls backend, `getBillingPortalUrl` calls backend
- [x] 5.3 Add fingerprint generation utility: SHA-256 hash of `chrome.runtime.id` + user agent + screen resolution
- [x] 5.4 Register `chrome.alarms.create('license-refresh', { periodInMinutes: 720 })` on `runtime.onInstalled`; add alarm handler that calls `refreshLicense` logic
- [x] 5.5 Add startup license refresh: on `runtime.onStartup`, check `shouldRefreshLicense()` and refresh if stale
- [x] 5.6 Add checkout completion detection: `chrome.tabs.onUpdated` listener matching Stripe success URL pattern → trigger immediate `refreshLicense`
- [x] 5.7 Add error handling: backend unreachable → use cached license (72h TTL), 401 → clear token + degrade to free, 5xx → keep cached status + retry on next alarm
- [x] 5.8 Write integration tests (`src/test-integration/subscription-integration.test.ts`): mock backend responses, verify 72h cache fallback, verify fingerprint is deterministic
- [x] 5.9 Run `bun test` — all extension tests pass (including new integration tests)

## 6. Legal Documents Update (Wave 2, no hard deps)

- [x] 6.1 Update `landing_page/app/terms/page.tsx`: add "Subscription Terms" section (pricing, billing cycle, cancellation), "Free Trial" section (14-day, no card, auto-downgrade), "Payment Processing" section (Stripe, link to Stripe privacy)
- [x] 6.2 Update `landing_page/app/privacy/page.tsx`: add "Account Data" section (email, extension ID), "Payment Data" section (Stripe, no card details stored), "Data Retention" section
- [x] 6.3 Update `landing_page/app/faq/page.tsx`: modify "Is it free?" answer to mention free tier + $7/month + $49/year + trial; add FAQs for "What's included in the free trial?", "How do I cancel?", "What happens when trial expires?"
- [x] 6.4 Verify: `cd landing_page && bun run build` succeeds; grep confirms no "completely free" or "no subscription fees" in output; confirms "$7", "$49", "14-day", "Stripe" present

## 7. Landing Page Pricing Section + CTA Updates (Wave 3, no hard deps)

- [x] 7.1 Create `landing_page/app/components/PricingSection.tsx` and `PricingSection.module.css`: two pricing cards (monthly $7, annual $49 with "Save 42%"), both list all 8 features, "Start Free Trial" buttons linking to Chrome Web Store, "14-day free trial, no credit card required" text, transparent background
- [x] 7.2 Update `landing_page/app/page.tsx`: import and render `<PricingSection />` between `<HowItWorks />` and `<CtaSection />`
- [x] 7.3 Update `landing_page/app/components/CtaSection.tsx`: change CTA from "Install Now — It's Free" to "Start Your Free Trial", update subtitle to mention 14-day trial with full premium access
- [x] 7.4 Update `landing_page/app/components/FeatureShowcase.tsx`: add Temporal Routines and Auto-Interactions cards (8 total), add "PRO" badge to premium feature cards (Discovery Feed, Web Summaries, Browser Agent, Temporal Routines)
- [x] 7.5 Verify: `cd landing_page && bun run build` succeeds; grep confirms "$7", "$49", "Start.*Free.*Trial", "14-day", all 8 feature names in output; no "It's Free" in output

## 8. End-to-End Integration Testing (Wave 3, depends: ALL)

- [x] 8.1 Run full backend test suite: `cd backend && uv run pytest -v` — all pass
- [x] 8.2 Run full extension test suite: `bun test` — all pass (including subscription, gating, settings, integration tests)
- [x] 8.3 Run landing page build: `cd landing_page && bun run build` — exit code 0
- [x] 8.4 Verify no `if (isPremium)` or `if (tier ===` checks inside `src/features/*/` directories
- [x] 8.5 Verify no Stripe SDK imports in extension source (`src/`)
- [x] 8.6 Verify all Stripe URLs opened via `openBackgroundTab` (no `window.open` or `window.location` for Stripe URLs)
