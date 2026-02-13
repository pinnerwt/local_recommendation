## Context

The "This Is All You Need" Chrome extension is a fully-specified productivity tool (14 capability specs) with no public presence. The `landing_page/` directory currently contains only `favicon.svg`. The extension's root project uses WXT + React 19 + Bun, with inline CSS styling and a teal/blue color palette. The landing page is a separate Next.js application within the monorepo and must not affect the extension's build.

## Goals / Non-Goals

**Goals:**
- Ship a performant, SEO-friendly marketing site that communicates the extension's value and drives Chrome Web Store installs
- Deliver a visually striking Three.js hero animation conveying "getting attention" and "effortless browsing"
- Include legally required pages (Terms, Privacy Policy) and a FAQ
- Static-exportable for cheap, fast hosting (Vercel, Netlify, GitHub Pages)
- Mobile-responsive from day one

**Non-Goals:**
- No user accounts, login, or dynamic server-side data
- No blog or CMS integration in this iteration
- No analytics platform integration yet (can be added later)
- No connection to the extension's runtime — the landing page is purely informational
- No custom 3D models or GLTF assets — animation uses programmatic geometry only

## Decisions

### 1. Next.js 15 App Router with static export

**Choice:** Next.js 15 with `output: 'export'` in `next.config.mjs`.

**Why over alternatives:**
- *vs. Astro:* The project already uses React 19 for the extension. Staying in the React ecosystem means shared knowledge and potential future component sharing. Next.js also has stronger Three.js ecosystem support (`@react-three/fiber`).
- *vs. Vite + React:* Next.js provides file-based routing, image optimization, metadata API, and static export out of the box. For a multi-page site (home + terms + privacy + FAQ), App Router's layout system is cleaner.
- *vs. Pages Router:* App Router is the current standard. Server Components allow the marketing content to ship zero JS by default, with Three.js loaded only as a client island.

Static export means no server required at runtime — pure HTML/CSS/JS files.

### 2. React Three Fiber (`@react-three/fiber` v9 + `@react-three/drei`) for 3D

**Choice:** Use `@react-three/fiber` (R3F) and `@react-three/drei` as the Three.js integration layer.

