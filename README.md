# Craken Studio

A free, open-source studio for designing expressive websites by hand: lay out a page like a poster, animate it on a keyframe timeline, add real-time 3D, and publish it to Vercel, Netlify, GitHub Pages or your own domain in one click. No code, no account, no AI credits.

```
npm install
npm run dev
```

## What you can do

- **Design on a canvas.** Frames, text, images, video, buttons, shapes and 3D scenes. Move, resize, rotate, snap to edges and centres, group, reorder layers, and switch frames to auto layout (flexbox) when content should flow.
- **Design for every screen.** Desktop, tablet and mobile breakpoints. Edits on a smaller breakpoint become overrides that cascade, and **Auto-arrange** re-flows a page into a single column as a starting point.
- **Animate with real keyframes.** Pick an effect from the Motion library (text reveals, entrances, exits, hover, scroll, loops) and it becomes ordinary keyframe tracks you can retime, re-ease and extend on the timeline. You can trigger on load, scroll into view, hover, click, or scrub with scroll. Speed, delay, repeat, direction and a curve editor for cubic-bezier and spring easing are all built in.
- **Add 3D without a 3D tool.** Lit procedural objects or your own `.glb` model, with material, light and camera controls and motion behaviours (spin, float, follow the pointer, rotate on scroll, orbit).
- **Publish.** Download a static site as a zip, or deploy straight from the browser to Vercel, Netlify or GitHub Pages with a token you create. A custom domain gets a `CNAME`, canonical URLs and a sitemap.
- **Edit a site you already have.** Run `npm run engine -- "C:\path\to\project"`, open the link it prints, and click any element of your running site to edit its text and styles. Craken writes small changes straight into your own source files, with review, undo and conflict checks. Vite + React and plain HTML projects are fully supported today.
- **Learn as you go.** The Learn tab walks through a first site step by step, with notes on the craft.

## How it works

Craken is a static single-page app. Projects you create live in your browser (IndexedDB) and nothing is sent anywhere until you publish. Existing projects stay in their own folder, and the local engine edits them in place. Publishing talks directly to the host's API from your browser; Craken has no server, so it never sees your token or your site.

The exported site is plain HTML and CSS, plus a small motion runtime (~11 KB) only on pages that animate and three.js only on pages with 3D. Motion respects `prefers-reduced-motion`, split text stays readable to screen readers, and content stays visible when JavaScript is off.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the document model, the motion engine and the export pipeline, [docs/PRINCIPLES.md](docs/PRINCIPLES.md) for the product principles every change is judged against, [docs/ROADMAP.md](docs/ROADMAP.md) for what is shipped and what is next, and [docs/UPDATES.md](docs/UPDATES.md) for how Craken updates itself without touching your projects. Open-source work we build on, and how to sponsor it, is in [docs/CREDITS.md](docs/CREDITS.md).

## Scripts

| Command           | What it does                         |
| ----------------- | ------------------------------------ |
| `npm run dev`     | Start the editor at localhost:5173   |
| `npm run engine -- <folder>` | Open an existing project for visual editing (this computer only) |
| `npm test`        | Run the unit tests (Vitest)          |
| `npm run build`   | Typecheck and build to `dist/`       |
| `npm run lint`    | Lint with oxlint                     |

`dist/` is a static site. Host it anywhere; `vercel.json` adds security headers on Vercel.

## Licences and provenance

Craken Studio is MIT licensed. Every motion preset is a Craken original, recorded with its provenance and licence in the project file. Third-party code bundled into exported sites (three.js, MIT) is listed in each export's `THIRD_PARTY_NOTICES.txt`.

What Craken deliberately does not include:

- **GSAP.** Its licence forbids use in tools that let people build sites without code, so Craken has its own MIT motion engine.
- **React Bits.** Its Commons Clause licence is not compatible with an MIT app.
- **Scraped marketplace content** such as LottieFiles animations. Reference sites inform taste only; nothing is copied from them.

## Contributing

Issues and pull requests are welcome. Please run `npm test` and `npm run build` before opening a pull request, and keep new presets original.
