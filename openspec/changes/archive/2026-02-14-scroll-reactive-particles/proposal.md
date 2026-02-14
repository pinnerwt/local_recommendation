## Why

The current Three.js animation is confined to the hero section and runs on a timer-based cycle (converge every 8 seconds, hold, disperse). It doesn't respond to user scrolling, so the visual storytelling disconnects as the visitor moves through the page. A scroll-reactive particle system that spans the full page creates a continuous narrative — chaos at the top ("getting attention") converging to focus at the bottom ("effortless browsing") — reinforcing the CTA exactly when the user reaches the Install button.

## What Changes

- **Replace** the current 300-particle, timer-based hero animation (`HeroScene.tsx`) with a 2,000-particle scroll-reactive system that spans the entire page height
- **Add scroll tracking**: map `window.scrollY / maxScroll` to a `uTransition` uniform (0.0 at top → 1.0 at bottom), eased with `easeOutCubic`
- **Position transition**: particles start in high-entropy random 3D positions with Perlin-noise jitter and converge into a circle or torus formation centered behind the final CTA section at the bottom of the page
- **Color transition**: shift from muted grays with occasional color pops (low scroll) to a single brand teal (`#64e1d7`) as scroll approaches 1.0
- **Motion transition**: replace random independent jitter with a synchronized breathing pulse and slow rotation at high scroll values
- **Update the canvas to be page-level**: the Three.js canvas becomes a fixed full-viewport background behind all sections, not just the hero
- **Remove** the timer-based converge/disperse cycle and the favicon-shape coalescence (replaced by scroll-driven convergence)
- **Preserve** mouse/pointer interaction, WebGL fallback, and `ssr: false` dynamic loading

## Capabilities

### New Capabilities
- `scroll-particle-animation`: Full-page scroll-reactive Three.js particle system with position/color/motion transitions driven by scroll percentage, Perlin-noise entropy at rest, and eased convergence into a geometric formation

### Modified Capabilities

_None — this change modifies only the landing page animation implementation. No existing extension specs are affected. The `landing-page-site` spec from the landing-page change describes the hero animation at a high level ("Three.js animation themed around attention and effortless flow"), which this change fulfills with a different approach rather than changing the spec's requirements._

## Impact

- **Modified files**: `HeroScene.tsx` (complete rewrite), `HeroScene.module.css` (canvas positioning changes to fixed full-page), `HeroSceneLoader.tsx` (positioning update), `page.tsx` and `page.module.css` (canvas moved from hero-only to page-level background)
- **Dependencies**: no new dependencies required — `three`, `@react-three/fiber`, and `@react-three/drei` are already installed. Perlin noise will be implemented as a simple GLSL function in the shader (no external noise library needed).
- **Performance**: particle count increases from 300 → 2,000. The custom GLSL shaders handle all position/color/size computation on the GPU, so CPU overhead stays minimal. The scroll listener uses `passive: true` and updates a single ref (no React re-renders on scroll).