**Why:**
- React-native API — components are JSX, state management uses hooks, fits the team's React expertise
- `drei` provides battle-tested abstractions: `Float`, `MeshDistortMaterial`, `Sparkles`, `Environment`, `useScroll`
- R3F v9 supports React 19 (matching the extension's React version)
- Community standard — pmndrs ecosystem is the de facto way to use Three.js with React

**SSR strategy:** All Three.js components marked `'use client'`. The `<Canvas>` is loaded via `next/dynamic` with `ssr: false` to prevent server-side WebGL errors. The page shell (text, SEO metadata) remains a Server Component.

### 3. Programmatic particle/geometry animation (no GLTF models)

**Choice:** The hero animation uses procedural geometry — floating particles, rounded rectangles echoing the favicon motif, and distortion meshes — rather than pre-built 3D models.

**Why over alternatives:**
- *vs. GLTF models:* No asset pipeline needed, smaller bundle, faster load. A landing page hero should load in <2s.
- *vs. CSS-only animation:* Three.js gives depth, parallax, and interactive mouse-tracking that CSS cannot achieve. The "getting attention" theme demands something more immersive.
- *vs. Lottie/video:* Interactive, resolution-independent, and lighter than video. Users can move the mouse and see the scene respond.

**Animation concept:**
- Background: Dark/near-black gradient with subtle grid or dot pattern
- Foreground: Teal (`#64e1d7`) glowing particles that drift lazily, coalescing into the double-rounded-rectangle favicon shape, then dispersing — a loop representing "content surfacing to you effortlessly"
- Mouse interaction: Particles gently gravitate toward the cursor (attention) then smoothly release (effortless)
- Scroll-driven: As the user scrolls past the hero, the particle field transitions into a more structured grid, symbolizing organized content

### 4. CSS Modules for styling (not inline styles or Tailwind)

**Choice:** CSS Modules (`*.module.css`) for the landing page.

**Why over alternatives:**
- *vs. Inline styles (extension pattern):* The extension uses inline styles because WXT content scripts need style isolation. A Next.js marketing site has no such constraint and benefits from media queries, pseudo-elements, keyframe animations, and hover states — all impossible or awkward with inline styles.
- *vs. Tailwind:* Avoids adding a Tailwind config and build step for what is a relatively small site (5 pages). CSS Modules provide scoping without a framework.
- *vs. styled-components:* No runtime CSS-in-JS overhead. Better for static export and performance.

### 5. Separate `package.json` — independent workspace

**Choice:** `landing_page/` has its own `package.json` with its own dependencies, completely decoupled from the root WXT project.

**Why:**
- The extension uses React 19 + WXT. The landing page uses React 19 + Next.js 15. Different toolchains, different build pipelines.
- Avoids dependency conflicts (WXT's Vite internals vs. Next.js's Webpack/Turbopack).
- `bun install` in `landing_page/` is independent. CI can build/deploy the landing page without touching the extension.

### 6. Page structure and routing

**Route map:**

| Route | Component | Purpose |
|-------|-----------|---------|
| `/` | `app/page.tsx` | Main landing page — hero, features, CTA |
| `/terms` | `app/terms/page.tsx` | Terms of Service |
| `/privacy` | `app/privacy/page.tsx` | Privacy Policy |
| `/faq` | `app/faq/page.tsx` | Frequently Asked Questions |

**Shared layout** (`app/layout.tsx`):
- `<Header>` with logo + nav links (Home, FAQ) + "Install" CTA button
- `<Footer>` with company name ("This Is All You Need LLC"), copyright, links to Terms/Privacy/FAQ
- `<meta>` tags, Open Graph, favicon

### 7. Color palette and typography

Derived from the existing extension branding:

| Token | Value | Usage |
|-------|-------|-------|
| `--color-primary` | `#64e1d7` (teal) | Accent, CTA highlights, animation glow |
| `--color-primary-dim` | `#64e1d720` | Subtle backgrounds, hover states |
| `--color-secondary` | `#3b82f6` (blue) | Links, secondary buttons |
| `--color-bg` | `#0a0a0f` | Page background (dark theme for hero impact) |
| `--color-bg-card` | `#111118` | Card/section backgrounds |
| `--color-text` | `#f0f0f5` | Primary text |
| `--color-text-muted` | `#8888a0` | Secondary text |
| `--font-sans` | `"DM Sans", "Instrument Sans", system-ui, sans-serif` | Body text |
| `--font-mono` | `"JetBrains Mono", "Fira Code", monospace` | Code snippets if needed |

Dark theme chosen because:
- Three.js glowing particle effects pop against dark backgrounds
- Creates premium, modern aesthetic fitting a productivity AI tool
- Matches the "getting attention" theme — bright elements on dark demand focus

### 8. Performance budget

| Metric | Target |
|--------|--------|
| Lighthouse Performance | ≥90 |
| First Contentful Paint | <1.5s |
| Largest Contentful Paint | <2.5s |
| Total JS (first load) | <150kb gzipped |
| Three.js scene init | <1s on mid-range device |

Achieved via:
- `next/dynamic` with `ssr: false` for the Canvas — hero text loads instantly, 3D fades in
- Tree-shaking Three.js (R3F only imports what's used)
- Static export = CDN-served HTML, no server round-trips
- `<Suspense>` boundary around `<Canvas>` with a CSS gradient fallback matching the scene's initial state

## Risks / Trade-offs

**[WebGL not supported on all devices]** → The hero section uses a CSS gradient fallback. If `<Canvas>` fails to mount (no WebGL), the page remains fully functional with static content. The gradient matches the dark theme so the visual degradation is minimal.

**[Three.js bundle size (~150kb min)]** → Mitigated by dynamic import with `ssr: false`. The page shell renders immediately; the 3D scene loads asynchronously. Users on slow connections see the marketing copy first, animation second.

**[React 19 + R3F v9 compatibility]** → R3F v9 targets React 19 but is newer. If stability issues arise, fallback is pinning to React 18.x + R3F v8.x for the landing page only (separate package.json makes this trivial).

**[Dark theme may not suit all branding contexts]** → The dark theme is scoped to the landing page. If a light variant is needed later, CSS custom properties make the switch straightforward.

**[Legal page content accuracy]** → Terms/Privacy/FAQ will be drafted as reasonable templates. They should be reviewed by actual legal counsel before public launch. The design supports easy content updates since they're plain markdown-style JSX.
