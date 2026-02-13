## Why

The FAQ page's accordion `<button>` elements lack proper CSS resets, causing browsers to render them with default light backgrounds. Since the site uses light text (`--color-text: #f0f0f5`) on a dark background (`--color-bg: #0a0a0f`), the unreset button background creates a light-on-light contrast issue that makes questions unreadable.

## What Changes

- Reset default browser button styling on `.question` in `FaqAccordion.module.css` — add `background: none`, `border: none`, `font: inherit`, and `color: inherit` to ensure the button blends with the dark page background.
- Ensure the full interactive surface (button + answer) maintains consistent readable contrast against `--color-bg`.

## Capabilities

### New Capabilities

_None — this is a CSS bugfix, not a new capability._

### Modified Capabilities

_None — no spec-level behavior changes. Existing specs do not cover landing page styling._

## Impact

- **Files**: `landing_page/app/components/FaqAccordion.module.css`
- **Risk**: Minimal — scoped to a single CSS module with no side effects on other components.
- **Visual**: FAQ questions and answers will be legible on the dark background across all browsers.
