## Why

The extension is currently free with no revenue model. To sustain development and fund infrastructure, we need tiered subscription monetization. The BYOK (Bring Your Own Key) model is retained — users provide their own LLM API key, so the subscription covers feature access, not compute. A 14-day no-card trial builds trust for an unknown brand while a $7/month + $49/year pricing tier targets the AI productivity extension sweet spot ($7–12/month).

## What Changes

- **New backend service**: Python 3.12 FastAPI API in `backend/` handling trial activation, license validation (JWT), Stripe Checkout session creation, Stripe webhook processing, and billing portal access
- **New subscription module in extension**: Storage for license tokens and subscription status, messaging protocol additions, and pure-logic license/entitlement functions (`src/infra/subscription/`)
- **Feature gating at registry layer**: The `FeatureRegistry.activateAll()` method integrates subscription entitlements — 4 features free, 4 premium — without modifying any individual feature module
- **New subscription settings UI section**: Displays trial/free/premium state, upgrade and manage buttons in the extension options page
- **Feature toggles show lock icons**: Premium features on free tier show 🔒 instead of a functional toggle
- **Landing page pricing section**: New `PricingSection` component with monthly/annual cards, updated CTA from "It's Free" to "Start Your Free Trial", PRO badges on premium feature cards, all 8 features shown in showcase
- **Legal document updates**: Terms of Service gains subscription/trial/payment sections, Privacy Policy gains account/payment data disclosures, FAQ updated with subscription Q&As
- **72-hour offline grace period**: Extension caches license and operates on cached entitlements when backend is unreachable, degrading to free tier after 72h

## Capabilities

### New Capabilities
- `subscription-backend`: Python FastAPI service with trial activation, JWT license validation, Stripe Checkout/webhook/billing-portal endpoints, and SQLite persistence
- `subscription-licensing`: Extension-side subscription storage, types, constants (free/premium feature tiers), license cache logic, and entitlement merging with user toggle preferences
- `subscription-gating`: Feature gating integration at the registry layer — merges subscription entitlements with user toggles before feature activation, periodic license refresh via alarms
- `subscription-settings-ui`: Subscription management section in extension options (trial/free/premium states, upgrade/manage buttons), lock icons on premium feature toggles
- `landing-pricing`: Landing page pricing section component, updated CTA copy, PRO badges on premium feature cards, 2 missing features added to showcase

### Modified Capabilities
- `extension-core`: Feature activation now requires subscription status check before `activateAll()`. Background service worker gains license refresh alarm and checkout completion detection.
- `settings-page`: Feature toggles section gains lock icon behavior for premium features on free tier. New "Subscription" section added as first section above LLM Config.

## Impact

- **New dependency**: `backend/` directory — Python 3.12 project managed with `uv`, depends on FastAPI, stripe, pyjwt, uvicorn, aiosqlite
- **Extension messaging protocol**: 5 new messages added to `ProtocolMap` in `contracts.ts` (getSubscriptionStatus, activateTrial, refreshLicense, getCheckoutUrl, getBillingPortalUrl)
- **Extension storage**: 3 new storage items (licenseToken, subscriptionStatus, trialActivatedAt)
- **Content script bootstrap**: `src/entrypoints/content/index.tsx` fetches subscription status before calling `activateAll()`
- **Background service worker**: New message handlers, license refresh alarm (12h), checkout completion listener
- **Landing page**: New component + CSS module, page.tsx updated, CtaSection copy changed, FeatureShowcase gains 2 features + PRO badges
- **Legal pages**: Terms, Privacy, and FAQ pages updated with subscription-related content
- **No changes inside `src/features/*/`**: Gating is entirely external to individual feature modules
