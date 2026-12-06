# Credits and thanks

Craken Studio stands on the shoulders of open-source work. If Craken helps you,
please consider supporting these projects too.

## Inspiration

**React Bits** by David Haz: https://reactbits.dev
A beautiful collection of animated React components. Several Craken motion
presets and effects (blur-in text, shine, gradient text, decrypt, aurora-style
backgrounds) are inspired by the *ideas* React Bits popularised.

Craken does **not** include React Bits code. React Bits is licensed
"MIT + Commons Clause", which does not allow redistributing its components as a
ported bundle. So everything in Craken is written from scratch for its own
vanilla-JS runtime. Please support the author:
https://reactbits.dev/sponsors

**Origin UI** (now coss.com/ui) by coss.com: https://coss.com/origin
MIT licensed. Its form, accordion and navigation patterns inform Craken's
upcoming UI blocks. Any code adapted from it keeps this notice:

> Copyright (c) 2025 coss.com and Origin UI. Released under the MIT License.

## Libraries shipped in exported sites

- **three.js** (MIT), real-time 3D. Its licence is included in every export.

## Fonts

All fonts in the font library are served by Google Fonts under the
SIL Open Font License 1.1, including Inter, Geist, Instrument Serif, Fraunces,
Syne, Bricolage Grotesque, Manrope, DM Sans, Space Grotesk and Playfair Display.

## Starter artwork

The gradient artwork in templates is generated procedurally by Craken itself
(`src/model/art.ts`). It is original and yours to use without attribution.

## Why no GSAP

GSAP's standard licence prohibits use in no-code visual animation builders, so
Craken uses its own MIT motion runtime instead.
