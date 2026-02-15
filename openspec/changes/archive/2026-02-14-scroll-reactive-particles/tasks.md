## 1. Test Setup and Utility Tests

- [x] 1.1 Create `landing_page/app/components/easeOutCubic.ts` exporting the pure easing function `easeOutCubic(t: number): number` returning `1 - (1 - t) ** 3`, and a `clamp(value: number, min: number, max: number): number` helper
- [x] 1.2 Create `landing_page/app/components/easeOutCubic.test.ts` — test `easeOutCubic`: returns 0 at t=0, 1 at t=1, 0.875 at t=0.5, monotonically increasing. Test `clamp`: clamps below min, above max, passes through within range
- [x] 1.3 Run `bun test` and verify utility tests pass

## 2. Scroll Tracking Hook

- [x] 2.1 Create `landing_page/app/components/useScrollTransition.test.ts` — test the hook: returns a React ref, initial value is 0, updates on scroll events, applies easeOutCubic, clamps to [0, 1], cleans up scroll listener on unmount
- [x] 2.2 Create `landing_page/app/components/useScrollTransition.ts` — custom hook that attaches a passive scroll listener, computes `scrollY / (scrollHeight - innerHeight)`, clamps to [0, 1], applies `easeOutCubic`, stores result in a `useRef<number>`. Returns the ref. Cleans up listener on unmount
- [x] 2.3 Run `bun test` and verify scroll hook tests pass

## 3. Particle Attribute Initialization

- [x] 3.1 Create `landing_page/app/components/particleAttributes.test.ts` — test `buildParticleAttributes(count)`: returns object with `positions` (Float32Array of length count*3), `randoms` (Float32Array of length count), `indices` (Float32Array of length count with values 0..count-1). Verify positions are within expected 3D volume bounds, randoms are in [0, 1], indices are sequential
- [x] 3.2 Create `landing_page/app/components/particleAttributes.ts` — export `buildParticleAttributes(count: number)` that generates per-particle attributes: random 3D positions in a spherical volume (radius ~2–4 units), a random [0,1] float per particle, and a sequential index. Returns typed arrays for `aPosition`, `aRandom`, `aIndex`
- [x] 3.3 Run `bun test` and verify attribute tests pass

## 4. GLSL Shaders

