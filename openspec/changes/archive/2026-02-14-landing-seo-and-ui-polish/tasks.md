## 1. Static SEO Files

- [x] 1.1 Create `landing_page/public/robots.txt` with `User-agent: *`, `Allow: /`, and `Sitemap: https://thisisallyouneed.com/sitemap.xml`
- [x] 1.2 Create `landing_page/public/sitemap.xml` with `<urlset>` entries for `/`, `/faq`, `/privacy`, `/terms` — homepage at priority `1.0`/`monthly`, sub-pages at priority `0.5`/`yearly`, all with `<lastmod>` dates

## 2. Root Layout Metadata Enhancement

- [x] 2.1 Add `metadataBase: new URL('https://thisisallyouneed.com')` to the metadata export in `landing_page/app/layout.tsx`
- [x] 2.2 Add `alternates: { canonical: '/' }` to the root layout metadata
- [x] 2.3 Add `twitter: { card: 'summary_large_image', title: '...', description: '...' }` to the root layout metadata
- [x] 2.4 Add `robots: { index: true, follow: true }` to the root layout metadata

## 3. Sub-Page Canonical URLs

- [x] 3.1 Add `alternates: { canonical: '/faq' }` to the metadata export in `landing_page/app/faq/page.tsx`
- [x] 3.2 Add `alternates: { canonical: '/privacy' }` to the metadata export in `landing_page/app/privacy/page.tsx`
- [x] 3.3 Add `alternates: { canonical: '/terms' }` to the metadata export in `landing_page/app/terms/page.tsx`

## 4. Section Background Transparency

- [x] 4.1 In `landing_page/app/components/FeatureShowcase.module.css`, change `.card` background from `var(--color-bg-card)` to `rgba(17, 17, 24, 0.85)`
- [x] 4.2 In `landing_page/app/components/HowItWorks.module.css`, change `.section` background from `var(--color-bg-card)` to `rgba(17, 17, 24, 0.85)`

## 5. Verification

- [x] 5.1 Run `next build` in `landing_page/` and confirm it succeeds with static export
- [x] 5.2 Verify `out/robots.txt` and `out/sitemap.xml` exist in the build output
- [x] 5.3 Visually confirm particles are subtly visible through Features and How It Works sections
