# Architecture

Craken Studio has five foundations: the canvas, the contextual inspector, a native motion engine, the preset library, and the publishing pipeline. They all read and write one document model.

## Document model (`src/model`)

A `Project` holds pages, a flat `nodes` map, assets (as data URLs), saved presets and site settings. Each page has a root node; nodes form a tree through `parent` and `children` ids.

- **Node types:** frame, text, image, button, shape, scene3d, video.
- **Style:** the desktop style is the base. `overrides.tablet` and `overrides.mobile` hold only what changes, and resolve in cascade: desktop → tablet → mobile (`resolveStyle`).
- **Animations** live on the node as `animations[]`. Each one is keyframe tracks plus timing, a trigger and, if it came from a preset, the preset id, its parameters and a provenance record.
- `migrate()` validates and fills defaults for every project that is loaded or imported.

## State (`src/store`)

`useProject` (zustand + immer) holds the document with snapshot undo/redo. Because immer shares structure, each snapshot costs only what changed.

- `commit(label, recipe)` makes one undo step.
- Continuous gestures (drag, scrub, colour picking) use `begin` → `preview` … → `end`, so a whole gesture is one undo step.
- Saving to IndexedDB is debounced to 600 ms and flushed when the tab is hidden or closed.

`useUI` holds editor-only state: selection, tool, breakpoint, zoom, the timeline playhead, and which dialog is open.

## One renderer, two outputs (`src/export`)

The editor and the exported site use the same code, so what you design is what ships.

- `elementSpec()` decides a node's tag and attributes for both the React canvas (`NodeView`) and the HTML exporter.
- `compileBreakpointCSS()` produces the editor's CSS for one breakpoint, with no media queries. `compileSiteCSS()` produces the site CSS: the desktop base, plus `@media` blocks that hold only the declarations that change.
- Free-positioned children use percentages horizontally and pixels vertically. A full-width frame wraps its children in a `.ck-inner` box capped at 1440 px, and stack frames compile to flexbox.

## Motion engine (`src/motion`, `src/runtime`)

### Why not GSAP

GSAP's standard licence forbids use in tools that let users build sites visually without code. Craken is exactly that tool, so it has its own MIT engine. That also guarantees the editor preview and the export run the same code.

### Evaluation

`evaluate.ts` is pure and has no DOM:

- Keyframe times are normalised offsets from 0 to 1 within one iteration. Each keyframe can carry its own easing for the segment that arrives at it.
- **Timing:** `duration` is one iteration; `speed` scales the whole clock, delay included. `repeat` (-1 means forever) and `direction` (normal, reverse, alternate) work as in CSS.
- **Easing:** cubic-bezier, spring (simulated until it settles) and steps.
- **Composition:** several animations on one node add their offsets and multiply scale and opacity.
- **Output:** only `translate`, `rotate`, `scale`, `opacity`, `filter: blur`, `clip-path: inset` and `letter-spacing`, plus `transform` for rotateX/Y and skew. These are the compositor-friendly properties.

### Runtime

`CrakenRuntime` has two modes:

- **live** (exported sites): triggers on load, in view (IntersectionObserver), hover, click, and scroll (with optional scrub).
- **controlled** (editor timeline): `seek(t)` renders any frame exactly.

### Rendering details

- **Split text** wraps words or characters in spans and keeps an `sr-only` copy, so screen readers hear the sentence once.
- **Pre-hide without a flash:** exported pages add `ck-js` to `<html>`, and CSS hides an element's entrance start state only under `html.ck-js:not(.ck-ready)`. The runtime adds `ck-ready` before it reads base styles, and without JavaScript nothing is hidden.
- **Reduced motion:** with `prefers-reduced-motion`, everything jumps to its end state.

## 3D (`src/runtime/scene3d.ts`)

The 3D module uses three.js:

- `RoomEnvironment` lighting through PMREM, so materials look right without any HDR files.
- `GLTFLoader` loads user models; `OrbitControls` are used in the editor.
- Behaviours (spin, float, pointer follow, scroll rotate, orbit) pause offscreen and respect reduced motion.

## Export and publishing

At build time, a Vite plugin (`virtual:craken-export-assets`) compiles the runtime and the 3D module to strings and reads the three.js files from `node_modules`. The editor loads that bundle only when you preview, export or publish.

`exportSite()` writes the following:

| File | When |
| --- | --- |
| `index.html`, `<slug>/index.html` | Always; CSS is inlined per page and paths are relative |
| `assets/craken.js` | Only if some page animates |
| `assets/craken-scene.js` and three.js, wired with an import map | Only if some page has 3D |
| `404.html`, `robots.txt` | Always |
| `sitemap.xml`, `CNAME` | Only with a custom domain |
| `THIRD_PARTY_NOTICES.txt` | Always |

`publish.ts` deploys from the browser. All three APIs allow CORS, so no backend is needed, and tokens never leave the browser.

| Host | How |
| --- | --- |
| Vercel | `POST /v13/deployments` with the files inline |
| Netlify | Creates a site, then uploads a zip |
| GitHub Pages | Git data API (blobs → tree → commit → ref), then enables Pages |

`preview.ts` opens the exported site from blob URLs and rewrites relative imports so three.js resolves.

## Provenance policy

Every preset records where it came from (`provenance`: source, author, licence, URL). Built-in presets are Craken originals under MIT. The project does not bundle React Bits (Commons Clause) or GSAP, and does not scrape the LottieFiles marketplace or other catalogues. Reference sites inform taste, never code or assets.

## Tests (`tests/`)

The tests cover:

- Keyframe evaluation, easing, time scaling, repeat and direction.
- Breakpoint cascade and the style compiler.
- HTML escaping and link sanitising.
- Motion JSON that cannot break out of its script tag.
- Conditional three.js output, relative sub-page paths and custom-domain files.
- Runtime split, seek, reduced motion and cleanup.
- Migration.
