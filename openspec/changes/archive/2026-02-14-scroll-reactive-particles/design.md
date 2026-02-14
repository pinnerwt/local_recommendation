## Context

The landing page currently has a 300-particle Three.js animation confined to the hero section (`position: absolute` inside a `min-height: 100vh` hero `<section>`). It runs on a CPU-side `useFrame` loop that lerps particle positions between random drift positions and favicon-shape targets on a fixed 8-second timer. The animation stops being visible as soon as the user scrolls past the hero.

The goal is to replace this with a 2,000-particle system that spans the full page as a fixed background, driven entirely by scroll position rather than time. At scroll 0 particles are scattered with noise-based jitter; at scroll 1 they converge into a torus behind the CTA button — reinforcing the "chaos → focus" narrative.

### Constraints
- No new npm dependencies (Three.js, R3F, Drei already installed)
- All per-particle math in GLSL (GPU) — no CPU loops over 2,000 particles per frame
- Scroll listener must be `passive: true`, updating a ref (zero React re-renders)
- SSR-safe: keep `ssr: false` dynamic import
- Must not interfere with page interactivity (pointer-events pass through except for mouse-attract)

## Goals / Non-Goals

**Goals:**
- Full-viewport fixed canvas behind all page content, visible from hero through CTA
- Scroll-driven transition: entropy at top → convergence at bottom
- Position, color, size, and motion all interpolate based on eased scroll percentage
- Perlin-noise jitter at low scroll, synchronized breathing pulse at high scroll
- Mouse/pointer attraction preserved
- Smooth 60fps on mid-range hardware (2,000 points + custom shaders)

**Non-Goals:**
- Mobile touch gestures beyond standard scroll (no pinch/swipe particle interaction)
- Audio reactivity
- Dynamically adjusting particle count based on device capability (future optimization)
- Any changes to page content, typography, or section layout

## Decisions

### 1. Move all per-particle computation to the vertex shader

**Choice:** Compute position, color, and size entirely in GLSL using uniforms (`uTime`, `uTransition`, `uPointer`) and per-particle attributes (`aRandom`, `aIndex`).

**Alternatives considered:**
- *CPU-side useFrame loop (current approach)*: Works for 300 particles but will drop frames at 2,000 because every frame iterates a Float32Array on the main thread and marks `needsUpdate = true`, triggering a full buffer upload.
- *Compute shader / GPGPU*: Overkill for this effect; requires WebGL2 transform feedback or a ping-pong FBO setup, adding complexity for a visual that doesn't need inter-particle communication.

**Rationale:** Vertex shader is the sweet spot — each particle is independent, the GPU parallelizes trivially, and we avoid the CPU→GPU buffer copy every frame. The only buffer uploads are the initial attributes (once) and three uniforms per frame (cheap).

### 2. Implement Perlin noise as a GLSL function

