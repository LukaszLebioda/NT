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
| novels | create-novel | ✅       | ✅        | ✅       | ✅           | ⬜          |

**Scope (narrowed 2026-10-27):** only **creating a novel** is specified.
Authentication (login/logout) and per-user ownership, viewing/filtering, editing,
and deleting are **deferred**; their specs and tests were removed.

## Next action

**Stage 5 — implement `create-novel`.** The red tests and fixtures are written:
`app/tests/e2e/novels/create-novel.spec.js` (18 Playwright tests) and
`app/tests/api/novels.postman_collection.json` (folder "Create novel", 21
requests). Run `/spec-implement novels/create-novel` until `npm run test:api` and
`npm run test:e2e` pass.

**Approval needed first:** `npm run test:e2e` cannot run until the Playwright
browser for the installed version (1.64.1, Chromium rev 1248) is downloaded —
run `npx playwright install chromium` (network install; the user must approve).

For database-backed development and tests, start PostgreSQL, set `DATABASE_URL`,
and run `npm run migrate` before starting the app. The scaffold's `/health`
endpoint only checks that the API responds. The `pretest:*` scripts regenerate
the image fixtures.

Two scenarios ("no novel is created for Polish title …") cannot be asserted
directly until a read/list endpoint exists (deferred); they are covered by the
4xx response plus the design's all-or-nothing transaction.

Red evidence gathered: Newman hits `POST /api/novels` → 404 (endpoint missing);
the Playwright spec fails on its first assertion (`getByLabel('Author')` not
found — UI not implemented).

## Known gaps

- `tools/notify/notify.mjs` (the stage-report email tool described in
  `.kilo/rules/core.md` § Stage notifications) does not exist in this repo, so
  the stage email could not be sent. Tests and fixtures are unaffected.

## History

Decisions and reversals are logged in the `README.md` progress log (the _why_);
git tracks the _what_.
