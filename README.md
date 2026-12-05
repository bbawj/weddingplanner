# Wedding Day Timeline

An interactive run-of-show for the wedding day, built from the master timeline sheet. Two phones share one planner and keep it in sync, and it keeps working offline.

**App:** https://bbawj.github.io/weddingplanner/

## Features

- **Timeline grid.** One column per actor (Bride, Groom, Family & Bridal Party, Friends, Vendors & Venue, Florist) and one row per half-hour block, grouped into the day's five sections. Events that run across several blocks show as one tall card. Cards use the sheet's legend colours.
- **Events.**
  - Add an event with the **+** in any slot. Several events can stack in one slot.
  - Open an event to edit its description and category, or extend it over the following slots.
  - Delete an event, which also removes its action items and images.
- **Action items.** Each event has **Prep** items (before the day) and **Day-of** items.
  - An item is resolved with notes or a small table, such as a song list.
  - Resolving asks who is signing off and records when.
  - Each card shows day-of progress (`2/3`) and how many prep items are still open.
- **Prep checklist.** Tap **Time ⇄ Prep** (or the **Prep ✓** tab on a phone) for every open prep item, grouped by actor.
  - Ticking an item asks who is signing it off.
  - Done items are hidden unless you turn on **Show done**.
  - Tapping an item opens its event.
