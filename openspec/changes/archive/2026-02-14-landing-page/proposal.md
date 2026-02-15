## Why

The extension has a full feature set (predictive navigation, discovery feed, browser agent, web summaries, intent labeling, content filtering, auto-interactions, temporal routines) but no public-facing presence to drive installs. A landing page is needed to communicate the product's value proposition — "your AI-powered browsing copilot" — and convert visitors to Chrome Web Store installs. The page must convey two feelings: **getting attention** (the extension surfaces what matters) and **effortless browsing** (it works invisibly in the background, never stealing focus).

## What Changes

- Scaffold a Next.js application inside `landing_page/` with Three.js (via `@react-three/fiber` + `@react-three/drei`) for a hero animation
- Build a single-page marketing site for "This Is All You Need" with sections: hero with 3D animation, feature highlights, how-it-works, and a CTA to install
- Create supporting legal/info pages: Terms of Service, Privacy Policy, and FAQ
- Use the existing brand identity: teal accent (`#64e1d7` from favicon), blue primary (`#3b82f6`), DM Sans / Instrument Sans typography, and the double-rounded-rectangle glow motif from `landing_page/favicon.svg`
- Three.js animation themed around attention and effortless flow — particles or geometric shapes that coalesce around a browser window, representing content surfacing to the user without effort
- Company branding: "This Is All You Need LLC" in footer and legal pages

## Capabilities

### New Capabilities
- `landing-page-site`: Core Next.js application scaffolding, hero section with Three.js animation, feature showcase sections, responsive layout, CTA flows, and shared components (header, footer, navigation)
- `landing-page-legal`: Terms of Service, Privacy Policy, and FAQ pages with static content for "This Is All You Need LLC"

### Modified Capabilities

_None — the landing page is a new standalone application within the monorepo. No existing extension specs are modified._

## Impact

- **New directory**: `landing_page/` gains a full Next.js project (package.json, next.config, app/ directory, components, public assets)
- **Dependencies**: `next`, `react`, `react-dom`, `three`, `@react-three/fiber`, `@react-three/drei` added as landing-page-specific deps
- **Monorepo**: `landing_page/` is a separate workspace — does not affect the WXT extension build or its `package.json`
- **Existing files**: Only `landing_page/favicon.svg` exists; it will be preserved and used as the site favicon
- **Deployment**: The landing page is a static-exportable Next.js site, deployable to Vercel/Netlify/GitHub Pages independently of the extension
