## ADDED Requirements

### Requirement: robots.txt permits all crawlers
The site SHALL serve a `robots.txt` at the root (`/robots.txt`) that allows all user-agents to crawl all paths and declares the sitemap location.

#### Scenario: Crawler fetches robots.txt
- **WHEN** a crawler requests `/robots.txt`
- **THEN** the response MUST contain `User-agent: *`, `Allow: /`, and `Sitemap: https://thisisallyouneed.com/sitemap.xml`

### Requirement: sitemap.xml lists all public pages
The site SHALL serve a `sitemap.xml` at the root (`/sitemap.xml`) containing URL entries for every public page with `loc`, `lastmod`, `changefreq`, and `priority` fields.

#### Scenario: Sitemap contains all four pages
- **WHEN** a crawler or search engine fetches `/sitemap.xml`
- **THEN** the response MUST be valid XML with `<urlset>` containing entries for `/`, `/faq`, `/privacy`, and `/terms`
- **THEN** each `<url>` entry MUST include `<loc>` with the full absolute URL (e.g., `https://thisisallyouneed.com/`)
- **THEN** each entry MUST include `<lastmod>`, `<changefreq>`, and `<priority>`

#### Scenario: Homepage has highest priority
- **WHEN** inspecting the sitemap entry for `/`
- **THEN** its `<priority>` MUST be `1.0`
- **THEN** its `<changefreq>` MUST be `monthly`

#### Scenario: Sub-pages have lower priority
- **WHEN** inspecting sitemap entries for `/faq`, `/privacy`, `/terms`
- **THEN** their `<priority>` MUST be `0.5` or lower
- **THEN** their `<changefreq>` MUST be `yearly`

### Requirement: Root layout declares metadataBase
The root layout metadata SHALL include `metadataBase` set to the production URL so all relative metadata URLs resolve correctly.

#### Scenario: metadataBase is set
- **WHEN** the root `layout.tsx` metadata is exported
- **THEN** `metadataBase` MUST be `new URL('https://thisisallyouneed.com')`

### Requirement: All pages have canonical URLs
Every page SHALL declare a self-referencing canonical URL via `alternates.canonical` in its metadata export.

#### Scenario: Homepage canonical
- **WHEN** the homepage is rendered
- **THEN** the HTML MUST contain `<link rel="canonical" href="https://thisisallyouneed.com/" />`

#### Scenario: Sub-page canonical
- **WHEN** the FAQ page is rendered
- **THEN** the HTML MUST contain `<link rel="canonical" href="https://thisisallyouneed.com/faq" />`

#### Scenario: Each sub-page has its own canonical
- **WHEN** any of `/privacy` or `/terms` is rendered
- **THEN** the canonical URL MUST match that page's own path, not the homepage

### Requirement: Twitter card metadata is present
The root layout metadata SHALL include Twitter card metadata for social sharing.

#### Scenario: Twitter card tags rendered
- **WHEN** any page is rendered
- **THEN** the HTML MUST contain a `<meta name="twitter:card" content="summary_large_image" />` tag
- **THEN** the HTML MUST contain a `<meta name="twitter:title" />` tag
- **THEN** the HTML MUST contain a `<meta name="twitter:description" />` tag

### Requirement: Robots metadata directives
The root layout metadata SHALL include `robots` directives allowing indexing and following.

#### Scenario: Robots meta tag rendered
- **WHEN** any page is rendered
- **THEN** the HTML MUST contain meta directives equivalent to `index, follow`
