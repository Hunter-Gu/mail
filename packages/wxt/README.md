# wxt

## What it is

A lightweight WXT Chrome Side Panel extension (**Inbox Triage**) that fetches unread Gmail messages via browser session cookies (no OAuth, no DOM scraping, no Content Scripts) and sorts them into **Action**, **FYI**, and **Skip** on demand.

Clicking any row opens that message directly in Gmail's native view.

## Development

```bash
cp packages/wxt/.env.example packages/wxt/.env
# set WXT_GEMINI_API_KEY or WXT_DEEPSEEK_API_KEY
pnpm --filter wxt dev
```

Build for production:

```bash
pnpm --filter wxt build
```

Load the unpacked extension from `packages/wxt/.output/chrome-mv3`.

## Architecture

- `entrypoints/background.ts`: Owns state, fetches Gmail Atom feed (`/mail/u/0/feed/atom`) & print views (`view=pt`), runs manual batch triage, caches results in `chrome.storage.local`, updates badge count, and opens clicked emails in Gmail.
- `entrypoints/sidepanel/`: Clean React + shadcn/ui (`new-york` / `neutral`) + Tailwind v4 Side Panel UI.
- `src/gmail/`: Cookie-backed `fetch` clients (`atom.ts`, `content.ts`).
- `src/ai/`: Gemini Decisions API (`gemini-decision-1`, zero output tokens) batch triage (`triage.ts`).
- `src/storage/`: Local cache and custom sorting rules (`cache.ts`).
