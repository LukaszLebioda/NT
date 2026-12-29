---
name: noveltracker-form-accessibility
description: >-
  Review NovelTracker's create-novel form for accessible names, keyboard
  operation, focus, validation feedback, and narrow-screen usability.
---

# Review create-novel form accessibility

1. Start with `app/client/src/NovelForm.jsx`, the `create-novel.feature`
   scenarios, and `app/tests/e2e/novels/create-novel.spec.js`.
2. Check names and required states, keyboard access to the genre picker and
   other controls, focus after validation, and whether field errors and success
   feedback are associated or announced. Inspect layout for narrow-screen risks.
3. Cite `path:line` for each finding, describe the user impact, and suggest a
   focused fix or test. Separate source findings from checks that need a
   browser or screen reader.

Review source and test code only. Do not edit files, start services, or
submit the form.
