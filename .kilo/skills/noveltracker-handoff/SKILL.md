---
name: noveltracker-handoff
description: >-
  Summarize NovelTracker's current feature, spec pipeline stage, verification,
  and next action when resuming work or handing it off.
---

# Prepare a NovelTracker handoff

1. Read `STATUS.md` first, then check `git status --short` and the relevant
   stage artifacts and working-tree changes.
2. Distinguish what status records, what files show, and what test results
   actually verify. Flag contradictions and label historical results as such.
   Do not infer approval or a passing run from the existence of a file.
3. Summarize the feature, stage, evidence, blockers, and exact next action.
   Mark any step that needs user approval instead of running it.

Read-only. Do not edit status, run a stage, send notifications, or change
Git state.
