---
name: noveltracker-test-triage
description: >-
  Diagnose failing NovelTracker Newman API tests, Playwright browser tests,
  or GitHub Actions checks from failure output. Use to identify the next check.
---

# Triage a NovelTracker test failure

1. Read `STATUS.md` and the available failure output. Identify the first failed
   step and the first error that explains it, not just the final summary.
2. Match the command to the root and `app/tests/package.json` scripts. For CI,
   also check `.github/workflows/run-tests.yml` and available diagnostics.
3. Separate lint or formatting failures, missing services or fixtures, and
   failed assertions. For an assertion failure, cite the test and compare its
   expected behavior with the relevant scenario under `spec/features/`.
4. Report the likely cause, evidence, smallest next check, and what remains
   unverified. Do not expose credentials from diagnostics.

Diagnose only. Do not edit files, start services, run suites, install
dependencies, or migrate a database.
