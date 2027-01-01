# العملاء (zbain)

An installable iPhone web app (PWA) for one person: free sample ads are registered, sent to brands by hand
through WhatsApp or Instagram, and followed until the client answers, agrees and pays.

- All data stays on the phone (IndexedDB). There is no server, login or tracking.
- The app never sends anything by itself. It copies the message and opens the chat.
- **Never commit client data, phone numbers, backups or videos.** This repository is public.

## Commands

| Command | What it does |
| --- | --- |
| `npm install` then `npm run dev` | Work on the app locally |
| `npm test` | Unit tests for numbers, links, dates, follow-up rules, backup files |
| `npm run build` | Type check and build into `dist/` |
| `npm run test:e2e` | Walk through the built app in WebKit at iPhone size (needs `ffmpeg`, `xvfb`, `webkit2gtk-driver`, `gir1.2-webkit2-4.1`, `python3-gi`) |
| `npm run release` | Build and copy the result to `docs/`, which is what gets published |
| `node scripts/make-icons.mjs` | Redraw icons and splash screens (needs Playwright) |

Publishing: `npm run release`, then commit and push. GitHub Pages serves the `docs/` folder of the branch chosen in
Settings > Pages, so change that setting before deleting or renaming the branch.
Open apps notice the new version by themselves and ask before updating. Keep the same web address: a new
address is a new, empty app for the phone.

## Where things are

- `src/lib/` rules and data. `db.ts` database, `actions.ts` every change to the data, `rules.ts` statuses and follow-ups,
  `backup.ts` and `zip.ts` backup files, `phone.ts` and `instagram.ts` cleaning.
- `src/screens/` one file per screen. `src/components/` shared parts. `src/index.css` all colours and sizes.
- `src/sw.js` offline support.

## Changing the database

Versions that were published are never edited. Add `this.version(n + 1).stores(...).upgrade(...)` in `src/lib/db.ts`,
so existing data is upgraded in place. An update must never delete data.
