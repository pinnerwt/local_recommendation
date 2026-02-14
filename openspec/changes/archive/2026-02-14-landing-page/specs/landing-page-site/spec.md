## ADDED Requirements

### Requirement: Next.js project scaffolding with static export
The landing page SHALL be a Next.js 15 App Router application inside `landing_page/` with its own `package.json`, `next.config.mjs`, and `tsconfig.json`. The project SHALL be configured with `output: 'export'` for static-site generation. The project SHALL use `landing_page/favicon.svg` as the site favicon. The site title SHALL be "This Is All You Need".

#### Scenario: Static export produces deployable output
- **WHEN** `bun run build` is executed in `landing_page/`
- **THEN** Next.js SHALL produce a static export in `landing_page/out/`
- **THEN** the output SHALL contain `index.html`, `terms.html`, `privacy.html`, `faq.html` and all required assets
- **THEN** the output SHALL be servable by any static file server without a Node.js runtime

#### Scenario: Landing page build is independent from extension build
- **WHEN** `bun run build` is executed in `landing_page/`
- **THEN** the build SHALL NOT read from or write to the root `package.json`, `node_modules/`, or `src/` directory
- **THEN** the root extension build (`bun run build` in project root) SHALL NOT be affected

#### Scenario: Favicon is served from existing SVG
- **WHEN** a browser requests the favicon
- **THEN** the site SHALL serve `landing_page/favicon.svg` as the favicon via the Next.js metadata API

### Requirement: Shared layout with header and footer
The application SHALL render a shared layout (`app/layout.tsx`) wrapping all pages with a persistent header and footer.

#### Scenario: Header renders on every page
- **WHEN** any page loads
- **THEN** a header SHALL be visible at the top containing the site logo/name "This Is All You Need", navigation links (Home, FAQ), and a primary CTA button linking to the Chrome Web Store

#### Scenario: Footer renders on every page
- **WHEN** any page loads
- **THEN** a footer SHALL be visible at the bottom containing "© {current year} This Is All You Need LLC", and links to Terms, Privacy Policy, and FAQ pages

#### Scenario: Header CTA button links to Chrome Web Store
- **WHEN** a visitor clicks the "Install" button in the header
- **THEN** the browser SHALL navigate to the Chrome Web Store listing for the extension in a new tab

#### Scenario: Navigation links route without full page reload
- **WHEN** a visitor clicks a navigation link (Home, FAQ, Terms, Privacy)
- **THEN** Next.js client-side routing SHALL navigate to the target page without a full page reload

### Requirement: Hero section with Three.js particle animation
The landing page (`/`) SHALL render a full-viewport hero section with a Three.js animation as the background. The hero SHALL display headline text, a subtitle, and a CTA button overlaid on the animation.

#### Scenario: Hero displays headline and CTA
- **WHEN** the landing page loads
- **THEN** the hero section SHALL display the headline "This Is All You Need"
- **THEN** a subtitle SHALL describe the extension's value proposition (e.g., "Your AI-powered browsing copilot")
- **THEN** a primary CTA button SHALL link to the Chrome Web Store listing

#### Scenario: Three.js canvas renders behind hero text
- **WHEN** the landing page loads in a browser with WebGL support
- **THEN** a Three.js `<Canvas>` SHALL render as the hero background using `next/dynamic` with `ssr: false`
- **THEN** the canvas SHALL be positioned behind the text content using CSS `position: absolute` and `z-index` layering

#### Scenario: Animation displays teal glowing particles
- **WHEN** the Three.js scene initializes
- **THEN** the scene SHALL render particles using the brand teal color (`#64e1d7`) with a glow/bloom effect
- **THEN** particles SHALL drift in a lazy, organic motion conveying "effortless browsing"
- **THEN** particles SHALL periodically coalesce into the double-rounded-rectangle shape from the favicon, then disperse

#### Scenario: Particles respond to mouse movement
- **WHEN** the visitor moves their mouse over the hero section
- **THEN** nearby particles SHALL gently gravitate toward the cursor position, conveying "getting attention"
- **WHEN** the visitor stops moving the mouse
- **THEN** particles SHALL smoothly release back to their drift paths

#### Scenario: CSS gradient fallback when WebGL is unavailable
- **WHEN** the landing page loads in a browser without WebGL support
- **THEN** the hero background SHALL display a dark gradient (matching `--color-bg`) instead of the Three.js canvas
- **THEN** the headline, subtitle, and CTA SHALL remain fully visible and functional

