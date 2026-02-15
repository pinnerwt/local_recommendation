## ADDED Requirements

### Requirement: Full-page fixed canvas background
The Three.js canvas SHALL be rendered as a fixed full-viewport background behind all page sections. The canvas container SHALL use `position: fixed; inset: 0` with a `z-index` lower than page content. All page content sections SHALL layer above the canvas with `position: relative` and a higher `z-index`. The canvas container SHALL set `pointer-events: none` so that page links, buttons, and interactive elements remain clickable.

#### Scenario: Canvas is visible behind all sections from hero through CTA
- **WHEN** the landing page loads and the visitor scrolls from top to bottom
- **THEN** the Three.js canvas SHALL remain visible behind the hero, feature showcase, how-it-works, and CTA sections at all scroll positions

#### Scenario: Canvas does not block page interactions
- **WHEN** the visitor clicks a CTA button, navigation link, or FAQ accordion while the canvas is rendering
- **THEN** the click SHALL pass through to the page element
- **THEN** the canvas SHALL NOT intercept or block the interaction

#### Scenario: Canvas uses full viewport dimensions
- **WHEN** the canvas renders
- **THEN** it SHALL cover exactly the browser viewport width and height
- **THEN** it SHALL NOT extend beyond the viewport or cause scrollbars

### Requirement: Scroll-driven transition uniform
The component SHALL track the page scroll position and compute a normalized transition value `uTransition` ranging from `0.0` (top of page) to `1.0` (bottom of page). The raw scroll ratio SHALL be computed as `scrollY / (scrollHeight - innerHeight)`, clamped to `[0, 1]`, and eased with `easeOutCubic(t) = 1 - (1 - t)^3`. The eased value SHALL be passed to the GPU as a uniform each frame.

#### Scenario: Transition is 0.0 at top of page
- **WHEN** the page scroll position is 0 (visitor has not scrolled)
- **THEN** the `uTransition` uniform SHALL be `0.0`

#### Scenario: Transition is 1.0 at bottom of page
- **WHEN** the page is scrolled to the absolute bottom (`scrollY === scrollHeight - innerHeight`)
- **THEN** the `uTransition` uniform SHALL be `1.0`

#### Scenario: Transition is eased with easeOutCubic
- **WHEN** the raw scroll ratio is `0.5` (halfway)
- **THEN** the eased `uTransition` value SHALL be `1 - (1 - 0.5)^3 = 0.875`
- **THEN** the easing SHALL cause the transition to progress faster in the early scroll range and decelerate toward the bottom

#### Scenario: Scroll listener does not trigger React re-renders
- **WHEN** the visitor scrolls the page
- **THEN** the scroll listener SHALL be registered with `{ passive: true }`
- **THEN** the computed scroll value SHALL be stored in a React ref (not state)
- **THEN** the `useFrame` callback SHALL read the ref each frame to update the uniform
- **THEN** no React component SHALL re-render due to scroll events

#### Scenario: Overscroll is clamped
- **WHEN** the browser reports a `scrollY` value that produces a ratio outside `[0, 1]` (e.g., rubber-band overscroll on iOS Safari)
- **THEN** the raw ratio SHALL be clamped to `[0, 1]` before easing

### Requirement: Particle system with 2,000 GPU-computed particles
The scene SHALL render exactly 2,000 particles using a `THREE.Points` mesh with custom GLSL shaders. All per-particle position, color, and size computations SHALL be performed in the vertex and fragment shaders using uniforms (`uTime`, `uTransition`, `uPointer`, `uPixelRatio`) and per-particle attributes. No per-frame CPU loops over the particle array SHALL occur after initialization.

#### Scenario: 2,000 particles render on initialization
- **WHEN** the Three.js scene initializes
- **THEN** exactly 2,000 point sprites SHALL be visible in the scene

#### Scenario: Per-particle attributes are set once at mount
- **WHEN** the particle geometry is created
- **THEN** per-particle attributes (`aRandom`, `aIndex`, and initial position seeds) SHALL be computed once and uploaded to the GPU
- **THEN** these attributes SHALL NOT be updated on subsequent frames

#### Scenario: No CPU iteration over particles per frame
- **WHEN** `useFrame` executes each animation frame
- **THEN** the callback SHALL only update uniform values (`uTime`, `uTransition`, `uPointer`)
- **THEN** the callback SHALL NOT iterate over particle positions or modify buffer attributes

### Requirement: Entropy state at low scroll (uTransition near 0.0)
When `uTransition` is near `0.0`, particles SHALL appear in a high-entropy scattered state. Each particle's position SHALL be offset from its initial random 3D coordinate by a Perlin-noise displacement that varies over time, producing organic drifting motion. Particle colors SHALL be muted grays with occasional subtle brightness variation. Particle sizes SHALL vary randomly per particle.

#### Scenario: Particles are scattered in 3D volume at scroll top
- **WHEN** `uTransition` is `0.0`
- **THEN** particles SHALL be distributed across a 3D volume (not confined to a plane)
- **THEN** no recognizable geometric shape SHALL be discernible in the particle arrangement

