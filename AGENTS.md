<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## About this project

Read `docs/ARCHITECTURE.md` before changing sync, the store or the calculations.

- `src/core` stays free of React, the DOM and the network. Put calculations there, with a unit test.
- Screens never fetch personal data. They read `useData()` and write through `store.put`, `store.remove` or the helpers in `src/client/actions.ts`.
- Every API route calls `requireUser`, and `requireSameOrigin` if it changes something.
- Never lower the calorie floors, the adults-only check or the underweight check.
- Interface text is plain and short, in sentence case. No emoji, no exclamation marks, no gradients, no card grids. Marigold is only for the one next action.
- Both themes and widths from 320px up have to work. Use `@container` for columns inside a page.
- Before finishing: `npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e`.
