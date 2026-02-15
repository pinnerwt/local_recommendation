## ADDED Requirements

### Requirement: Pricing section component
The landing page SHALL include a `PricingSection` component displayed between the "How It Works" section and the CTA section.

#### Scenario: Two pricing cards rendered
- **WHEN** the landing page loads
- **THEN** the pricing section SHALL display two cards: Monthly ($7/month) and Annual ($49/year)
- **THEN** each card SHALL list all 8 features included

#### Scenario: Annual card highlighted as best value
- **WHEN** the pricing section renders
- **THEN** the annual card SHALL have a visual "Best Value" or "Save 42%" indicator distinguishing it from the monthly card

#### Scenario: Free trial messaging present
- **WHEN** the pricing section renders
- **THEN** text stating "14-day free trial, no credit card required" SHALL be visible below the pricing cards

#### Scenario: Start Free Trial buttons link to Chrome Web Store
- **WHEN** the user clicks "Start Free Trial" on either pricing card
- **THEN** the link SHALL navigate to the Chrome Web Store listing for the extension

### Requirement: Updated CTA copy
The CtaSection component SHALL use subscription-aware copy instead of the current "It's Free" messaging.

#### Scenario: CTA text updated
- **WHEN** the landing page renders the CTA section
- **THEN** the primary CTA text SHALL be "Start Your Free Trial" (not "Install Now — It's Free")
- **THEN** the subtitle SHALL mention the 14-day trial with full premium access

#### Scenario: No "It's Free" copy in build output
- **WHEN** the landing page is built as a static export
- **THEN** the build output SHALL NOT contain the string "It's Free"

### Requirement: PRO badges on premium feature cards
The FeatureShowcase component SHALL visually distinguish premium features from free features.

#### Scenario: Premium features show PRO badge
- **WHEN** the feature showcase renders
- **THEN** the cards for Discovery Feed, Web Summaries, Browser Agent, and Temporal Routines SHALL display a "PRO" badge

#### Scenario: Free features show no badge
- **WHEN** the feature showcase renders
- **THEN** the cards for Predictive Navigation, Intent Labeling, Content Filter, and Auto-Interactions SHALL NOT display a PRO badge

### Requirement: All 8 features shown in showcase
The FeatureShowcase component SHALL display all 8 extension features.

#### Scenario: Missing features added
- **WHEN** the feature showcase renders
- **THEN** it SHALL include cards for Temporal Routines and Auto-Interactions in addition to the existing 6 features
- **THEN** all 8 features SHALL be visible

### Requirement: Pricing section follows existing styling patterns
The PricingSection component SHALL follow the existing landing page styling conventions.

#### Scenario: CSS module used
- **WHEN** the PricingSection component is created
- **THEN** it SHALL use a `PricingSection.module.css` file following the same conventions as other components (dark theme, CSS variables from `globals.css`)

#### Scenario: Transparent background for particle visibility
- **WHEN** the pricing section renders
- **THEN** the section background SHALL be transparent so the Three.js particle animation is visible behind it

### Requirement: Updated legal documents
The Terms, Privacy, and FAQ pages SHALL be updated with subscription-related content.

#### Scenario: Terms include subscription terms
- **WHEN** the Terms page renders
- **THEN** it SHALL contain sections for "Subscription Terms" (pricing, billing, cancellation), "Free Trial" (14-day, no card), and "Payment Processing" (Stripe)

#### Scenario: Privacy includes payment data disclosure
- **WHEN** the Privacy page renders
- **THEN** it SHALL contain sections for "Account Data" (email, extension ID), "Payment Data" (processed by Stripe), and "Data Retention"

#### Scenario: FAQ updated with subscription questions
- **WHEN** the FAQ page renders
- **THEN** it SHALL contain questions about pricing, free trial, cancellation, and what happens when the trial expires
- **THEN** the answer to "Is it free?" SHALL mention the free tier, $7/month premium, $49/year option, and 14-day trial

#### Scenario: Old "free" messaging removed from FAQ
- **WHEN** the FAQ page is built
- **THEN** the build output SHALL NOT contain "no subscription fees" or "completely free"
