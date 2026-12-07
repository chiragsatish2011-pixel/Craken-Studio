# Roadmap: progressive creative freedom

Craken is one environment with five ever-deeper ways to work in it. These are not separate apps and not paywalls.

| Level | Who | Can do |
| --- | --- | --- |
| 1. Beginner | Never built a site | Templates, text, images, buttons, presets, publish |
| 2. Designer | Wants full composition control | Freeform layout, typography, tokens, components, breakpoints |
| 3. Motion creator | Wants control of time | Keyframes, curves, stagger, scroll, sequences |
| 4. Creative professional | Builds experiences | 3D scenes, logic, data, complex interactions |
| 5. Extender | Makes Craken their own | Plugins, component/motion packs, publish adapters |

Status key: **Shipped** means verified in a real browser and survives export. **Partial** means it works but is missing pieces listed. **Planned** means not started.

## 1. Foundation: the workspace

| Feature | Status | Notes |
| --- | --- | --- |
| Project dashboard, templates, open backup | Shipped | |
| Freeform canvas, layers, inspector, undo/redo, autosave | Shipped | IndexedDB, snapshot history |
| Dark / light theme | Shipped | Per user. Graphite chrome with tonal depth, warm paper canvas in both themes, one lime intent colour, blue selection |
| Floating tool dock | Shipped | Tooltips show shortcuts |
| Command palette (Ctrl+K) | Shipped | One registry: `src/editor/commands.ts` |
| Context menu | Shipped | Reads the same registry |
| Collapsible, resizable panels; minimize UI (Ctrl+\\) | Shipped | Saved per user, not per project |
| Marquee selection, smart guides with distances, equal-spacing guides | Planned | Next up |
| Rulers and draggable guides | Shipped | Rulers repaint on theme change |
| Saved workspace presets (Design / Motion / 3D) | Planned | |
| Multi-page artboard overview | Planned | |
| Custom breakpoints (any width) | Planned | Today: desktop, tablet, mobile |
| Version history and recoverable deletion | Planned | Undo covers the session only |

## 2. Creation: components and styling

| Feature | Status | Notes |
| --- | --- | --- |
| Text, image, video, button, shape, frame, 3D nodes | Shipped | |
| Fill, gradient, border, shadow, blur, blend, opacity | Partial | Shadows are one CSS string; needs a layered editor |
| Custom HSB colour picker, eyedropper, document swatches | Planned | |
| Decorative shapes: blob, burst, arch, flower, squiggle, star | Shipped | Generated outlines exported as inline SVG; fill paints the shape; Shuffle cuts a new blob; float at the edges on smaller screens |
| Vector tools: pen, line/arrow, polygon, boolean ops | Planned | Exported as SVG |
| Reusable components, variants, overrides, detach | Shipped | Ctrl+Alt+K / Ctrl+Alt+B; copies follow the main live and keep their own changes; variant switch carries overrides by layer name; nested components; duplicating a main makes a copy |
| Interactive variants (hover / press switches variant on the published site) | Planned | |
| Component properties: text, boolean, instance swap | Planned | Variant properties only today |
| Style kits: restyle a whole site in one step | Shipped | Page settings → Style kit. Colours (inside gradients and shadows too), fonts and corners move by role; hand-picked colours stay. Kits: Ink, Paper, Studio, Product, Agency, Bloom, Meadow, Forest |
| Design tokens with themes | Planned | Style kits are the first step; editable tokens next |
| Copy/paste style, saved styles | Planned | |
| Custom fonts, variable-font axes | Partial | |

## 3. Motion

| Feature | Status | Notes |
| --- | --- | --- |
| Presets, timeline, curve editor, text split + stagger | Shipped | Own MIT runtime, no GSAP |
| Save an animation as a personal preset | Shipped | |
| Multiple independent animations per element | Shipped | |
| Pointer and scroll interactions: tilt, magnetic, depth, look-at, spotlight, lift, press, drag, ripple, scroll depth, scroll skew | Shipped | Same runtime in Preview and export; under reduced motion only press, drag and ripple run |
| Keyframe marquee, copy/paste keys, loop region, speed graph | Planned | |
| Export / import motion presets as files | Planned | |

## 4. 3D, Logic, Data

| Feature | Status | Notes |
| --- | --- | --- |
| three.js scenes, GLB/glTF import | Shipped | |
| Scene hierarchy, material layers, light rigs, cameras | Planned | |
| Trigger → action interactions in the inspector | Partial | Links, motion triggers and pointer/scroll interactions today; no variables, overlays or conditions yet |
| Logic Studio (visual nodes), forms backend, CMS | Planned | Never shown as working until it works |

## 5. Production and ecosystem

| Feature | Status | Notes |
| --- | --- | --- |
| Static export (ZIP), publish to Vercel, Netlify, GitHub Pages | Shipped | Tokens never written into exports |
| Pre-publish audit: Check tab (accessibility, search, links, weight) | Shipped | WCAG 2.2 contrast on flat fills, names, headings, language; titles and descriptions; unsafe, placeholder and dead links; heavy media. One-click fixes where there is one right answer. Advisory: never blocks publishing |
| Audit of the rendered page (text on photos and gradients, focus order, real Core Web Vitals, layout overflow) | Planned | Needs the published page in a browser; not guessed from the document |
| Documented project format + schema migrations | Partial | `version` field and `migrate()` exist; spec not written. Backup before migrating and newer-format refusal are shipped |
| Extension host: manifest, permissions, sandboxed iframe on its own origin | Planned | Plugins act only through the command/ops API |
| Web app updates: release feed, Settings → Updates, safe reload, version history | Shipped | See docs/UPDATES.md. Never reloads during a save, a publish or source work |
| Staged rollout, withdrawn releases, fork app identity, channels | Partial | Rules built and tested; only the Stable channel is published |
| Desktop updater (electron-updater or Tauri updater) | Planned | Waits on the desktop shell proof of concept; never a custom installer |
| Signed extension and Creative Library catalogue (evaluate TUF) | Planned | Needs the extension host first |
| Installer release pipeline: code signing, notarization, clean-VM tests, SBOM | Planned | Comes with the desktop shell |

