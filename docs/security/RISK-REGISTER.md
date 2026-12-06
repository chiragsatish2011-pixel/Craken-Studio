# Craken Studio — risk register

Last reviewed 2026-12-06. See [THREAT-MODEL.md](THREAT-MODEL.md) for context.

**Status key**
- **Fixed** — it was a real hole, it is closed, and a test pins it.
- **Mitigated** — defences exist in the code; some risk remains.
- **Accepted** — known, low enough to live with for now; the reason is given.
- **Open** — needs work.

| ID | Risk | Likelihood | Impact | Status | Evidence / next step |
| --- | --- | --- | --- | --- | --- |
| R-1 | CSS value in a project file breaks out of `<style>` and runs script (export **and** editor canvas) | High (any shared project) | High | **Fixed** 2026-12-06 | `cssValue` in `src/export/css.ts`; `tests/export-security.test.ts` |
| R-2 | `javascript:` link survives through control characters (`java\nscript:`) | Medium | High | **Fixed** 2026-12-06 | `safeHref` strips control characters before checking the scheme; test covers `\n`, `\t`, `\u0001` |
| R-3 | `javascript:` / `data:text/html` as an image or video source | Medium | High | **Fixed** 2026-12-06 | `safeSrc` in `src/export/html.ts`; test |
| R-4 | Engine `GET /api/file` can read any file in the project, including `.env` | Low (needs the token) | Medium | **Accepted** | The token holder is the author, who can already read the folder. Revisit if the engine is ever exposed beyond localhost or shared with plugins: then deny dotfiles by default. |
| R-5 | `cssValue` is a deny-list; a new CSS property might need characters it strips, and someone loosens it | Low | High | **Mitigated** | Rule: add a typed serializer for such a property; never relax `cssValue`. Tests pin both bad and legitimate values. |
| R-6 | Compromised npm dependency | Low | High | **Open** | Add `npm audit` and lockfile review to CI. |
| R-7 | Script in the editor origin reads a remembered deploy token from `sessionStorage` | Low (requires R-1-class bug) | High | **Mitigated** | Memory-only by default; R-1–R-3 fixed. Next: a strict CSP on the editor page. |
| R-8 | Preview of the user's project reaches into the editor | Low | Medium | **Mitigated** | Separate origin `127.0.0.1:5800`; token never handed to the preview. |
| R-9 | Website on the internet drives the local engine (CSRF / DNS rebinding) | Low | High | **Mitigated** | Host check, origin allow-list, bearer token, 127.0.0.1 bind (`engine/server.ts`). |
| R-10 | Engine path traversal / symlink escape | Low | High | **Mitigated** | Realpath containment in `engine/fsutil.ts`. |

## How to add an entry

1. Describe the attack in one sentence, from the attacker's side.
2. Say how you know: a test, a reproduction, or "hypothetical".
3. Do not mark anything **Fixed** without a test that failed before the fix.
