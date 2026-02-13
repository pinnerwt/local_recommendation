## Context

The landing page uses a dark theme (`--color-bg: #0a0a0f`) with light text (`--color-text: #f0f0f5`). The FAQ accordion in `FaqAccordion.module.css` uses a native `<button>` for each question, but the `.question` rule omits standard button resets. Browsers apply their default button styling (light background, border, system font), overriding the dark theme and making the light question text unreadable.

## Goals / Non-Goals

**Goals:**
- Make FAQ accordion questions and answers legible on the dark background in all browsers.
- Follow the same CSS reset pattern already used by other interactive elements on the landing page.

**Non-Goals:**
- Redesigning the FAQ accordion layout or adding new visual features.
- Modifying global CSS variables or the site's color system.
- Addressing accessibility beyond the specific contrast issue (e.g., focus rings, ARIA — separate concern).

## Decisions

**1. Add button reset properties to `.question`**

Add `background: none; border: none; font: inherit; color: inherit; width: 100%;` to the existing `.question` rule.

- **Why not a global button reset?** The landing page doesn't have one, and adding it risks unintended side effects on other button-styled elements (e.g., `.ctaButton`). A scoped fix in the CSS module is safer and follows the existing pattern of self-contained component styles.
- **Why `width: 100%`?** Native buttons don't expand to fill their container by default. The existing `display: flex; justify-content: space-between` requires the button to span the full width to work correctly.

## Risks / Trade-offs

- **[Minimal risk]** Change is scoped to a single CSS module class — no cascade effects. → No mitigation needed.
- **[Browser variance]** Some browsers apply additional button UA styles (e.g., padding, outline). → The existing `padding: 20px 0` already overrides padding. Outline is untouched (preserves keyboard focus indicator).
