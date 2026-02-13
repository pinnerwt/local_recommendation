## 1. Project Scaffolding

- [x] 1.1 Create `landing_page/package.json` with dependencies: `next`, `react`, `react-dom`, `three`, `@react-three/fiber`, `@react-three/drei`, and dev deps `@types/three`, `@types/react`, `@types/react-dom`, `typescript`
- [x] 1.2 Create `landing_page/next.config.mjs` with `output: 'export'` and `transpilePackages: ['three']`
- [x] 1.3 Create `landing_page/tsconfig.json` extending Next.js defaults with strict mode
- [x] 1.4 Run `bun install` in `landing_page/` and verify it succeeds independently of root project
- [x] 1.5 Add build/dev scripts to `landing_page/package.json` (`dev`, `build`, `start`)

## 2. Global Styles and Layout

- [x] 2.1 Create `landing_page/app/globals.css` defining CSS custom properties on `:root`: `--color-primary` (#64e1d7), `--color-bg` (#0a0a0f), `--color-bg-card` (#111118), `--color-text` (#f0f0f5), `--color-text-muted` (#8888a0), `--color-secondary` (#3b82f6), `--font-sans`, `--font-mono`. Set dark body background, font-family, and base typography.
- [x] 2.2 Create `landing_page/app/layout.tsx` as the root layout: import globals.css, set `<html lang="en">`, apply font-sans, configure Next.js Metadata API with title "This Is All You Need — AI-Powered Browsing Copilot", description, Open Graph tags, and favicon link to `/favicon.svg`
- [x] 2.3 Move/copy `landing_page/favicon.svg` into `landing_page/app/` (or `public/`) so Next.js serves it as the site favicon
- [x] 2.4 Create `landing_page/app/components/Header.tsx` — site name "This Is All You Need", nav links (Home, FAQ), primary CTA "Install" button linking to Chrome Web Store (opens new tab). Responsive: hamburger or simplified nav on mobile (<768px)
- [x] 2.5 Create `landing_page/app/components/Header.module.css` with responsive styles, hover states, and CTA button styling using `--color-primary`
- [x] 2.6 Create `landing_page/app/components/Footer.tsx` — "© {year} This Is All You Need LLC", links to /terms, /privacy, /faq
- [x] 2.7 Create `landing_page/app/components/Footer.module.css` with styling
- [x] 2.8 Wire Header and Footer into `layout.tsx` so they render on every page

## 3. Three.js Hero Animation

- [x] 3.1 Create `landing_page/app/components/HeroScene.tsx` as a `'use client'` component: R3F `<Canvas>` with camera, ambient light, and the particle system. Wrap in `<Suspense>` with a CSS gradient fallback
- [x] 3.2 Implement particle system: ~200-400 teal (#64e1d7) glowing particles using `@react-three/drei` `<Sparkles>` or custom `<Points>` geometry. Particles drift lazily with organic motion using `useFrame`
- [x] 3.3 Implement favicon-shape coalescence: particles periodically converge into the double-rounded-rectangle shape from favicon.svg, hold briefly, then disperse. Use lerp/slerp for smooth transitions
- [x] 3.4 Implement mouse interaction: track pointer position via `useThree` or `onPointerMove`, particles within a radius gently gravitate toward cursor, release smoothly when pointer stops
- [x] 3.5 Create `landing_page/app/components/HeroSceneLoader.tsx` — uses `next/dynamic` with `ssr: false` to import HeroScene, preventing server-side WebGL errors
- [x] 3.6 Test: verify `bun run build` succeeds with no SSR errors from Three.js imports

## 4. Landing Page Sections

- [x] 4.1 Create `landing_page/app/page.tsx` — compose Hero section (HeroSceneLoader as background + headline "This Is All You Need" + subtitle + CTA overlay), Feature showcase, How-it-works, and final CTA
- [x] 4.2 Create `landing_page/app/page.module.css` with hero layout (full viewport, absolute canvas behind text, z-index layering), section spacing, and responsive breakpoints
- [x] 4.3 Create `landing_page/app/components/FeatureShowcase.tsx` — grid of 6 feature cards: Predictive Navigation, Discovery Feed, Web Summaries, Intent Labeling, Content Filter, Browser Agent. Each card has icon/emoji, title, 1-2 sentence benefit description
- [x] 4.4 Create `landing_page/app/components/FeatureShowcase.module.css` — responsive grid (1 column <768px, 2-3 columns ≥768px), card styling with `--color-bg-card` background, subtle border, hover effect
- [x] 4.5 Create `landing_page/app/components/HowItWorks.tsx` — 3-4 numbered steps: 1. Install the extension, 2. Browse normally, 3. AI learns your patterns, 4. Content surfaces to you. Each step has number, title, description
- [x] 4.6 Create `landing_page/app/components/HowItWorks.module.css` with step layout and numbering styling
- [x] 4.7 Create `landing_page/app/components/CtaSection.tsx` — compelling headline reinforcing value prop, "Install Now" button linking to Chrome Web Store
- [x] 4.8 Create `landing_page/app/components/CtaSection.module.css` with centered layout and prominent button styling

## 5. Legal Pages

- [x] 5.1 Create `landing_page/app/terms/page.tsx` — Terms of Service for "This Is All You Need LLC". Sections: Acceptance of Terms, Description of Service, User Responsibilities, Intellectual Property, Limitation of Liability, Termination, Governing Law, Contact. Include effective date
- [x] 5.2 Create `landing_page/app/privacy/page.tsx` — Privacy Policy. Sections: Information We Collect (browsing signals on whitelisted domains, stored locally), How We Use Your Information, Data Storage and Security (chrome.storage, IndexedDB, local only), Third-Party Services (user-configured LLM API — user provides own key, data sent to their chosen provider), Your Rights, Data Retention, Children's Privacy, Changes, Contact. Include effective date
- [x] 5.3 Create `landing_page/app/components/LegalLayout.module.css` — shared styles for legal pages: max-width 768px centered, 16px+ font-size, 1.6+ line-height, semantic heading hierarchy (h1 page title, h2 sections, h3 subsections)
- [x] 5.4 Create `landing_page/app/faq/page.tsx` — FAQ with 8+ expandable Q&A pairs: What is This Is All You Need, How does it work, Is my data private, What LLM providers are supported, Is it free, How do I configure features, What browsers are supported, How do I uninstall. Collapsible accordion (click to expand/collapse). CTA section at bottom
- [x] 5.5 Create `landing_page/app/components/FaqAccordion.tsx` as a `'use client'` component — manages expand/collapse state for Q&A items with click toggle

## 6. Build Verification and Polish

- [x] 6.1 Run `bun run build` in `landing_page/` and verify static export produces `out/` directory with index.html, terms.html, privacy.html, faq.html
- [x] 6.2 Run `bun run build` in project root and verify extension build still succeeds (no interference)
- [x] 6.3 Verify all pages render correctly with `bun run dev` in `landing_page/`: check header, footer, navigation links, hero animation, feature cards, legal pages, FAQ accordion
- [x] 6.4 Verify responsive layout: mobile (<768px) single-column, desktop (≥1024px) multi-column grid, touch targets ≥44px
- [x] 6.5 Verify WebGL fallback: disable WebGL in browser devtools and confirm hero section shows CSS gradient with text still visible
