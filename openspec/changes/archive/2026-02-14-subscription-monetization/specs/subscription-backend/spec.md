## ADDED Requirements

### Requirement: Health check endpoint
The backend SHALL expose a `GET /health` endpoint that returns the service status.

#### Scenario: Health check responds
- **WHEN** a client sends `GET /health`
- **THEN** the response status SHALL be 200
- **THEN** the response body SHALL be `{"status": "ok"}`

### Requirement: Trial activation endpoint
The backend SHALL expose a `POST /api/v1/trial/activate` endpoint that creates a user record and activates a 14-day premium trial.

#### Scenario: New trial activation succeeds
- **WHEN** a client sends `POST /api/v1/trial/activate` with `{"extension_id": "<id>", "fingerprint": "<hash>"}`
- **THEN** the response status SHALL be 201
- **THEN** the response body SHALL contain `license_token` (non-empty JWT string), `tier` equal to `"premium"`, `trial` equal to `true`, and `expires_at` as an ISO 8601 date approximately 14 days from now

#### Scenario: Duplicate fingerprint is rejected
- **WHEN** a client sends `POST /api/v1/trial/activate` with a fingerprint that has already been used for a trial
- **THEN** the response status SHALL be 409
- **THEN** the response body SHALL contain an `error` field indicating the trial has already been used

#### Scenario: Rate limiting applies
- **WHEN** more than 5 requests from the same IP address are sent to `/api/v1/trial/activate` within 1 minute
- **THEN** subsequent requests SHALL receive a 429 status

#### Scenario: Grandfathering period extends trial
- **WHEN** a trial is activated within the first 30 days after initial deployment
- **THEN** the trial duration SHALL be 30 days instead of 14 days

### Requirement: License validation endpoint
The backend SHALL expose a `GET /api/v1/license/validate` endpoint that validates a Bearer JWT token and returns the current subscription status.

#### Scenario: Active trial returns premium tier
- **WHEN** a client sends `GET /api/v1/license/validate` with a valid Bearer token for an active trial user
- **THEN** the response status SHALL be 200
- **THEN** the response body SHALL contain `valid` equal to `true`, `tier` equal to `"premium"`, `trial` equal to `true`, and `features_enabled` containing `["discovery-feed", "web-summaries", "browser-agent", "temporal-routines", "predictive-preload", "intent-labeling", "content-filter", "auto-interactions"]`

#### Scenario: Expired trial returns free tier
- **WHEN** a client sends `GET /api/v1/license/validate` with a valid Bearer token for a user whose trial has expired and who has no active subscription
- **THEN** the response status SHALL be 200
- **THEN** the response body SHALL contain `valid` equal to `true`, `tier` equal to `"free"`, `trial` equal to `false`, and `features_enabled` containing only `["predictive-preload", "intent-labeling", "content-filter", "auto-interactions"]`

#### Scenario: Active subscription returns premium tier
- **WHEN** a client sends `GET /api/v1/license/validate` with a valid Bearer token for a user with an active Stripe subscription
- **THEN** the response body SHALL contain `tier` equal to `"premium"`, `trial` equal to `false`, and `features_enabled` listing all 8 feature IDs

#### Scenario: Missing or invalid token returns 401
- **WHEN** a client sends `GET /api/v1/license/validate` without an Authorization header or with an invalid Bearer token
- **THEN** the response status SHALL be 401

### Requirement: Checkout session creation endpoint
The backend SHALL expose a `POST /api/v1/checkout/create` endpoint that creates a Stripe Checkout Session and returns the checkout URL.

#### Scenario: Monthly checkout session created
- **WHEN** a client sends `POST /api/v1/checkout/create` with `{"extension_id": "<id>", "plan": "monthly", "email": "user@example.com"}` and a valid Bearer token
- **THEN** the response status SHALL be 200
- **THEN** the response body SHALL contain `checkout_url` pointing to a Stripe Checkout page
- **THEN** the Stripe Checkout Session SHALL have metadata linking it to the extension user

