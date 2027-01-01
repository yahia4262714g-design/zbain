# العملاء (zbain)

An app for one person: free sample ads are registered, sent to brands by hand through WhatsApp or Instagram,
and followed until the client answers, agrees and pays. The same screens are built in two ways:

- **Page inside Claude** (`npm run build:claude`, in use): a private artifact. Records and pictures are kept in the
  page's own store in the owner's Claude account. Needs a connection. Videos are never uploaded, only their cover.
- **Installable iPhone app** (`npm run build`): all data stays on the phone (IndexedDB) and it works offline.

- The app never sends anything by itself. It copies the message and opens the chat.
- **Never commit client data, phone numbers, backups or videos.** This repository is public.

## Commands

| Command | What it does |
| --- | --- |
| `npm install` then `npm run dev` | Work on the app locally |
| `npm test` | Unit tests for numbers, links, dates, follow-up rules, backup files |
| `npm run build` | Type check and build into `dist/` |
| `npm run build:claude` | Type check and build the page for Claude into `dist-claude/` |
| `npm run test:claude` | Walk through the Claude build in Claude's page viewer (needs the viewer, see `tests/claude/run.mjs`) |
| `npm run test:e2e` | Walk through the built app in WebKit at iPhone size (needs `ffmpeg`, `xvfb`, `webkit2gtk-driver`, `gir1.2-webkit2-4.1`, `python3-gi`) |
| `npm run release` | Build and copy the result to `docs/`, which is what gets published |
| `node scripts/make-icons.mjs` | Redraw icons and splash screens (needs Playwright) |

Publishing in Claude: build, then publish every file of `dist-claude/` as a new version **of the same artifact**.
A new artifact has an empty store. Its declaration must keep `db` (read and write for the owner only), `assets`,
`downloads` and `ui`. Never delete the artifact: its data goes with it.

Publishing the installable app: `npm run release`, then commit and push. GitHub Pages serves the `docs/` folder of the branch chosen in
Settings > Pages, so change that setting before deleting or renaming the branch.
Open apps notice the new version by themselves and ask before updating. Keep the same web address: a new
address is a new, empty app for the phone.

## Where things are

- `src/lib/` rules and data. `db.ts` database, `actions.ts` every change to the data, `rules.ts` statuses and follow-ups,
  `backup.ts` and `zip.ts` backup files, `phone.ts` and `instagram.ts` cleaning.
- `src/screens/` one file per screen. `src/components/` shared parts. `src/index.css` all colours and sizes.
- `src/sw.js` offline support of the installable app.
- `src/claude/` the page inside Claude. `main.tsx` start and save status, `host.ts` Claude's services,
  `memory-db.ts` the database in memory that the screens read, `sync.ts` keeps it equal to the store.
  An unsaved change stays in the browser until the store confirms it, and nothing is written before the store was read.
  `src/lib/platform.ts` has the `IN_CLAUDE` switch for the few places where screens differ.

## Changing the database

Versions that were published are never edited. Add `this.version(n + 1).stores(...).upgrade(...)` in `src/lib/db.ts`,
so existing data is upgraded in place. An update must never delete data.

Inside Claude that upgrade does not run, because the database starts empty. Each record is saved with `_v`, the version it
was written by: when a version changes the shape of a record, `toRow` in `src/claude/host.ts` must upgrade older ones on reading.
