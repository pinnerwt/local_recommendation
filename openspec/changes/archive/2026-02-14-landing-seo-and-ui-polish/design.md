## Context

The landing page is a Next.js 15 static-export site (`output: 'export'`) with four routes: `/`, `/faq`, `/privacy`, `/terms`. A Three.js particle canvas renders in a `position: fixed; z-index: 0` container via `HeroSceneLoader`, while all content sections sit at `z-index: 1`. Currently, the Features and How It Works sections use a fully opaque background (`--color-bg-card: #111118`) which blocks the particle canvas entirely. There is no `robots.txt` or `sitemap.xml`.

## Goals / Non-Goals

**Goals:**
- Provide standard SEO crawl directives and a sitemap for all four public pages
- Enrich existing metadata with `metadataBase`, canonical URLs, Twitter cards, and robots directives
- Make Features and How It Works section backgrounds semi-transparent so the Three.js particles remain subtly visible

**Non-Goals:**
- Dynamic sitemap generation (incompatible with static export)
- Structured data / JSON-LD (future improvement)
- Changing the particle system behavior, color, or density
- Modifying the Hero or CTA section visuals

## Decisions

### D1: Static files in `public/` for robots.txt and sitemap.xml

**Choice**: Place `robots.txt` and `sitemap.xml` as static files in `public/`.

**Alternatives considered**:
- `app/robots.ts` and `app/sitemap.ts` (Next.js metadata file convention) — these generate route handlers at build time, but `output: 'export'` does not support route handlers. The static file approach is the only reliable option for static export.

**Rationale**: Static files in `public/` are copied as-is to the `out/` directory during `next build`. No runtime needed. `sitemap.xml` will need manual updates when pages are added, but the page set is small and stable.

### D2: rgba() with ~85% opacity for section backgrounds

**Choice**: Replace `var(--color-bg-card)` with `rgba(17, 17, 24, 0.85)` (the rgba equivalent of `#111118` at 85% opacity) in FeatureShowcase cards and HowItWorks section.

**Alternatives considered**:
- CSS variable override with a new `--color-bg-card-translucent` variable — adds indirection for a two-location change. Not worth it.
- `backdrop-filter: blur()` — the Header already uses this pattern (`rgba(10, 10, 15, 0.85)` + `backdrop-filter: blur(12px)`). For the content sections, particles should be subtly visible but not distracting, so transparency alone without blur is the right call. Blur would make particles too diffused and muddy.
- Lower opacity (e.g., 0.6) — would make text harder to read against moving particles. 0.85 preserves readability while allowing faint particle visibility, matching the Header's existing opacity level.

**Rationale**: 85% opacity creates a subtle particle pass-through effect without compromising text readability. It's consistent with the Header's existing `rgba(10, 10, 15, 0.85)` pattern.

### D3: `metadataBase` in root layout + per-page canonical alternates

**Choice**: Add `metadataBase: new URL('https://thisisallyouneed.com')` to the root `layout.tsx` metadata, add `alternates: { canonical: '/' }` there, and add `alternates: { canonical: '/faq' }` (etc.) to each sub-page's metadata export.

**Alternatives considered**:
- Canonical URLs only in layout — would give all pages the same canonical. Each page needs its own.
- Full absolute URLs in each page — `metadataBase` handles the base, so relative paths are cleaner.

**Rationale**: `metadataBase` sets the base URL once; per-page `alternates.canonical` provides correct self-referencing canonical tags. Twitter card metadata (`twitter: { card: 'summary_large_image', ... }`) goes in the root layout since it's consistent across pages.

## Risks / Trade-offs

- **[Stale sitemap]** → Sitemap is static and must be manually updated when pages are added. Mitigated by the small, stable page set. A comment in `sitemap.xml` will remind developers to update it.
- **[Transparency readability]** → Semi-transparent backgrounds may reduce text contrast on certain screens. Mitigated by choosing 85% opacity (only 15% particle bleed) and the fact that particles are dim cyan on a dark background. If readability is an issue, opacity can be bumped to 0.9 without losing the effect.
- **[No lastmod automation]** → `lastmod` in sitemap.xml will be set to the deployment date and needs manual bumps. Acceptable for a marketing page with infrequent changes.
