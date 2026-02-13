## Why

The landing page at thisisallyouneed.com has no `robots.txt` or `sitemap.xml`, which means search engines lack crawl directives and a page index — hurting discoverability. Additionally, the Features and How It Works sections use fully opaque backgrounds (`#111118`) that completely hide the Three.js particle canvas beneath them, breaking the intended visual continuity of the page.

## What Changes

- **Add `robots.txt`** as a static file allowing all crawlers, with a sitemap reference pointing to `https://thisisallyouneed.com/sitemap.xml`.
- **Add `sitemap.xml`** as a static file listing all four public pages (`/`, `/faq`, `/privacy`, `/terms`) with proper `lastmod`, `changefreq`, and `priority` values.
- **Enhance metadata** in `layout.tsx`: add `metadataBase`, canonical URL, Twitter card metadata, and `robots` directives. Add canonical URLs to sub-pages (FAQ, Privacy, Terms).
- **Make Features section background semi-transparent**: change `.card` in `FeatureShowcase.module.css` from opaque `var(--color-bg-card)` to an rgba equivalent (~85% opacity) so particles show through.
- **Make How It Works section background semi-transparent**: change `.section` in `HowItWorks.module.css` from opaque `var(--color-bg-card)` to an rgba equivalent (~85% opacity) so particles show through.

## Capabilities

### New Capabilities
- `landing-seo`: Covers robots.txt, sitemap.xml, enhanced metadata (metadataBase, canonical URLs, Twitter cards, robots directives) for the static-export landing page.
- `landing-section-transparency`: Covers making the Features and How It Works section backgrounds semi-transparent to allow the Three.js particle canvas to remain visible underneath.

### Modified Capabilities
_(none — no existing specs)_

## Impact

- **Files created**: `public/robots.txt`, `public/sitemap.xml`
- **Files modified**: `app/layout.tsx` (metadata), `app/faq/page.tsx` (canonical), `app/privacy/page.tsx` (canonical), `app/terms/page.tsx` (canonical), `app/components/FeatureShowcase.module.css` (card background), `app/components/HowItWorks.module.css` (section background)
- **No new dependencies** — all changes use existing Next.js metadata API and CSS
- **Static export compatible** — robots.txt and sitemap.xml go in `public/` since `output: 'export'` doesn't support dynamic route handlers