#### Scenario: Annual checkout session created
- **WHEN** a client sends the same request with `"plan": "annual"`
- **THEN** the checkout session SHALL use the annual price ($49/year)

### Requirement: Stripe webhook processing
The backend SHALL expose a `POST /api/v1/webhooks/stripe` endpoint that processes Stripe webhook events with signature verification.

#### Scenario: checkout.session.completed creates subscription
- **WHEN** Stripe sends a `checkout.session.completed` webhook event with valid signature
- **THEN** the backend SHALL create or update the user's subscription record with `status: "active"` and the Stripe subscription ID
- **THEN** the response status SHALL be 200

#### Scenario: customer.subscription.updated records changes
- **WHEN** Stripe sends a `customer.subscription.updated` event
- **THEN** the backend SHALL update the subscription record with the new plan and period end date

#### Scenario: customer.subscription.deleted downgrades to free
- **WHEN** Stripe sends a `customer.subscription.deleted` event
- **THEN** the backend SHALL update the subscription status to `"cancelled"`
- **THEN** subsequent license validation for this user SHALL return `tier: "free"`

#### Scenario: invoice.payment_failed applies grace period
- **WHEN** Stripe sends an `invoice.payment_failed` event
- **THEN** the backend SHALL update the subscription status to `"past_due"`
- **THEN** the user SHALL retain premium access until Stripe cancels the subscription

#### Scenario: Invalid webhook signature is rejected
- **WHEN** a request is sent to the webhook endpoint with an invalid or missing Stripe signature
- **THEN** the response status SHALL be 400

#### Scenario: Webhook processing is idempotent
- **WHEN** the same webhook event is delivered multiple times
- **THEN** the backend SHALL process it without creating duplicate records

### Requirement: Billing portal endpoint
The backend SHALL expose a `GET /api/v1/billing-portal` endpoint that creates a Stripe billing portal session for subscription management.

#### Scenario: Billing portal URL returned for subscribed user
- **WHEN** a client sends `GET /api/v1/billing-portal` with a valid Bearer token for a subscribed user
- **THEN** the response status SHALL be 200
- **THEN** the response body SHALL contain `portal_url` pointing to a Stripe billing portal

#### Scenario: Unsubscribed user gets error
- **WHEN** a client sends `GET /api/v1/billing-portal` with a token for a user without a Stripe customer ID
- **THEN** the response status SHALL be 400

### Requirement: JWT license token structure
The backend SHALL issue JWT tokens signed with a server secret containing specific claims.

#### Scenario: Token contains required claims
- **WHEN** a JWT license token is issued (via trial activation or license validation)
- **THEN** the token payload SHALL contain `user_id`, `tier`, `features` (array of feature IDs), `trial` (boolean), `expires_at` (ISO 8601), and `issued_at` (ISO 8601)

### Requirement: Database schema
The backend SHALL use SQLite with three tables: `users`, `subscriptions`, and `trial_tracking`.

#### Scenario: Users table stores extension identity
- **WHEN** a trial is activated or checkout is completed
- **THEN** the `users` table SHALL contain a record with `id`, `extension_id`, `email` (nullable), `stripe_customer_id` (nullable), and `created_at`

#### Scenario: Subscriptions table tracks plan state
- **WHEN** a subscription is created or updated
- **THEN** the `subscriptions` table SHALL contain `id`, `user_id`, `stripe_subscription_id`, `plan` (monthly/annual), `status` (active/past_due/cancelled), `trial_start`, `trial_end`, and `current_period_end`

#### Scenario: Trial tracking prevents abuse
- **WHEN** a trial activation request arrives
- **THEN** the `trial_tracking` table SHALL be checked for the fingerprint before creating a new trial
- **THEN** the table SHALL store `extension_fingerprint`, `trial_activated_at`, and `ip_hash`
