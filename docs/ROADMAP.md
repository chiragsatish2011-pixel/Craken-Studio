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
| Dark / light theme | Shipped | Per user |
| Floating tool dock | Shipped | Tooltips show shortcuts |
| Command palette (Ctrl+K) | Shipped | One registry: `src/editor/commands.ts` |
| Context menu | Shipped | Reads the same registry |
| Collapsible, resizable panels; minimize UI (Ctrl+\\) | Shipped | Saved per user, not per project |
| Marquee selection, smart guides with distances, equal-spacing guides | Planned | Next up |
| Rulers and draggable guides | Planned | |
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
| Vector tools: pen, line/arrow, polygon, star | Planned | Exported as SVG |
| Reusable components, variants, overrides, detach | Planned | Needs the component contract below |
| Design tokens with themes | Planned | |
| Copy/paste style, saved styles | Planned | |
| Custom fonts, variable-font axes | Partial | |

## 3. Motion

| Feature | Status | Notes |
| --- | --- | --- |
| Presets, timeline, curve editor, text split + stagger | Shipped | Own MIT runtime, no GSAP |
| Save an animation as a personal preset | Shipped | |
| Multiple independent animations per element | Shipped | |
| Keyframe marquee, copy/paste keys, loop region, speed graph | Planned | |
| Export / import motion presets as files | Planned | |

## 4. 3D, Logic, Data

| Feature | Status | Notes |
| --- | --- | --- |
| three.js scenes, GLB/glTF import | Shipped | |
| Scene hierarchy, material layers, light rigs, cameras | Planned | |
| Trigger → action interactions in the inspector | Partial | Links and motion triggers today |
| Logic Studio (visual nodes), forms backend, CMS | Planned | Never shown as working until it works |

## 5. Production and ecosystem

| Feature | Status | Notes |
| --- | --- | --- |
| Static export (ZIP), publish to Vercel, Netlify, GitHub Pages | Shipped | Tokens never written into exports |
| Pre-publish audit (links, alt text, contrast, overflow, sizes) | Planned | Blocking vs advisory issues kept separate |
| Documented project format + schema migrations | Partial | `version` field and `migrate()` exist; spec not written |
| Extension host: manifest, permissions, sandboxed iframe on its own origin | Planned | Plugins act only through the command/ops API |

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