## 6. Existing projects: visual editing of real source code

Open a project folder you already have, run it locally, click an element, and edit it. Craken writes the smallest possible change back to the original file, and your code stays the source of truth. See "Local Source Engine" in ARCHITECTURE.md.

| Feature | Status | Notes |
| --- | --- | --- |
| Local engine: scan and compatibility report (full / partial / kept as is) | Shipped | `npm run engine -- <folder>`; this computer only, token-guarded |
| Run the project's own Vite dev server after consent; plain-HTML preview | Shipped | Nothing is installed for you; missing dependencies are reported |
| Click an element to find its file and line | Shipped | `data-ck-loc` is added in memory only, never written to disk |
| Edit text and common styles as minimal patches to JSX/TSX and HTML | Shipped | Tailwind classes where the element uses them, inline style otherwise |
| Live apply or Review changes (diffs), undo, history | Shipped | History lives in `.craken/` inside the project and is git-ignored |
| Outside-edit detection, hash conflicts, atomic writes | Shipped | A conflict offers "Keep their version" or "Apply mine on top" |
| Edit CSS rules and CSS Modules (not only inline styles and Tailwind) | Planned | |
| Next.js adapter (App and Pages router) | Partial | Scanned and reported; preview not wired |
| Vue, Svelte, Astro adapters | Planned | Reported as "kept as is" today |
| Move, duplicate, delete and insert elements | Planned | |
| Git: branch, diff and commit from Craken | Planned | |
| Open from a ZIP or Git URL | Planned | Folder only today |
| Desktop shell (Electron or Tauri) with a folder picker | Planned | The engine is built to be embedded unchanged |
| Add Craken motion and 3D to imported projects | Planned | Will use the Craken MIT runtime, not GSAP |
| Import from a URL (visual reference only) | Planned | Will never claim to recover a site's source |

## Studios and where Craken stands

Craken aims to beat Figma, Framer and Spline at *shipping* an expressive website, not to clone each of them. Honest status against that goal:

| Studio | Today | Biggest gaps |
| --- | --- | --- |
| Design | Freeform canvas, frames, text, shapes and decorative shapes, images, effects, breakpoints, components and variants, style kits | Design tokens, vector pen and boolean ops, Figma-grade auto layout |
| Motion | Presets, keyframes, curves, text effects, scroll, interactions | Sequences across elements, keyframe marquee, preset files |
| 3D | three.js primitives and GLB, materials, pointer and scroll behaviours | Scene hierarchy, lights and cameras, states and events |
| Quality | Check tab with one-click fixes | Rendered-page audit (see above) |
| Logic | Links and triggers | Variables, conditions, overlays, forms. Not shown until it works |
| Content | Pages | CMS collections and templates |
| Publish | ZIP, Vercel, Netlify, GitHub Pages under your own account | More adapters |
| Engineering (data, backend, workflows) | Not started | Will connect to services you own (for example your Supabase project or your webhook); Craken does not host them |

**Free and yours.** Everything in Craken runs on your device. Paid services are always yours: you connect your own Vercel, Netlify or GitHub account, and later your own database, form endpoint or API keys. Craken never resells hosting or holds your keys on a server. Engines whose licence forbids embedding (for example n8n's Sustainable Use Licence) are integrated by connecting to your instance, not bundled.

## Graphical, illustration-led sites (research notes and next steps)

Sites in the warm, illustration-led style (cream paper, very large tight display type, flat paper-cut shapes in a few saturated colours, rounded cards, a floating pill nav, no shadows) are built from a small set of tools. Craken now has the core of it: decorative shapes, the Meadow kit and template, sticker cards and restyle. Next, in order:

1. Sticker presets: a shape plus a short label, set at a slight angle, with a press and wiggle state.
2. Shape boolean ops and the pen, so people can cut their own outlines.
3. Pattern fills (dots, stripes, grain) for sections and shapes, exported as CSS.
4. A palette editor on each kit, so the illustration colours can be changed in one place.
5. Hand-drawn underline and circle accents for words in a heading.

Research to do: compare more reference sites through Refero (refero.design) once its MCP connector is set up on this machine. The connector needs the owner's own token and a restart, so it is not configured automatically.

## The component contract (design target)

Every native or third-party component declares:

- id and version
- typed props with defaults
- child slots
- layout support
- responsive behaviour
- animation targets
- events
- accessibility settings
- an export renderer

The inspector is generated from this schema, so built-in and extension components get the same editing experience. Plugins change projects only through the operations in `src/store/ops.ts` and the command registry. They never reach into editor internals.

## Acceptance scenario

Craken is "genuinely flexible" when a non-coder can do all of this in a real browser, without code:

- Build a multi-page portfolio with a different layout on each page.
- Import their own fonts and images.
- Make and detach a component.
- Define tokens.
- Customise a motion preset and write original keyframes.
- Import and adjust a 3D model.
- Build a menu and a form.
- Tune tablet and mobile.
- Save a workspace arrangement.
- Install and then remove an extension without damage.
- Publish, then open the export with Craken closed.