#### Scenario: Three.js scene loads asynchronously without blocking text
- **WHEN** the landing page loads
- **THEN** the headline, subtitle, and CTA text SHALL render immediately as Server Component content
- **THEN** the Three.js canvas SHALL load asynchronously via dynamic import
- **THEN** a `<Suspense>` boundary SHALL display the CSS gradient fallback while the canvas loads

### Requirement: Feature showcase section
The landing page SHALL include a section below the hero that highlights the extension's key features in a visually scannable format.

#### Scenario: Feature cards display key capabilities
- **WHEN** the visitor scrolls past the hero section
- **THEN** a feature showcase section SHALL be visible with cards for at least 6 key features: Predictive Navigation, Discovery Feed, Web Summaries, Intent Labeling, Content Filter, and Browser Agent

#### Scenario: Each feature card has icon, title, and description
- **WHEN** a feature card is displayed
- **THEN** it SHALL contain a visual icon or illustration, a feature title, and a 1-2 sentence description of the benefit

#### Scenario: Feature section is responsive
- **WHEN** the page is viewed on a screen width < 768px
- **THEN** feature cards SHALL stack vertically in a single column
- **WHEN** the page is viewed on a screen width ≥ 768px
- **THEN** feature cards SHALL display in a 2 or 3 column grid

### Requirement: How-it-works section
The landing page SHALL include a section explaining how the extension works in 3-4 simple steps.

#### Scenario: Steps are displayed sequentially
- **WHEN** the visitor scrolls to the how-it-works section
- **THEN** 3-4 numbered steps SHALL be displayed explaining the extension's workflow (e.g., 1. Install, 2. Browse normally, 3. AI learns your patterns, 4. Content surfaces to you)

#### Scenario: Steps include visual indicators
- **WHEN** a step is displayed
- **THEN** it SHALL include a step number, a short title, and a brief description

### Requirement: Call-to-action section
The landing page SHALL include a final CTA section above the footer encouraging installation.

#### Scenario: CTA section prompts installation
- **WHEN** the visitor scrolls to the bottom of the landing page content
- **THEN** a CTA section SHALL display with a compelling headline, a brief reinforcement of the value proposition, and a prominent "Install" button linking to the Chrome Web Store

### Requirement: Dark theme with brand color palette
All pages SHALL use a dark color scheme with CSS custom properties defined in the global stylesheet.

#### Scenario: Dark background with light text renders by default
- **WHEN** any page loads
- **THEN** the page background SHALL be dark (`#0a0a0f`) and the primary text color SHALL be light (`#f0f0f5`)

#### Scenario: Teal accent color is used for interactive elements
- **WHEN** a CTA button, link highlight, or accent element is rendered
- **THEN** the brand teal color (`#64e1d7`) SHALL be used as the primary accent color

#### Scenario: CSS custom properties define the palette
- **WHEN** the global stylesheet loads
- **THEN** CSS custom properties SHALL be defined on `:root` including `--color-primary`, `--color-bg`, `--color-text`, `--color-text-muted`, and `--font-sans`

### Requirement: Responsive layout for mobile and desktop
All pages SHALL be fully usable on viewports from 320px to 2560px wide.

#### Scenario: Mobile viewport renders single-column layout
- **WHEN** the page is viewed on a viewport width < 768px
- **THEN** all content sections SHALL render in a single-column layout
- **THEN** the header navigation SHALL collapse into a hamburger menu or simplified layout
- **THEN** touch targets SHALL be at least 44x44px

#### Scenario: Desktop viewport renders multi-column layout
- **WHEN** the page is viewed on a viewport width ≥ 1024px
- **THEN** feature cards SHALL render in a multi-column grid
- **THEN** the hero text SHALL be appropriately sized for large screens

### Requirement: SEO metadata and Open Graph tags
The landing page SHALL include comprehensive metadata for search engines and social media sharing.

#### Scenario: Page title and description are set
- **WHEN** a search engine crawls the landing page
- **THEN** the page `<title>` SHALL be "This Is All You Need — AI-Powered Browsing Copilot"
- **THEN** the `<meta name="description">` SHALL describe the extension's value proposition

#### Scenario: Open Graph tags enable rich social sharing
- **WHEN** the landing page URL is shared on social media
- **THEN** `og:title`, `og:description`, `og:image`, and `og:url` tags SHALL be present
- **THEN** the og:image SHALL be a branded preview image
