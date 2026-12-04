# Inbox Triage

## What it is

A lightweight WXT Chrome Side Panel extension that fetches unread Gmail messages via browser session cookies (no OAuth, no DOM scraping) and sorts them into **Action**, **FYI**, and **Skip** on demand.

Clicking any row opens that message directly in Gmail's native view.

## Development

```bash
cp .env.example .env
# set WXT_GEMINI_API_KEY or WXT_DEEPSEEK_API_KEY
pnpm install
pnpm dev
```

Build for production:

```bash
pnpm build
```

Load the unpacked extension from `.output/chrome-mv3`.

`.env` is gitignored. Every `WXT_*` value in it is inlined into the built extension (the Gemini key ends up in `background.js`), so a build made with a personal key must not be published or shared.

Other scripts: `pnpm test` (vitest), `pnpm compile` (type check), `pnpm lint`.

## Architecture

- `entrypoints/background.ts`: Owns state, fetches Gmail Atom feed (`/mail/u/0/feed/atom`) & print views (`view=pt`), runs manual batch triage, caches results in `chrome.storage.local`, updates badge count, and opens clicked emails in Gmail.
- `entrypoints/gmail-net.content.ts` and `gmail-bridge.content.ts`: On `mail.google.com`, the first runs in the page and watches Gmail's own XHR sync responses; the second relays them to the background so read state stays in sync passively.
- `entrypoints/sidepanel/`: Clean React + shadcn/ui (`new-york` / `neutral`) + Tailwind v4 Side Panel UI.
- `src/gmail/`: Cookie-backed `fetch` clients (`atom.ts`, `content.ts`).
- `src/ai/`: Gemini Decisions API (`gemini-decision-1`, zero output tokens) batch triage (`triage.ts`).
- `src/storage/`: Local cache and custom sorting rules (`cache.ts`).