- **Images.** Attach photos to an event, such as a floral reference or a seating plan. They only show inside the event, never on the timeline. They're resized to at most 1600px before saving.
- **Phone layout.** One actor at a time, chosen with tabs. Switching tabs keeps your place in the day.
- **Sync between devices.** Changes appear on the other phone within seconds (see [Linking a second phone](#linking-a-second-phone)).
- **Offline.** Edits are saved on the device first and sync when it's back online. Installed to the Home Screen, the app also *opens* without a connection.
- **Typing-friendly saving.** Text saves after a short pause in typing, or when you leave the field. Typing never lags or jumps.

## Getting started

1. On the first phone, open the app link.
2. **iPhone:** tap **Share → Add to Home Screen**, then open the app from the new icon. **Android/Chrome:** use **Install app** from the browser menu.
3. The first device creates the planner, pre-filled with the master timeline.

### Linking a second phone

Each planner has a **recovery phrase of 24 words**. It identifies the planner and is the key that encrypts it.

1. On the first phone, tap the sync button (top left, e.g. **● Synced · K7QF**), then **Show this planner's 24 words**, then **Copy**. Send the words privately.
2. On the second phone, install the app the same way and open it from the Home Screen.
3. Tap the sync button, paste the words under **Use another device's planner**, and tap **Link this device**. The phone switches to the shared planner and syncs.
4. Check that both phones now show the same **planner code** (the four characters after the status, e.g. `K7QF`).

**Sync status:** **Syncing…** while changes go up or down, **Synced** once this phone and the relay have each other's changes, and **Offline** while changes wait on the phone. A synced status doesn't say whether the *other* phone is online.

**Keep the 24 words safe**, for example in a password manager. Anyone who has them can read and edit the planner. If every device loses its data, the words are the only way to get the planner back: link a fresh device and it re-downloads everything.

## Limitations

- **Simultaneous edits to the same field: the last one wins.** If both phones change the same description or note at the same moment, one change replaces the other. Edits to *different* fields, items or events always merge. A resolution table counts as one field.
- **The sync relay is Evolu's free test server** (`wss://free.evoluhq.com`).
  - It has no uptime guarantee, and Evolu says it may delete data.
  - Your data is end-to-end encrypted, so the relay can't read it, and every phone keeps a full copy. An outage only pauses syncing.
  - To use your own relay, change `RELAY_URL` in `src/db/client.ts` and self-host Evolu's relay.
- **The 24 words are all-or-nothing access.**
  - There are no accounts or per-person permissions.
  - Access can't be revoked from a device that has the words.
  - If the words *and* every device's data are lost, the planner is gone.
- **The website is public.** GitHub Pages serves the app to anyone with the link. That includes the *default* timeline baked into it: times, roles, and the venue and room names from the sheet, but no names of people, dates or contact details. Your edits, sign-offs and images are never part of the website: they live only on your devices and, encrypted, on the relay.
- **iPhone storage rules.**
  - The Home Screen app and Safari keep **separate** data, so link the 24 words inside the Home Screen app.
  - Safari may delete a website's data after 7 days without a visit. Home Screen apps are exempt.
- **Images.**
  - Each image must fit Evolu's 640 KB limit per change. Large photos are saved at lower JPEG quality to fit.
  - Every image is copied to every linked device, so dozens of photos add up.
- **Fixed structure.**
  - Sections, time blocks and the six actor columns can't be changed in the app.
  - A new time slot means editing the sheet, running `npm run seed`, and redeploying (see below).
  - Renaming a column is a one-line code change.
- **No undo or history.** Deleted events and items can't be restored from the app.
- **Tested in Chrome only.** The automated tests use Chrome. iPhone Safari and real airplane-mode behaviour are checked by hand.

## Development

Requires Node 20+ (CI builds with Node 24).

```sh
npm install
npm run dev       # http://localhost:5173
npm test          # seed checks + browser tests (needs Google Chrome installed)
npm run build     # production build in dist/ (base path /weddingplanner/)
npm run seed      # regenerate src/seed/seed-data.json from "01 Master Timeline.html"
```

- **Browser tests** (`tests/e2e/`, Playwright with the installed Chrome) cover persistence across reloads, the prep checklist, typing without redraws, offline start of the installed app, and two-device sync.
  - The sync tests (tagged `@relay`) need internet access to the relay. Skip them with `npm test -- --grep-invert @relay`.
- **Seed checks** (`tests/unit/`) check the generated seed against the sheet's edge cases.
- **Updating the default timeline:** export the sheet as HTML to `01 Master Timeline.html`, run `npm run seed`, then `npm test`. This only affects planners created afterwards. Existing planners keep their own events (see [Seeding](#seeding)).
- **Deploying:** every push to `main` builds and publishes to GitHub Pages (`.github/workflows/deploy.yml`). One-time setup: repo **Settings → Pages → Source: GitHub Actions**. Open apps pick up a new version the next time they're opened online.

## Architecture

```
 Phone A                                              Phone B
┌──────────────────────────────┐                ┌──────────────────────────────┐
│ UI (src/ui, vanilla TS)      │                │ UI                           │
│   ↕ synchronous reads/writes │                │   ↕                          │
│ store.ts (in-memory copy)    │                │ store.ts                     │
│   ↕ mutations / queries      │                │   ↕                          │
│ Evolu → SQLite (WASM, OPFS)  │◄── encrypted ─►│ Evolu → SQLite (WASM, OPFS)  │
│ service worker (app files)   │   changes via  │ service worker               │
└──────────────────────────────┘  wss relay     └──────────────────────────────┘
          ▲  app files (HTML/JS/WASM) from GitHub Pages, cached for offline
```

### Stack

- **Vite + vanilla TypeScript.** No UI framework: `src/ui/dom.ts` is a small element builder, and views re-render on store changes, keeping focus and scroll position.
- **[Evolu](https://www.evolu.dev)** (`@evolu/common` 8.30, `@evolu/web` 3.9): a local-first database.
  - Each device runs SQLite (WASM) in the browser's private file system (OPFS), inside a SharedWorker.
  - Changes are end-to-end encrypted and exchanged through a WebSocket relay.
  - Conflicts resolve per field, by timestamp.
- **Static hosting** on GitHub Pages. There is no backend of our own.

### Source layout

| Path | Role |
|---|---|
| `scripts/generate-seed.ts` | Parses the Google Sheets HTML export into `src/seed/seed-data.json` (sections, time blocks, events, action items, legend). |
| `src/db/schema.ts` | Evolu tables: `section`, `timeBlock`, `event`, `actionItem`, `attachment`. |
| `src/db/client.ts` | Opens the database, configures the relay, reports sync status, links devices. |
| `src/db/seed-loader.ts` | Writes the seed into the database on boot (see [Seeding](#seeding)). |
| `src/store.ts` | The only module the UI talks to: synchronous reads plus mutations, backed by Evolu. |
| `src/ui/` | Timeline grid, event modal, action items, table editor, images, prep checklist, sync panel, install hint. |
| `src/image.ts` | Resizes images to a JPEG of at most 1600px and under the size limit. |
| `vite.config.ts` | Build config, plus a small plugin that generates the service worker. |

### Data model

- `section` (name, order) and `timeBlock` (section, label, start minute, order) come from the sheet and are read-only.
- `event`: start and end time block (an event can span several), actor, legend category, description, filler flag (Rest, Off duty, …), and an order within its slot.
- `actionItem`: event, text, phase (`prep` or `day_of`), status, who signed off and when, and the resolution (text, or a table stored as JSON).
- `attachment`: event, file name, image as a JPEG data URL, and size.
- Evolu adds `id`, `createdAt`, `updatedAt`, `isDeleted` and the owner to every row. Deletes are soft (`isDeleted`), so they sync like any other change.

### Seeding

- **Seed rows get deterministic IDs** (`createIdFromString(key, ownerId)`), so seeding twice can't create duplicates.
- **Sections and time blocks** are re-written on every boot, so sheet corrections flow in.
- **Events and action items** are written **once**, only on the device that *created* the planner, and only if the planner has no events yet. After that they belong to you.
- **A linked device never seeds them.** Its seed writes would be newer than the other phone's edits and would win every conflict, wiping those edits on both phones. `tests/e2e/sync.spec.ts` checks this rule.

### Store and saving

- **Reads are synchronous.** `store.ts` keeps an in-memory copy of all rows, so the UI reads them directly.
- **Edits update the copy immediately** (instant UI) and are written to Evolu.
- **Changes from other devices** arrive through Evolu query subscriptions. The copy is refreshed only once the device's own pending writes have landed, and the UI re-renders only if something actually changed. So your own writes coming back don't redraw the page while you type.
- **Text fields save after a 600 ms pause**, on leaving the field, on closing the event, or when the page is hidden. Each change is one synced write, not one write per keystroke.

### Sync and devices

- **One shared owner.** Every device opens the planner as the same Evolu *owner*, identified by its 24-word mnemonic (BIP39).
- **Linking** (`linkDevice`) adds that owner on the new device, marks it as already seeded, and reloads.
- **Status:** the button at the top shows this planner's sync status from Evolu (`syncStateToOwnerSyncStatus`): Syncing…, Synced, Offline (also when the browser reports no network) or Sync error. It also shows a 4-character planner code, a hash of the owner ID, so linked devices can be compared at a glance.
- **Tolerating sync conflicts.** Concurrent edits can produce states the UI never creates itself, such as two multi-slot events overlapping in one column. The timeline lays them out in side-by-side lanes. Action items whose event was deleted on another device are hidden.

### Offline and the PWA

- **Service worker.** At build time, `vite.config.ts` generates `sw.js` listing every built file, including the SQLite WASM and Evolu's workers.
  - Those files are served from the cache. Their names change with their content, so a cached copy is never stale.
  - The page itself is fetched from the network when possible (to pick up new versions), falling back to the cached copy after 3 seconds or when offline.
- **Install.** `public/manifest.webmanifest` and the icons make the app installable. On iPhone Safari, an in-app banner explains **Add to Home Screen**.
