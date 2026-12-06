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

## Local Source Engine (`engine/`, `src/source`)

Craken can open a project that already exists, show it running, and edit it visually. The user's files stay the source of truth: every edit becomes the smallest possible patch to the original file.

A browser cannot read a folder or run a dev server, so a small Node process does that work: `npm run engine -- <folder>`. It runs straight from TypeScript through Node's type stripping, so the engine has no build step. It prints a link that opens the editor at `#/source`.

### Pipeline

1. **Scan** (`scan.ts`). Detects the framework, package manager and styling. It parses every JSX/TSX file once with `rolldown/parseAst` to find components, where they are used, and routes. It produces the compatibility report: full (Vite + React, plain HTML), partial (Next.js, other React setups), or kept as is.
2. **Preview** (`runner.ts`, `static.ts`). The preview runs only after the user consents, because it executes the project's code. For Vite projects, a child process loads the project's own Vite with a Craken plugin. Plain HTML is served on its own loopback origin. The child process gets a minimal environment and never the session token.
3. **Instrument** (`jsx/instrument.ts`, `html.ts`). At serve time only, host elements get `data-ck-loc="file:line:col"` and the page gets the inspector bridge (`inspector.ts`). Nothing is written to disk.
4. **Select**. The bridge draws its own outlines inside the page and talks to the editor through `postMessage`, only with the editor origins the engine was started with. After a hot reload it finds the element again by its source location. It ignores changes to its own overlays and batches redraws once per animation frame. Without that, each redraw would trigger another and the page would freeze.
5. **Patch** (`jsx/patch.ts`, `tailwind.ts`, `html.ts`). JSX edits use `magic-string`; HTML edits use `parse5` source locations. Text keeps its surrounding whitespace. Styles become Tailwind utilities when the element already uses Tailwind, one per conflict group, with arbitrary values when there is no matching token. Otherwise they become inline styles. Every result is re-parsed before it is written.
6. **Write** (`engine.ts`). Each edit carries the file hash the editor last saw. A mismatch returns a 409 conflict, never a silent overwrite. Writes are atomic (temp file, then rename) and run one at a time. Each revision is kept so it can be undone, and undo refuses if the file has changed since.

### Security

- The engine binds to `127.0.0.1` and checks the `Host` header (against DNS rebinding).
- Only the configured editor origins are allowed.
- Every request needs a random bearer token, compared in constant time.
- Request bodies are capped at 256 KB.
- Every path is resolved inside the project root: no traversal, no symlink escapes, no `node_modules`.
- The editor removes the token from the address bar as soon as it reads it.

### Desktop later

The engine is a plain library (`startEngineServer`) with a CLI wrapper. A desktop shell (Electron or Tauri) can embed it unchanged and replace the pasted link with a folder picker.

### Motion in imported projects

Motion in imported projects will use the Craken MIT runtime. GSAP's licence does not allow use inside no-code tools, so Craken does not bundle it (see "Why not GSAP").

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
- Source engine (`source-engine.test.ts`):
  - JSX and HTML instrumentation and patching.
  - Tailwind conflict groups.
  - Project scan and path safety.
  - Server auth, origin and host checks.
  - Edit, undo and conflicts.
- The inspector bridge, run in jsdom (`inspector-bridge.test.ts`).
