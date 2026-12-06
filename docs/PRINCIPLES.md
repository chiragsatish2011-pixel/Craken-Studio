# Craken Studio — product principles

Craken is for people who have an idea for a website and no wish to learn code to build it. It should also never get in the way of an experienced creator. Every change to the editor is judged against this page.

## The promises

1. **I can start without knowing anything.** Templates, a blank canvas and recent projects come first. Nothing requires technical vocabulary.
2. **I can experiment without being afraid.** Every edit can be undone. Work autosaves. Deleting is recoverable.
3. **I can make something beautiful without code.** Contextual controls describe the result ("Stack horizontally"), not the implementation (`display: flex`).
4. **I can learn as I go.** Help is contextual, dismissible and retrievable. There is no compulsory tutorial.
5. **I can build something complex when I'm ready.** Keyframes, curves, 3D and the command palette are always there, but never in the way.
6. **I own what I create.** Projects export to plain static files and a documented JSON format. No runtime lock-in.
7. **I can publish wherever I want.** Vercel, Netlify, GitHub Pages, a ZIP, or self-hosted. Costs and limits are stated before you commit.

There is no AI dependency. Creating, editing and publishing are manual, visual and deterministic.

## Design rules

These come from established usability heuristics (Nielsen Norman Group), ISO 9241-210 human-centred design and WCAG 2.2. They are inputs, not guarantees: only real users tell us if the interface works.

| Rule | In Craken |
| --- | --- |
| Recognition over recall | Every action is visible somewhere: the dock, the context menu or the command palette (Ctrl+K). Tooltips show shortcuts. |
| Progressive disclosure | The inspector shows controls for the selected element only. Advanced settings live in expandable groups. |
| User control and freedom | Undo/redo across every subsystem; Esc always backs out; panels can be hidden, resized and reset. |
| Error prevention | Destructive actions are disabled when they can't apply. Publishing validates before uploading. |
| Visibility of system status | Save state is always in the top bar. Publishing shows each stage and real errors, naming the affected element. |
| Flexibility and efficiency | Beginners click; experts use shortcuts and the palette. Same actions, one registry (`src/editor/commands.ts`). |
| Accessibility | Keyboard reachable controls, visible focus, labelled controls, resizers operable with arrow keys. Exported sites get semantic HTML, alt text and focus styles. |

## Workspace freedom

The workspace arrangement (panel widths, collapsed panels, minimized UI, theme) is saved per user in the browser, **never inside a project**. Opening someone else's project never rearranges your editor.

## Honesty rules

- A feature is done only when it is usable, persistent, reversible where appropriate, survives export and has been checked in a real browser.
- Never show a placeholder as a working integration (databases, payments, forms backends).
- Automated checks cover measurable things: broken links, missing alt text, contrast, overflow, asset sizes and metadata. They never claim to score art direction or originality.
- Docs and release notes separate what was **verified**, what is a **design hypothesis**, and what is an **implementation decision**. We don't invent user behaviour or success rates.

## Testing with people

Before each major release, run moderated sessions with people who have never built a website, plus designers and motion designers. Give them tasks, not instructions. Examples: make a hero, animate its heading, fix the mobile layout, import an image, publish a preview. Record:

- task completion
- time on task
- errors made and whether they recovered
- help needed
- self-reported confidence

Then fix what they stumbled on and test again.
