# Craken Studio — threat model

Status: living document. Last reviewed 2026-12-06.

This file describes the parts of Craken that **exist in this repository today**,
what an attacker could do to each, and what stops them. Anything that is planned
but not built (desktop shell, plugins, cloud sync, build workers, MCP) is listed
at the end as *requirements*, not as protections we claim to have.

Every "Defence" line below points at code. If you change that code, update this
file in the same commit.

## 1. What we protect

| Asset | Why it matters |
| --- | --- |
| Visitors of a published site | They never chose Craken. A page we export must not run anything the author did not intend. |
| The author's machine | The source engine reads and writes files in a project folder. |
| The author's hosting tokens | A Netlify/Vercel/GitHub token publishes in the author's name. |
| The author's work | Projects live in the browser (IndexedDB) and in exported files. |

## 2. Trust boundaries

```
 project file (.json, template, shared backup)  ── untrusted input
        │
        ▼
 Editor (Vite app, localhost:5173) ── renders canvas, compiles CSS/HTML
        │                    │
        │ export / publish   │ fetch + Bearer token
        ▼                    ▼
 Static site (any host)     Source engine (127.0.0.1:<port>, Node)
                                    │ starts, with consent
                                    ▼
                            Preview runner (127.0.0.1:5800, separate origin)
```

The most important line: **a project file is untrusted.** People share
templates and backups. Every string in one — text, colours, font names, links,
media URLs, page titles — can be hostile.

## 3. Threats and defences

### T1. Script injection through a project file → published site (and editor canvas)

*Attack:* put `red;}</style><script>…</script>` in a colour, `javascript:` in a
link or media source, or `<img onerror>` in text, then get someone to open and
publish the project.

*Defences:*

- Text and attributes are HTML-escaped (`esc`, `textToHTML` in
  `src/export/html.ts`).
- Element tags come from an allow-list (`safeTag`).
- Links: `safeHref` allows only http(s), mailto, tel, `#`, and relative paths.
  It checks the scheme **after removing control characters**, because browsers
  ignore tabs and newlines inside URLs, so `java\nscript:` still runs.
- Image and video sources: `safeSrc` allows http(s), `blob:`, inline
  image/video/audio `data:` URLs, and relative paths; anything else becomes empty.
- CSS values: `cssValue` in `src/export/css.ts` strips `< > { } ; \`, comment
  markers, and `javascript:` / `vbscript:` / `expression(`. The editor canvas
  and the export use the **same** compiler, so one fix covers both.

*Verified by:* `tests/export-security.test.ts`. Each payload there was a working
hole before the guard was added (found 2026-12-06).

*Residual risk:* `cssValue` is a deny-list. It is safe for the value shapes the
editor produces, but a future property that legitimately needs `;` or `{`
would need its own typed serializer, not a looser filter.

### T2. Another website talking to the source engine

*Attack:* a page the author visits sends requests to
`http://127.0.0.1:<engine port>` to read or rewrite their code, or uses DNS
rebinding to look same-origin.

*Defences (`engine/server.ts`):*

- Binds 127.0.0.1 only.
- Rejects any `Host` header except `127.0.0.1:<port>` / `localhost:<port>`
  (blocks DNS rebinding).
- CORS is answered only for the editor origins the engine was started with.
- Every route needs `Authorization: Bearer <token>`. The token is 24 random
  bytes, compared with `timingSafeEqual`.
- Bodies are capped at 256 KB.
- Starting the preview needs an explicit `consent: true` from the UI.
- The engine never runs shell commands; the only process it starts is the
  preview runner.

### T3. Path traversal / symlink escape in the engine

*Attack:* request `../../.ssh/id_rsa` or a symlink that points outside the
project.

*Defence:* `engine/fsutil.ts` resolves the path, then resolves the **real**
path of both the file and the project root and rejects anything whose relative
path leaves the root.

*Residual risk:* files *inside* the project, including `.env`, can be read
through `GET /api/file` by anyone holding the token. That is the same access
the author already has. See R-4 in the risk register.

### T4. The previewed project attacking the editor

*Attack:* the user's own project (or a dependency of it) runs script in the
preview and reaches into the editor.

*Defence:* the preview is served from `127.0.0.1:5800`, a different origin from
the editor, so the same-origin policy keeps it out of the editor's storage and
DOM. The engine token is never given to the preview.

### T5. Hosting-token theft

*Attack:* read the author's deploy token from storage, an export, or the URL.

*Defences:*

- Tokens stay in memory unless the author ticks "remember", and then only in
  `sessionStorage` (cleared when the tab closes) — `PublishDialog.tsx`.
- Tokens are never written into exported files (`src/publish/publish.ts`).
- The engine link's token is moved into `sessionStorage` and stripped from the
  address bar and history (`src/source/engineClient.ts`).

*Residual risk:* any script that runs in the editor origin can read
`sessionStorage`. T1's defences are what keep such a script out.

## 4. Out of scope today

- A hostile **operating system user** on the same machine.
- Supply-chain compromise of npm dependencies. Lockfile review is manual; see
  R-6.
- Denial of service against the local engine (it serves one user).

## 5. Future components — requirements, not protections

These do not exist yet. When one is built, its pull request must meet the list
before it merges, and this file must move it into section 3.

**Desktop shell (Tauri/Electron)**
- No Node integration in renderer windows; context isolation on.
- A narrow, typed IPC allow-list; no generic "run command" or "read any file".
- Content Security Policy on every window; remote content only in sandboxed
  frames.

**Plugins**
- Run in a sandboxed iframe or worker on their own origin, never in the editor
  origin.
- Talk to the editor only through a message API with declared permissions,
  shown to the user before install.
- No access to hosting tokens or the engine token.

**Cloud sync / accounts**
- Projects encrypted in transit; server treats every project as untrusted input
  (same T1 rules on the server side).
- Per-user authorization on every object; no guessable IDs.

**Build / publish workers**
- Each build in a fresh, network-restricted sandbox with CPU, memory and time
  limits.
- User code never shares a process with credentials.

**MCP / AI connectors**
- Tool output is data, never instructions.
- Every write action needs the user's confirmation in the UI.