- [x] 4.1 Create `landing_page/app/components/shaders/vertexShader.glsl.ts` — export vertex shader as a template literal string. Uniforms: `uTime` (float), `uTransition` (float), `uPointer` (vec2), `uPixelRatio` (float). Attributes: `aRandom` (float), `aIndex` (float). Include inline Ashima snoise3D Perlin noise function. Compute: entropy position (initial position + noise displacement scaled by `1.0 - uTransition`), torus target position (from `aIndex`, major radius ~1.8, minor radius ~0.3), final position as `mix(entropyPos, torusPos, uTransition)`. Apply pointer attraction via `uPointer` with smoothstep falloff. Output: `vTransition` varying for fragment shader, `gl_PointSize` clamped to max 24px with pixel ratio scaling
- [x] 4.2 Create `landing_page/app/components/shaders/fragmentShader.glsl.ts` — export fragment shader as a template literal string. Inputs: `vTransition` varying, `uTransition` uniform. Compute per-particle color as `mix(grayColor, tealColor, uTransition)` where gray varies per fragment using `vRandom` and teal is `vec3(0.392, 0.882, 0.843)` (#64e1d7). Apply circular point sprite mask with `discard` at `d > 0.5`, core + glow alpha, and breathing pulse size modulation at high `uTransition`
- [x] 4.3 Create `landing_page/app/components/shaders/vertexShader.test.ts` — test that the exported vertex shader string contains required uniforms (`uTime`, `uTransition`, `uPointer`, `uPixelRatio`), attributes (`aRandom`, `aIndex`), the `snoise` function, `gl_PointSize` assignment with clamp, and `gl_Position` assignment
- [x] 4.4 Create `landing_page/app/components/shaders/fragmentShader.test.ts` — test that the exported fragment shader string contains `discard`, `gl_FragColor`, the teal color vector, and `mix` for color interpolation
- [x] 4.5 Run `bun test` and verify shader tests pass

## 5. Canvas Layout Changes

- [x] 5.1 Update `landing_page/app/components/HeroScene.module.css` — change `.canvasContainer` from `position: absolute; inset: 0` to `position: fixed; inset: 0; z-index: 0; pointer-events: none`. Remove `overflow: hidden`
- [x] 5.2 Update `landing_page/app/components/HeroSceneLoader.tsx` — change the wrapper div from `position: absolute; inset: 0; zIndex: 0` to `position: fixed; inset: 0; zIndex: 0; pointerEvents: 'none'` so the gradient fallback also covers the full viewport
- [x] 5.3 Update `landing_page/app/page.tsx` — move `<HeroSceneLoader />` out of the `<section className={styles.hero}>` to be a direct child of the fragment (`<>`), positioned before all sections. Add `className={styles.contentLayer}` wrapper or `position: relative; z-index: 1` to the hero section and all subsequent sections so content layers above the fixed canvas
- [x] 5.4 Update `landing_page/app/page.module.css` — remove `overflow: hidden` from `.hero` (canvas is now fixed, not inside hero). Add `position: relative; z-index: 1` to `.hero` to layer above the canvas. Ensure existing hero content styling (headline, subtitle, CTA) is preserved

## 6. HeroScene Component Rewrite

- [x] 6.1 Rewrite `landing_page/app/components/HeroScene.tsx` — replace entire ParticleField and HeroScene implementation. New ParticleField: use `useMemo` to call `buildParticleAttributes(2000)` once, create `THREE.ShaderMaterial` with uniforms (`uTime`, `uTransition`, `uPointer`, `uPixelRatio`) and imported vertex/fragment shaders, set `transparent: true`, `blending: THREE.AdditiveBlending`, `depthWrite: false`. Use `useScrollTransition()` hook for scroll ref. In `useFrame`: update `uTime`, read scroll ref into `uTransition`, compute pointer world-space coords from R3F `pointer` + `viewport` and set `uPointer`. Render `<points>` with `<bufferGeometry>` containing `position`, `aRandom`, `aIndex` buffer attributes. Remove all old code: `sampleRoundedRect`, `buildFaviconTargets`, timer-based phase logic, CPU-side particle loop, drift seeds
- [x] 6.2 Verify the component exports a default `HeroScene` function that renders a `<div className={styles.canvasContainer}>` wrapping a `<Canvas>` with camera, `gl: { alpha: true, antialias: true }`, `dpr: [1, 2]`, and `onCreated` setting clear color to transparent

## 7. Build Verification

- [x] 7.1 Run `bun test` in project root and verify all new tests pass (easeOutCubic, useScrollTransition, particleAttributes, shader string tests)
- [x] 7.2 Run `bun run build` in `landing_page/` and verify static export succeeds with no SSR errors
- [x] 7.3 Run `bun run build` in project root and verify extension build is not affected

## 8. Visual and Interaction Verification

- [x] 8.1 Launch `bun run dev` in `landing_page/` and verify: canvas is visible as full-viewport fixed background behind all sections, particles are scattered at scroll top with organic noise drift, particles converge into torus at scroll bottom with teal color, color transitions smoothly from gray to teal during scroll, no abrupt jumps or flicker during continuous scrolling
- [x] 8.2 Verify mouse interaction: moving cursor over canvas area causes nearby particles to gravitate toward pointer, particles return to scroll-determined positions when cursor moves away
- [x] 8.3 Verify page interactivity: all CTA buttons, navigation links, and footer links remain clickable with the fixed canvas behind them
- [x] 8.4 Verify gradient fallback: the dark gradient (`#0a0a0f` to `#111128`) is visible during canvas load and all text/buttons remain functional if WebGL is disabled
