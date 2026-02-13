## ADDED Requirements

### Requirement: Features section cards have semi-transparent backgrounds
The FeatureShowcase card elements SHALL use a semi-transparent background color so the Three.js particle canvas beneath is subtly visible.

#### Scenario: Card background is not fully opaque
- **WHEN** the FeatureShowcase component is rendered
- **THEN** the `.card` elements MUST have a background color with an alpha value between 0.80 and 0.90 (inclusive)
- **THEN** the background color RGB channels MUST approximate the existing `--color-bg-card` value (`#111118` / `rgb(17, 17, 24)`)

#### Scenario: Card text remains readable over particles
- **WHEN** a feature card is displayed over the moving particle canvas
- **THEN** the card title and description text MUST remain clearly legible
- **THEN** the background opacity MUST NOT be lower than 0.80

### Requirement: How It Works section has semi-transparent background
The HowItWorks section container SHALL use a semi-transparent background color so the Three.js particle canvas beneath is subtly visible.

#### Scenario: Section background is not fully opaque
- **WHEN** the HowItWorks component is rendered
- **THEN** the `.section` element MUST have a background color with an alpha value between 0.80 and 0.90 (inclusive)
- **THEN** the background color RGB channels MUST approximate the existing `--color-bg-card` value (`#111118` / `rgb(17, 17, 24)`)

#### Scenario: Step text remains readable over particles
- **WHEN** a how-it-works step is displayed over the moving particle canvas
- **THEN** the step title and description text MUST remain clearly legible
- **THEN** the background opacity MUST NOT be lower than 0.80

### Requirement: Particle canvas remains visible beneath content sections
The Three.js particle canvas SHALL be visible through both the Features and How It Works sections due to their semi-transparent backgrounds.

#### Scenario: Particles visible under Features section
- **WHEN** the user scrolls to the Features section
- **THEN** the particle animation MUST be faintly visible through the card and section backgrounds

#### Scenario: Particles visible under How It Works section
- **WHEN** the user scrolls to the How It Works section
- **THEN** the particle animation MUST be faintly visible through the section background