**Choice:** Embed a classic 3D Perlin noise function directly in the vertex shader (Ashima's `snoise` is ~40 lines of GLSL, MIT-licensed).

**Alternatives considered:**
- *Pre-baked noise texture*: Adds a texture fetch per particle. For 3D noise-based displacement this would require a 3D texture (WebGL2 only) or multiple 2D slices.
- *Simplex noise npm package + CPU*: Defeats the GPU-only goal.

**Rationale:** Inline GLSL noise is zero-dependency, runs per-vertex on the GPU, and gives smooth organic motion. The ALU cost of `snoise` for 2,000 vertices is negligible on any GPU from the last decade.

### 3. Scroll tracking via passive listener + React ref

**Choice:** Attach a `scroll` event listener with `{ passive: true }` in a `useEffect`. Compute `scrollY / (scrollHeight - innerHeight)`, apply `easeOutCubic`, and store in a `useRef`. A `useFrame` callback reads the ref each frame and uploads it as `uTransition`.

**Alternatives considered:**
- *Intersection Observer*: Only gives binary in/out-of-viewport signals, not a continuous 0–1 value.
- *Scroll-driven CSS animation timeline*: Not accessible from WebGL uniforms.
- *React state (useState)*: Would re-render the component tree on every scroll event — unacceptable.
- *ResizeObserver + requestAnimationFrame throttle*: Unnecessary since `useFrame` already runs at display refresh rate; we just need the latest scroll value.

**Rationale:** Passive scroll listener is the lightest way to get continuous scroll position. Storing in a ref means zero React re-renders. The `useFrame` loop (already running for the animation) reads the ref — no extra rAF needed.

### 4. Canvas positioning: `position: fixed` full-viewport

**Choice:** Move the canvas container from inside the hero `<section>` to a sibling of all sections in `page.tsx`, styled with `position: fixed; inset: 0; z-index: 0`. Page content sections get `position: relative; z-index: 1` so they layer above the particles.

**Alternatives considered:**
- *Keep canvas in hero, increase height to match page*: The canvas would scroll with the page, requiring scroll-offset correction in the shader. Also, a very tall canvas wastes fill rate on off-screen pixels.
- *Multiple canvas instances per section*: Would break the continuous particle system and waste GPU contexts.

**Rationale:** A fixed canvas stays in the viewport at all times, is exactly viewport-sized (optimal fill rate), and the particles appear to live behind the scrolling content — which is the desired visual effect.

### 5. Convergence target: torus formation

**Choice:** At `uTransition = 1.0`, particles converge into a torus (ring) centered at the CTA button's approximate screen position. The torus is computed in the vertex shader: each particle's `aIndex` maps to an angle on the major radius, with minor-radius offset from a second hash.

**Alternatives considered:**
- *Circle (flat ring)*: Less visual depth — looks like a 2D ring from the default camera angle.
- *Sphere*: Doesn't frame the CTA button well; a ring shape naturally draws the eye to the center.
- *Favicon shape (current)*: The rounded-rect coalescence doesn't align with the "focus on CTA" narrative at the bottom of the page.

**Rationale:** A torus has depth when viewed at a slight angle, creates a natural focal point at its center (where the CTA lives), and is trivial to compute in GLSL with just sin/cos.

### 6. Color transition strategy

**Choice:** Interpolate per-particle color in the fragment shader. At `uTransition = 0.0`, particles have a grayscale base (randomized per particle via `aRandom`) with occasional subtle color pops. At `uTransition = 1.0`, all particles converge to brand teal `#64e1d7`. The mix uses `mix(grayColor, tealColor, uTransition)`.

**Alternatives considered:**
- *Uniform color at all scroll levels*: Loses the visual storytelling of "chaos → brand".
- *Multi-color palette*: More complex, and the landing page design is already monochromatic (dark bg + teal accent). Adding more colors would clash.

**Rationale:** Gray-to-teal is the simplest transition that tells the convergence story while staying on-brand.

### 7. Mouse interaction: pointer uniform in vertex shader

**Choice:** Convert `pointer.x/y` from R3F's normalized device coordinates to world-space coordinates. Pass as `uPointer` vec2 uniform. In the vertex shader, compute distance from each particle's current position to `uPointer` and apply a radial attraction force (scaled by `1.0 - smoothstep(0.0, attractRadius, dist)`).

**Alternatives considered:**
- *CPU-side per-particle distance check (current approach)*: Iterates 2,000 particles on CPU — exactly what we're moving away from.
- *Raycaster hit test*: Overkill for a simple radial force; raycast is for mesh intersection.

**Rationale:** GPU-side distance check is O(1) per vertex in parallel. The pointer uniform is 2 floats — negligible upload cost.

## Risks / Trade-offs

**[Fill rate with 2,000 additive-blended points]** → Additive blending with large point sizes can cause GPU overdraw on low-end integrated GPUs. Mitigation: clamp `gl_PointSize` to a maximum (e.g., 20px), and keep point sprites small. The fragment shader's `discard` on `d > 0.5` helps.

**[Scroll jank on low-end devices]** → The passive scroll listener itself is jank-free, but if the GPU can't maintain 60fps the eased transition will appear steppy. Mitigation: the easing function smooths discrete scroll jumps, and the vertex shader is lightweight (noise + lerp). If needed in the future, particle count can be reduced via a uniform without changing the shader.

**[Mobile scroll mechanics]** → On iOS Safari, `scrollHeight` can be unreliable during rubber-band overscroll. Mitigation: clamp the computed ratio to `[0, 1]` before easing.

**[Canvas pointer-events vs page interaction]** → A fixed full-viewport canvas with `pointer-events: auto` would block all clicks on page content. Mitigation: set `pointer-events: none` on the canvas container CSS. For mouse-attract, use R3F's internal `pointer` tracking (which works via the canvas's own event handlers during the brief interaction) or track mouse position on `document` level and pass via ref.

**[Static export compatibility]** → `window.scrollY` and `document.body.scrollHeight` are client-only APIs. The `ssr: false` dynamic import already ensures the component only mounts on the client, so this is safe.
