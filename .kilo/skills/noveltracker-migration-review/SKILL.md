---
name: noveltracker-migration-review
description: >-
  Review proposed NovelTracker PostgreSQL 16 SQL migrations for data loss,
  schema compatibility, and rollout risks without applying them.
---

# Review a NovelTracker migration

1. Read the proposed SQL in `app/server/migrations/`, relevant earlier
   migrations, and `app/server/src/migrate.js`. Check the relevant domain
   data model and server queries when assessing compatibility.
2. Review fresh and existing databases separately. Look for data loss, existing
   rows that violate new constraints, and indexes or locks that could affect
   normal writes. Check whether the runner tracks applied files and what remains
   applied if a later file fails.
3. Report the most severe findings first, with `path:line`, the failure mode,
   and a safe way to verify it. State that the SQL was not executed.

Review only. Do not edit files, connect to a database, or run migrations.
