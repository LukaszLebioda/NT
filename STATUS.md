# STATUS.md — NovelTracker

> **The single source of truth for where the project is and what to do next.**
> Read this first when resuming (it is pointed to from the auto-loaded
> `AGENTS.md`). Keep it short and unambiguous: a fresh agent with no prior context
> must be able to resume from here alone. Never leave status only in chat.
> Durable project instructions live in `AGENTS.md`; the narrative history is the
> `README.md` progress log.

## Pipeline

analyse → critique → design → test → implement → review → document

Legend: ✅ done · 🚧 in progress · ⬜ not started

| Domain | Feature      | analysed | critiqued | designed | tested (red) | implemented |
| ------ | ------------ | -------- | --------- | -------- | ------------ | ----------- |
| novels | create-novel | ✅       | ✅        | ✅       | ✅           | ✅          |

**Scope (narrowed 2026-10-27):** only **creating a novel** is specified.
Authentication (login/logout) and per-user ownership, viewing/filtering, editing,
and deleting are **deferred**; their specs and tests were removed.

## Next action

**Validate the implemented feature:** with PostgreSQL running and `app/server/.env`
set, start `npm run dev:server` (:3000) and `npm run dev:client` (:5173), then run
`npm run test:api` and `npm run test:e2e`. The local `noveltracker` database was
already migrated during implementation. Run `npm run migrate` only on a fresh
database: the current runner does not track applied files, so rerunning it on
the existing database fails with `relation "novels" already exists`.
Both suites were green at implementation time (Newman 22 requests / 66 assertions,
Playwright 18/18).

**CI handoff:** Include `.github/workflows/nightly-tests.yml` and the application
and test changes it depends on in the default branch. In GitHub, open
**Actions → Nightly tests → Run workflow** to verify the first hosted run. The
workflow is scheduled for 03:00 Europe/Warsaw and does not deploy.

Then choose the next feature. The chain stops here: stages 6 (review) and 7
(document) do not exist yet, and the deferred features (authentication, listing,
editing, deleting) are not specified.

**Implemented in this stage:** `POST /api/novels`, `GET /api/genres`,
`GET /api/novels/:id/picture`; the schema is now in `0001_novels.sql` (`novels`,
`novel_genres`, updated-at trigger); the React create form at `/novels/new`.
`app/server/package.json` scripts now load `app/server/.env` via
`--env-file-if-exists`.

**Environment note:** the local `noveltracker` database was created with
`createdb -h localhost -p 5432 -U llebioda noveltracker`; `app/server/.env` uses
`postgres://llebioda@localhost:5432/noveltracker`.

## Known gaps

- `tools/notify/notify.mjs` (the stage-report email tool described in
  `.kilo/rules/core.md` § Stage notifications) does not exist in this repo, so
  the stage email could not be sent. Tests and fixtures are unaffected.
- Two scenarios ("no novel is created for Polish title …") are asserted via the
  4xx response plus the all-or-nothing transaction, not a direct read; the
  read/list endpoint is a deferred feature.

## History

Decisions and reversals are logged in the `README.md` progress log (the _why_);
git tracks the _what_.