#### Scenario: Particles drift with Perlin-noise jitter
- **WHEN** `uTransition` is `0.0` and time progresses
- **THEN** each particle's position SHALL be displaced by a GLSL Perlin noise function seeded by the particle's initial position and `uTime`
- **THEN** the displacement SHALL produce smooth, organic, non-repeating motion

#### Scenario: Particles display muted gray colors at low scroll
- **WHEN** `uTransition` is below `0.2`
- **THEN** particle colors SHALL be predominantly grayscale with per-particle brightness variation
- **THEN** no strong brand-color saturation SHALL be visible

### Requirement: Convergence state at high scroll (uTransition near 1.0)
When `uTransition` is near `1.0`, particles SHALL converge into a torus (ring) formation. The torus SHALL be centered at the approximate screen position of the CTA section. All particles SHALL display the brand teal color (`#64e1d7`). Particles SHALL exhibit a synchronized breathing pulse (gentle uniform scale oscillation) and slow rotation around the torus axis.

#### Scenario: Particles form a torus at scroll bottom
- **WHEN** `uTransition` is `1.0`
- **THEN** particles SHALL be arranged in a torus (ring with minor radius) formation
- **THEN** each particle's target position on the torus SHALL be computed in the vertex shader from its `aIndex` attribute

#### Scenario: Torus displays brand teal color
- **WHEN** `uTransition` is above `0.8`
- **THEN** all particle colors SHALL converge toward the brand teal color `#64e1d7`

#### Scenario: Converged particles pulse and rotate
- **WHEN** `uTransition` is `1.0` and time progresses
- **THEN** the particle formation SHALL exhibit a synchronized breathing pulse (periodic uniform size oscillation)
- **THEN** the formation SHALL slowly rotate around its central axis

#### Scenario: Transition between states is smooth
- **WHEN** the visitor scrolls from top to bottom continuously
- **THEN** particle positions SHALL interpolate smoothly between the entropy state and the torus formation
- **THEN** particle colors SHALL blend smoothly from gray to teal
- **THEN** no abrupt jumps, flicker, or discontinuities SHALL be visible

### Requirement: Mouse pointer attraction
Particles near the visitor's cursor SHALL be attracted toward the pointer position. The attraction force SHALL be computed in the vertex shader using a `uPointer` vec2 uniform containing the pointer's world-space coordinates.

#### Scenario: Nearby particles gravitate toward cursor
- **WHEN** the visitor moves their mouse over the canvas area
- **THEN** particles within a defined attraction radius SHALL shift toward the pointer position
- **THEN** the attraction strength SHALL decrease with distance from the pointer (strongest at center, zero at radius edge)

#### Scenario: Particles return to their scroll-determined position when pointer moves away
- **WHEN** the visitor moves the cursor away from a group of attracted particles
- **THEN** the particles SHALL smoothly return to the position determined by the current `uTransition` value

#### Scenario: Pointer tracking does not use CPU per-particle loops
- **WHEN** the pointer position updates
- **THEN** only the `uPointer` uniform SHALL be updated (2 floats)
- **THEN** the per-particle distance check and force application SHALL occur in the vertex shader

### Requirement: SSR-safe loading with fallback
The particle scene component SHALL be loaded via `next/dynamic` with `ssr: false` to prevent server-side rendering of WebGL code. A CSS gradient fallback SHALL be displayed while the component loads or if WebGL is unavailable.

#### Scenario: Component loads asynchronously without SSR
- **WHEN** the landing page server-renders
- **THEN** the particle scene component SHALL NOT be included in the server HTML
- **THEN** the component SHALL load on the client via dynamic import

#### Scenario: Gradient fallback displays during load
- **WHEN** the dynamic import is in progress
- **THEN** a dark gradient background (matching `--color-bg` to `#111128`) SHALL be visible in the canvas area
- **THEN** the gradient SHALL be replaced by the particle canvas once the component mounts

#### Scenario: Page content is usable without WebGL
- **WHEN** the browser does not support WebGL
- **THEN** the gradient fallback SHALL remain visible
- **THEN** all page text, links, and buttons SHALL remain fully functional

### Requirement: Performance targets
The particle animation SHALL maintain smooth performance on mid-range hardware without impacting page interactivity.

#### Scenario: Animation runs at 60fps on mid-range hardware
- **WHEN** the particle animation is running with 2,000 particles on a device with integrated GPU (e.g., Intel Iris, Apple M1)
- **THEN** the animation frame rate SHALL remain at or above 55fps during normal scrolling

#### Scenario: Point size is clamped to prevent overdraw
- **WHEN** particles render
- **THEN** `gl_PointSize` SHALL be clamped to a maximum value (e.g., 20–24px) to limit GPU fill-rate overhead from additive blending

#### Scenario: Additive blending with depth write disabled
- **WHEN** the shader material is configured
- **THEN** blending SHALL be set to `THREE.AdditiveBlending`
- **THEN** `depthWrite` SHALL be `false`
- **THEN** the material SHALL be `transparent: true`
