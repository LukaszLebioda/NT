# Playwright from Scratch with TADA

**Goal:** Start with an empty folder and write a test that drives a real browser. Then refactor the test into a page object and a fixture, debug a deliberate failure, and read the real TADA suite with enough context to explain what each file does.

**How to use this guide:** Read TADA as a reference. Do the exercises in a separate `playwright-lab` folder outside NovelTracker. The lab uses a tiny sign-in form that runs entirely in the browser. It needs no web server, account, database, or network access after installation. It's not a real authentication implementation.

1. [Read TADA](#1-read-tada): [file map](#tada-file-map), [active specs](#the-two-active-specs), and [TodoMVC example](#the-larger-todomvc-example)
2. [Set up Playwright](#2-set-up-playwright)
3. [Write the first test](#3-write-the-first-test)
4. [Find and check elements](#4-find-and-check-elements)
5. [Build page objects](#5-build-page-objects): [walk through TADA's classes](#how-tadas-page-classes-work), then build them in the lab
6. [Use hooks and fixtures](#6-use-hooks-and-fixtures)
7. [Read the configuration](#7-read-the-configuration)
8. [Run and debug tests](#8-run-and-debug-tests)
9. [Take the suite to CI](#9-take-the-suite-to-ci)
10. [Apply it to NovelTracker](#10-apply-it-to-noveltracker)

## 1. Read TADA

Playwright is a browser automation library. `@playwright/test` adds a **test runner**: it finds tests, runs them in browsers, gives them fixtures, and reports results. A browser test should check **observable behavior**: entering values and clicking is not enough unless the test checks what the user should see or be able to do afterward.

### TADA file map

This map covers every project-owned file and the generated directories as groups. Open the source and config files to learn how the suite is built; read reports to investigate a run, not to find the current test definitions.

| Path in `TADA_Playwright/` | Who uses it and why |
| --- | --- |
| [`README.md`](TADA_Playwright/README.md) | Names the sample project. It doesn't define a startup or testing procedure. |
| [`example.ts`](TADA_Playwright/example.ts) | Empty file at the project root. It isn't an entry point or the same thing as `tests/example.spec.ts`. |
| [`package.jsonspoiled`](TADA_Playwright/package.jsonspoiled) | The intended npm manifest. `devDependencies` declares `@playwright/test` for the runner and `@types/node` for Node types such as `process.env`. `test-example` selects the docs spec with tracing on; `codegen-example` opens the external demo recorder. The `main: "index.js"` field isn't how Playwright finds tests. |
| [`package-lock.jsonspoiled`](TADA_Playwright/package-lock.jsonspoiled) | The intended lockfile. A manifest range such as `^1.55.0` allows compatible upgrades; the lock records the exact `1.55.0` for the runner and its `playwright` and `playwright-core` dependencies. npm doesn't recognize either file under its `spoiled` name. |
| [`playwright.config.ts`](TADA_Playwright/playwright.config.ts) | The runner's configuration: test discovery, browser project, base URL, CI options, and reporters. [Section 7](#7-read-the-configuration) explains the settings. |
| [`.gitignore`](TADA_Playwright/.gitignore) | Git, not Playwright, reads these patterns. It ignores dependencies, `.env` files except `.env.example`, and generated Playwright reports, results, and cache directories. It doesn't change which tests the runner discovers. |
| [`.github/workflows/playwright.yml`](TADA_Playwright/.github/workflows/playwright.yml) | GitHub Actions template: on pushes to `main` or `master` and PRs targeting those branches, it installs dependencies and browsers, runs the tests, and uploads an HTML report. Because it is under the nested TADA directory here, it isn't a NovelTracker workflow. |
| [`.vscode/tasks.json`](TADA_Playwright/.vscode/tasks.json) | Manual editor shortcut that runs `tests/testarena.spec.ts` with `--debug`. It assumes the TADA working directory and opens Inspector, not a separate test suite. |
| [`tests/example.spec.ts`](TADA_Playwright/tests/example.spec.ts) | Two direct browser tests against `playwright.dev`. Start here to read the simplest test without page objects. |
| [`tests/testarena.spec.ts`](TADA_Playwright/tests/testarena.spec.ts) | The registered but unfinished TestArena spec. It imports `LoginPage` and attempts to group setup with `beforeEach`. |
| [`tests-examples/demo-todo-app.spec.ts`](TADA_Playwright/tests-examples/demo-todo-app.spec.ts) | Larger generated example of testing a hosted TodoMVC app. Not discovered by the current config. |
| [`pages/basePage.ts`](TADA_Playwright/pages/basePage.ts) | The default-exported base class for shared navigation and helpers. The test runner doesn't run this file as a test. |
| [`pages/loginPage/loginPage.ts`](TADA_Playwright/pages/loginPage/loginPage.ts) | Exports `LoginPage` by name. This class owns the TADA login route, locators, and reusable interactions. |
| [`pages/loginPage/loginPageSelectors.ts`](TADA_Playwright/pages/loginPage/loginPageSelectors.ts) | Empty and unused. The actual selectors are written in `LoginPage`'s constructor, not loaded from this file. |
| `node_modules/` | The installed npm packages. `.bin/` exposes local executables, and `.package-lock.json` is npm's installed-tree metadata, not a replacement for the project lockfile. Playwright packages supply APIs and the runner; browser binaries are installed separately. |
| `playwright-report/` | Generated HTML report: `index.html` is the entry point, `data/` holds report attachments, and `trace/` contains viewer assets. Use `show-report` to inspect it. |
| `test-results/` | Generated per-test directories, here including `trace.zip`, a failure screenshot, and `error-context.md`. A directory for an older logout run still exists even though there is no active logout test now. Use the current test list, not old results, to see what's registered. |

Reports and traces may contain data entered during a run. Keep them out of version control and review them before sharing. None of the TADA scripts or existing results is needed for the local lab.

### How TADA's tests run

1. **Load config.** Playwright reads the object exported by `defineConfig(...)`. That object describes the suite; it doesn't open a browser by itself. `testDir: "./tests"` sets the search directory relative to the config, and only `chromium` is enabled in `projects`.
2. **Register tests.** Playwright loads matching spec files. `test("title", fn)` registers a case and its callback; `test.describe(...)` registers a group and its cases or hooks. `--list` stops at discovery. In TADA it reports three cases across two files. A CLI file filter narrows that list; it won't make a spec in `tests-examples/` discoverable under this config.
3. **Run each case.** A worker prepares the fixtures requested by the test and hooks. Each case that uses the standard `page` fixture gets a fresh tab in an isolated browser context. Playwright runs the applicable `beforeEach` hook, then the case's callback, then cleanup. Calls inside the case act on that tab.
4. **Report the outcome.** The runner records assertion failures, other exceptions, and timeouts. Reporters format the results; trace and screenshot settings determine what artifacts are saved.

`tests/` is a discovery directory because `testDir` says so. `pages/` is just a folder name the author chose. The classes there are loaded through normal TypeScript imports; Playwright doesn't find or instantiate them automatically.

### The two active specs

**[`tests/example.spec.ts`](TADA_Playwright/tests/example.spec.ts): direct browser actions.** Line 1 imports two named exports: `test` registers a case, and `expect` provides assertions. In both cases, `async ({ page })` takes the built-in `page` fixture from the runner's fixture object. The tests don't have to create a browser, context, or tab themselves.

| Case | How it's constructed |
| --- | --- |
| [`has title`](TADA_Playwright/tests/example.spec.ts#L3-L8) | `await page.goto(...)` opens the public docs in the test's tab. `await expect(page).toHaveTitle(/Playwright/)` checks the document title, not text on the page. The regular expression checks for a case-sensitive match anywhere in the title. |
| [`get started link`](TADA_Playwright/tests/example.spec.ts#L10-L18) | **Arrange:** open the docs again, because this test starts in a fresh context. **Act:** `getByRole("link", { name: "Get started" })` creates a locator for the link, and `await ...click()` uses it. **Assert:** the `Installation` heading becomes visible, which verifies the result of following the link instead of just checking that the click completed. |

Both calls to `goto` use absolute URLs, so the TestArena `baseURL` doesn't affect them. These cases are independent, and they don't need a page object to express their short flows.

**[`tests/testarena.spec.ts`](TADA_Playwright/tests/testarena.spec.ts): an attempted page-object flow.** Read the file from top to bottom and separate what gets registered from what can actually run:

1. [Lines 1-4](TADA_Playwright/tests/testarena.spec.ts#L1-L4) import the runner and the named export `LoginPage`, then open a `test.describe` group. The group labels the case in listings and scopes the hook to that group. It's not itself a test.
2. [Lines 5-9](TADA_Playwright/tests/testarena.spec.ts#L5-L9) register `beforeEach`. The two calls to navigate and log in are comments, so the hook only calls `new LoginPage(page)`. That constructs a wrapper for the test's tab. It does not navigate, fill anything, or submit a form.
3. [Lines 11-12](TADA_Playwright/tests/testarena.spec.ts#L11-L12) register the case and later try to use `login`. The `const login` on line 8 exists only inside the hook callback. The case gets the same `page` fixture but not the hook's local variables. When the case reaches `login.gotoPage()`, it fails before navigation because `login` is not defined there.
4. [Lines 14-16](TADA_Playwright/tests/testarena.spec.ts#L14-L16) show the intended actions *after* navigation: click an element with the `header_logout` class and check that a `<small>` element inside `.user-info` under `.top_avatar_header` isn't visible. These lines aren't reached as written. Even with the scope fixed, nothing signs the user in, the assertion is missing `await`, and the name says sign-in while the behavior is logout. The visibility check alone would also pass if the user-info element had never been present.

There is only one registered TestArena case: the separate logout `test(...)` at the end is commented out. To understand the intended structure, compare the lab's [sign-in page-object test](#5-build-page-objects) with its independent [sign-out fixture test](#6-use-hooks-and-fixtures). One proves sign-in succeeded; the other first establishes a signed-in state, then proves the app returned to the sign-in form after logout. You don't need to run the TADA demo or reuse the credentials in its source.

### The larger TodoMVC example

[`tests-examples/demo-todo-app.spec.ts`](TADA_Playwright/tests-examples/demo-todo-app.spec.ts) adds organization without inheritance. A file-level `beforeEach` visits the hosted demo in each case's own tab. `TODO_ITEMS` is fixed test data; `as const` tells TypeScript to keep the list's exact literal types as a readonly tuple. Group-level hooks can then create those items again for each case that needs existing data.

| Group | What to study |
| --- | --- |
| [New Todo](TADA_Playwright/tests-examples/demo-todo-app.spec.ts#L13-L70) | Find the input by placeholder, `fill` it, and `press("Enter")`. `toHaveText([...])` checks the count and text of the matched items in order with one assertion. |
| [Mark all as completed](TADA_Playwright/tests-examples/demo-todo-app.spec.ts#L72-L120) | Use group setup and post-test checks; toggle checkboxes with `check` and `uncheck`, and compare the bulk checkbox to one item's state. |
| [Item](TADA_Playwright/tests-examples/demo-todo-app.spec.ts#L122-L192) | Constrain an action to one row with `.nth(...)` and a scoped locator. The edit case double-clicks the second item and checks the new list text. |
| [Editing](TADA_Playwright/tests-examples/demo-todo-app.spec.ts#L194-L257) | Independent cases assert what happens when an edit loses focus, trims spaces, is submitted empty, or is cancelled with Escape. |
| [Counter](TADA_Playwright/tests-examples/demo-todo-app.spec.ts#L259-L278) | Add items and check the user-visible count as it changes. |
| [Clear completed button](TADA_Playwright/tests-examples/demo-todo-app.spec.ts#L280-L303) | Check when the button appears, which items remain after clearing, and when the button is hidden. |
| [Persistence](TADA_Playwright/tests-examples/demo-todo-app.spec.ts#L305-L331) | Set up state, call `page.reload()` in the same case, and verify the items and checkbox remain. The same locator still works after reload because it resolves again when used. |
| [Routing](TADA_Playwright/tests-examples/demo-todo-app.spec.ts#L333-L409) | Check the All, Active, and Completed filters and use `page.goBack()` for history. `test.step(...)` names a section of one case in the report; it doesn't register another test. |

The [helpers at the end](TADA_Playwright/tests-examples/demo-todo-app.spec.ts#L411-L437) show two kinds of reuse. `createDefaultTodos(page)` uses the UI to arrange known data. The storage helpers call `page.waitForFunction(predicate, expected)`: Playwright runs the predicate **inside the browser**, where `localStorage` exists, and polls until it is truthy. Values from the test, such as the expected count, are passed as arguments. The `react-todos` key is an implementation detail of this sample; prefer user-visible assertions for behavior unless storage is explicitly what you want to verify. If you ever configure this file to run, also verify its `getByTestId` locators against the configured `testIdAttribute`.

## 2. Set up Playwright

**Start from zero.** Install a supported Node.js LTS version (for example, Node.js 22 or 24). Run these commands from a directory outside NovelTracker:

```bash
node --version
npm --version
mkdir playwright-lab
cd playwright-lab
npm init -y
npm install --save-dev @playwright/test
npx playwright --version
npx playwright install chromium
```

- `npm init -y` creates `package.json`, the project manifest. `--save-dev` records Playwright as development tooling and the install creates `node_modules/` and `package-lock.json`. Keep the manifest and lockfile in version control for a new suite; don't commit `node_modules/`.
- `npx playwright` uses the local Playwright CLI when installed. The `install chromium` step downloads the separate browser binaries that match that Playwright version. Installing the npm package does not do that. Reinstall the matching browsers after upgrading Playwright.
- `npm init playwright@latest` is the **alternative scaffold shortcut**: it can generate the config, examples, and optional GitHub workflow. Choose TypeScript if you use it. Don't run both setup paths in the same lab; the manual path above is meant to show what each moving part is.

**Read the checked-out TADA snapshot.** With its local dependencies already present, these commands from `TADA_Playwright/` use its exact local binary and don't run tests or download browsers:

```bash
node node_modules/@playwright/test/cli.js --version
node node_modules/@playwright/test/cli.js test --list --reporter=list
```

Expect `1.55.0` and three tests across two files in this snapshot. Listing only proves discovery: it won't catch a mistake inside a test function or prove that a browser can launch.

**Reproduce the old TADA setup only if needed.** In a trusted, disposable standalone copy of TADA, restore `package.jsonspoiled` to `package.json` and `package-lock.jsonspoiled` to `package-lock.json`. Then run `npm ci` followed by `npx playwright install chromium`. `npm ci` requires a matching lockfile and replaces any existing `node_modules/` in that copy with the locked dependencies. TADA `1.55.0` expects Chromium revision `1187`, not the one NovelTracker's `1.64.1` expects. Don't rename the original files or mix the two projects' installs. With internet access, `npm run test-example` runs only the tests against the public Playwright documentation site; it doesn't run the unfinished TestArena spec. You can learn the entire lab without reproducing TADA's environment.

## 3. Write the first test

Start by saying what you want to prove: **Given** a sign-in form, **when** the user submits valid practice details, **then** the page confirms who signed in. This is the same structure as Arrange, Act, Assert. Here are the three files for the first version of the lab.

**`playwright.config.ts`**

```ts
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://practice.test",
    testIdAttribute: "data-test",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
```

**`tests/support/practice-login.ts`**

```ts
export const practiceLoginHtml = `
  <!doctype html>
  <meta charset="utf-8">
  <link rel="icon" href="data:,">
  <form aria-label="Sign in" class="front-log">
    <label for="email">Email</label>
    <input id="email" type="email" required>
    <label for="password">Password</label>
    <input id="password" type="password" required>
    <button id="login" type="submit" data-test="login-submit">Sign in</button>
    <p role="alert"></p>
  </form>
  <section id="account" hidden>
    <h1>Account</h1>
    <p role="status"></p>
    <button id="logout" type="button">Sign out</button>
  </section>
  <script>
    const form = document.querySelector('form');
    const account = document.querySelector('#account');
    const feedback = form.querySelector('[role="alert"]');

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (document.querySelector('#password').value !== 'practice-only') {
        feedback.textContent = 'Invalid practice credentials';
        return;
      }
      feedback.textContent = '';
      account.querySelector('[role="status"]').textContent =
        'Signed in as ' + document.querySelector('#email').value;
      form.hidden = true;
      account.hidden = false;
      form.reset();
    });

    document.querySelector('#logout').addEventListener('click', () => {
      account.hidden = true;
      form.hidden = false;
    });
  </script>
`;
```

The form borrows TADA's `#email`, `#password`, and `#login` IDs but adds accessible labels and a status message. `practice-only` is just a string the toy form compares against locally. It isn't borrowed from TADA and isn't a secret. Any syntactically valid email works with that string in this lab.

**`tests/sign-in.spec.ts`**

```ts
import { expect, test } from "@playwright/test";
import { practiceLoginHtml } from "./support/practice-login";

test("shows the signed-in reader", async ({ page }) => {
  // Arrange: load isolated practice markup into the test's browser tab.
  await page.setContent(practiceLoginHtml);

  // Act: use the form as a reader would.
  await page.getByLabel("Email").fill("reader@example.test");
  await page.getByLabel("Password").fill("practice-only");
  await page.getByRole("button", { name: "Sign in" }).click();

  // Assert: check what the reader sees after submitting.
  await expect(page.getByRole("status")).toHaveText("Signed in as reader@example.test");
});
```

```bash
npx playwright test tests/sign-in.spec.ts --project=chromium
```

Expect **1 passed**. Change the expected text to `Signed in as someone else`, run it again, and look at the expected and received values in the failure. Restore the assertion before continuing. A useful assertion should fail for the wrong outcome, not just pass for the right one.

**Read the syntax:** `test(title, fn)` registers a test. The runner calls `fn` with an object of fixtures. `async ({ page }) => { ... }` is an async function that takes just the `page` property out of that object. Calls like `fill()`, `click()`, and `toHaveText()` return promises; `await` waits for each operation to complete or fail before going to the next line. `getByLabel()` itself is synchronous: it returns a locator, not a promise or a snapshot of the element. Compare that to TADA's `await expect(page).toHaveTitle(/Playwright/)`: the assertion waits for the tab title to match the regular expression `/Playwright/`, which here means the title contains `Playwright`.

**Know the layers:** A `Browser` is the running browser, a `BrowserContext` is an isolated session (cookies and storage aren't shared with other contexts by default), a `Page` is a tab in that context, and a `Locator` describes how to find an element inside the page. Playwright Test can reuse a browser within a worker, but the default `page` fixture gives each test a fresh context and page. This doesn't reset shared server-side data in a real app.

## 4. Find and check elements

| Use | Example | Why |
| --- | --- | --- |
| Role and accessible name | `page.getByRole("button", { name: "Sign in", exact: true })` | Describes the control the user interacts with. A button's accessible name may come from visible text or an accessibility label. |
| Associated label | `page.getByLabel("Password")` | Reads the input through its label. A password input doesn't have an implicit `textbox` role, so the label is the better choice. |
| Text content | `page.getByText("Invalid practice credentials", { exact: true })` | Useful for non-interactive content. The locator doesn't assert visibility on its own. Use a role such as `heading` or `alert` when it better describes what you're looking for. |
| Deliberate test ID | `page.getByTestId("login-submit")` | Use a stable test contract when a user-facing locator isn't suitable. The lab and TADA look for `data-test`; the Playwright default is `data-testid`. |
| CSS fallback | `page.locator("#email")` | How TADA finds the email field. Stable IDs can be fine; avoid selectors that depend on long CSS chains or incidental layout. |

- **Locators are lazy.** `const submit = page.getByRole(...)` describes what to find. On `await submit.click()`, Playwright looks for the current matching element and waits for actionability, such as a visible, stable, enabled button that can receive the click. A re-render in between is fine.
- **Scope an ambiguous locator.** If two panels have a `Save` button, find the intended form or dialog first and then call `form.getByRole("button", { name: "Save" })`. A strictness error means a single-element operation matched multiple elements. Don't use `.first()` merely to hide that ambiguity.
- **Wait for evidence, not the clock.** `await expect(locator).toBeVisible()` retries until the condition passes or times out. `await locator.isVisible()` only checks the current state. Don't replace a retrying assertion with that snapshot or `page.waitForTimeout(2000)`. The default assertion timeout is 5 seconds, independent of the default 30-second test timeout.
- **Choose the assertion for the result.** `toHaveText()` checks an element's text, `toHaveValue()` checks an input value, `toBeChecked()` checks a checkbox, and `toHaveURL()` checks navigation on a `Page`. Plain `expect(value).toBe(...)` compares the value immediately. For rejection, check the actual error, not merely that the success message is absent.
- **Choose the action for the control.** Use `fill()` for text, `check()` for a checkbox, `selectOption()` for a native `<select>`, clicks on roles such as `option` for custom dropdowns, and `setInputFiles()` for a file input. For an event like a popup, start listening (`const popup = page.waitForEvent("popup")`) before the triggering click, then `await popup` afterward.

## 5. Build page objects

A **page object** is a class in your test code that represents a page or part of a page. It isn't the Playwright `Page` itself. A page object wraps a `Page` and gives names to useful actions like `login(email, password)`. The test still states what the behavior should be. This is the Page Object Model (POM). Write direct Playwright first; extract a page object when a meaningful flow or set of locators is repeated. Inheritance is optional, even though TADA uses it.

### How TADA's page classes work

**Start at [`new LoginPage(page)`](TADA_Playwright/tests/testarena.spec.ts#L5-L9).** Three similarly named things have different jobs: `Page` is a Playwright type, `page` is the actual tab the test receives, and `pages/` is the folder containing your wrappers. `new LoginPage(page)` doesn't create the tab; it gives your wrapper access to the tab Playwright already created.

```text
Playwright supplies page (the tab)
  -> new LoginPage(page)
     -> LoginPage constructor(page)
        -> super("/zaloguj", page) calls BasePage constructor(url, page)
           -> sets this.page and this.url on the same LoginPage instance
        -> creates four lazy locators for that same tab
  -> code holding the LoginPage can call gotoPage() or login(...)
```

**[`BasePage`](TADA_Playwright/pages/basePage.ts) holds shared code.** It is a default export, so `loginPage.ts` imports it as `import BasePage from "../basePage"` without braces. The fields `readonly page: Page` and `readonly url: string` are filled by the constructor. `this` means the instance being initialized. `readonly` prevents reassigning those fields in TypeScript after initialization; you can still use the tab to navigate or interact.

| Base method | What the original does |
| --- | --- |
| [`gotoPage()`](TADA_Playwright/pages/basePage.ts#L12-L14) | Awaits `this.page.goto(this.url)` in the stored tab. When called on a `LoginPage`, `this.url` is `/zaloguj`, and Playwright resolves it against `baseURL`. `Promise<void>` means the caller can await completion, but the wrapper doesn't return the navigation response or assert that the login form appeared. |
| [`assertElementText(selector, textToHave)`](TADA_Playwright/pages/basePage.ts#L16-L18) | Builds a locator for the supplied selector and starts a retrying text assertion. The source is missing `await` on `expect(...).toHaveText(...)`. The method being `async` doesn't make the outer call wait for the assertion unless the method awaits or returns it. |
| [`randomString(len, type)`](TADA_Playwright/pages/basePage.ts#L20-L31) | Plain JavaScript data generation, unrelated to the browser. It lowercases `type`, then draws an index from `0..9` for `"number"`, `10..61` for `"letters"`, or `0..61` otherwise. `<< 0` truncates the nonnegative random value to an integer; `String.fromCharCode` maps the resulting ranges to `0-9`, `A-Z`, and `a-z`. For a positive integer `len`, the loop appends that many characters. No discovered test calls it; a random value is not a uniqueness guarantee. |

**[`LoginPage`](TADA_Playwright/pages/loginPage/loginPage.ts) adds login-specific behavior.** `export class LoginPage extends BasePage` is a named export, so the spec uses `import { LoginPage } ...` with braces. `extends BasePage` means `LoginPage` inherits the fields and methods of `BasePage`. The subclass first calls `super("/zaloguj", page)` because the parent constructor expects the route first and the tab second. It initializes the **same instance**, before the subclass assigns its own fields. A `LoginPage` **is a** `BasePage` and **has a** Playwright `Page`; it isn't a subclass of Playwright's `Page`.

| Login member | What the original does |
| --- | --- |
| [`emailInput`, `passwordInput`, `loginButton`, `loginForm`](TADA_Playwright/pages/loginPage/loginPage.ts#L5-L17) | Hold `Locator` objects created with `page.locator(...)`. `#email`, `#password`, and `#login` match IDs; `.front-log` matches a CSS class. These are lazy queries, so the constructor doesn't need to be on the sign-in screen yet. They don't live in the empty selectors file. |
| [`login(email, password)`](TADA_Playwright/pages/loginPage/loginPage.ts#L19-L23) | Fills the two inputs and then clicks Submit. Each action is awaited in order. The arrow-function field (`login = async (...) => { ... }`) captures the instance's `this`; `gotoPage()` is instead a regular inherited method. The presence of hard-coded defaults doesn't make them appropriate test data. Pass the lab values or use an authorized test account in a real test environment. |
| [`checkLoginPageElements()`](TADA_Playwright/pages/loginPage/loginPage.ts#L25-L27) | Awaits one assertion: the `.front-log` form is visible. Despite the plural name, it doesn't check all inputs, and it doesn't prove sign-in succeeded. |

The three sample spec styles are different on purpose: `example.spec.ts` uses locators directly, the TestArena exercise tries to share interactions in a class, and TodoMVC shares setup in plain helper functions. A class is useful when a screen has reusable behavior. For a short test, calling `page` directly can be clearer.

### Refactor the lab

Use the original's mistakes as a checklist when moving the lab's first test into a page object:

| What the code does today | What to do in a test you write |
| --- | --- |
| `const login = new LoginPage(page)` lives inside the `beforeEach` callback in [`testarena.spec.ts`](TADA_Playwright/tests/testarena.spec.ts). The test tries to use `login` outside that scope. | Instantiate it in the test or inject it as a fixture. Playwright can list the test, but executing its body would throw `ReferenceError: login is not defined`. A TypeScript type check can catch it earlier. |
| The call to `login()` is commented out; the test is named for sign-in but clicks a logout control. | First test successful sign-in by asserting a signed-in marker. In a separate logout test, set up a signed-in state, log out, and check the return to the sign-in form. |
| The final assertion in the spec and `BasePage.assertElementText()` aren't awaited. | Use `await expect(...)` for Playwright's web assertions, including inside async helpers. Marking a method `async` doesn't automatically await what it starts. |
| `LoginPage.login()` has hard-coded credential defaults. | Pass fake data for the lab. On an authorized test environment, pass a test account from environment variables or CI secrets. Don't commit real credentials or run against the external demo to learn the pattern. |

Prefer fixed values for the lab. On a real shared backend, use unique test identifiers where needed and plan cleanup; random data doesn't isolate tests by itself.

**`pages/basePage.ts`**

```ts
import type { Page } from "@playwright/test";

export default class BasePage {
  readonly page: Page;
  readonly url: string;

  constructor(url: string, page: Page) {
    this.url = url;
    this.page = page;
  }

  async gotoPage(): Promise<void> {
    await this.page.goto(this.url);
  }
}
```

**`pages/loginPage/loginPage.ts`**

```ts
import type { Locator, Page } from "@playwright/test";
import BasePage from "../basePage";

export class LoginPage extends BasePage {
  readonly emailInput: Locator;
  readonly passwordInput: Locator;
  readonly loginButton: Locator;
  readonly loginForm: Locator;

  constructor(page: Page) {
    super("/zaloguj", page);
    this.loginForm = page.getByRole("form", { name: "Sign in" });
    this.emailInput = this.loginForm.getByLabel("Email");
    this.passwordInput = this.loginForm.getByLabel("Password");
    this.loginButton = this.loginForm.getByRole("button", { name: "Sign in" });
  }

  async login(email: string, password: string): Promise<void> {
    await this.emailInput.fill(email);
    await this.passwordInput.fill(password);
    await this.loginButton.click();
  }
}
```

| Syntax | Meaning |
| --- | --- |
| `class LoginPage` / `new LoginPage(page)` | A class describes fields and behavior. `new` constructs an instance for this test's tab. The constructor sets up the fields; it doesn't navigate or find matching elements yet. |
| `this.emailInput` | A field on this instance, not a global variable. `readonly` prevents reassignment in TypeScript after initialization; it doesn't freeze the whole object at runtime. |
| `extends BasePage` / `super("/zaloguj", page)` | A `LoginPage` inherits `url`, `page`, and `gotoPage()`. `super` calls the base constructor before the subclass uses `this`. |
| `: Locator`, `: Page`, `: string` | Type annotations help the editor and type checker; `import type` imports types without loading them at runtime. `Promise<void>` means an async operation completes without a useful return value. |
| `export default` / `export class LoginPage` | The default export is imported without braces (`import BasePage ...`). A named export uses braces (`import { LoginPage } ...`). |
| `async login(...)` | A normal method. TADA uses `login = async (...) => { ... }`, an arrow function stored in an instance field that captures `this`. For `loginPage.login(...)`, either style works. |

Replace the first lab test file with this version. It repeats the happy path using the class and adds a rejection case. This version still uses `setContent()`. Section 6 shows how to call the inherited `gotoPage()` with a relative URL without needing a real server.

**`tests/sign-in.spec.ts`**

```ts
import { expect, test } from "@playwright/test";
import { LoginPage } from "../pages/loginPage/loginPage";
import { practiceLoginHtml } from "./support/practice-login";

test.describe("practice sign-in", () => {
  test.beforeEach(async ({ page }) => {
    await page.setContent(practiceLoginHtml);
  });

  test("shows the signed-in reader", async ({ page }) => {
    const loginPage = new LoginPage(page);
    await loginPage.login("reader@example.test", "practice-only");
    await expect(page.getByRole("status")).toHaveText("Signed in as reader@example.test");
  });

  test("keeps the form open when sign-in is rejected", async ({ page }) => {
    const loginPage = new LoginPage(page);
    await loginPage.login("reader@example.test", "wrong-practice-value");
    await expect(loginPage.loginForm.getByRole("alert")).toHaveText("Invalid practice credentials");
    await expect(loginPage.loginForm).toBeVisible();
  });
});
```

Run the same command as before; expect **2 passed**. Notice why `login()` doesn't assert a successful result: the same action must be usable for a test of rejection. Keeping the expected outcomes in the tests makes the two cases easy to compare.

**Add a type check.** Playwright transpiles TypeScript to run it but doesn't do a full TypeScript check. A command like `--list` doesn't catch TADA's out-of-scope `login` variable. In the standalone lab, `npm install --save-dev typescript @types/node` adds the compiler and Node types. Use this configuration for the lab's default `npm init -y` package and run `npx tsc --noEmit`. It checks your code without writing JavaScript files. `skipLibCheck` skips checking the dependency declaration files themselves; `strict` still applies to your tests and classes.

**`tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "strict": true,
    "types": ["node"],
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["playwright.config.ts", "pages/**/*.ts", "tests/**/*.ts"]
}
```

## 6. Use hooks and fixtures

`test.describe` groups related tests and their hooks. `beforeEach` runs the setup for every test in that group; its `page` is the same one the test receives, but its local variables are not shared. `afterEach` is for per-test cleanup. Don't try to create a single shared `page` in `beforeAll` by requesting the built-in `page`; it is test-scoped. A **fixture** is setup exposed by name: the runner creates it for tests that need it, provides the result, then lets it clean up. `page` and `context` are built-in fixtures. A custom fixture is useful when several files need the same setup and object.

Keep the sign-in tests as they are. Add a logout test that uses a custom fixture instead of a hook. If you later move the sign-in tests to this fixture too, remove their duplicate setup hook.

**`tests/fixtures.ts`**

```ts
import { test as base } from "@playwright/test";
import { LoginPage } from "../pages/loginPage/loginPage";
import { practiceLoginHtml } from "./support/practice-login";

export const test = base.extend<{ loginPage: LoginPage }>({
  loginPage: async ({ page }, use) => {
    const loginPage = new LoginPage(page);
    await page.route(loginPage.url, (route) =>
      route.fulfill({ contentType: "text/html", body: practiceLoginHtml }),
    );
    await loginPage.gotoPage();
    await use(loginPage);
  },
});

export { expect } from "@playwright/test";
```

`test as base` is an import alias so you can name the extended runner `test`. `<{ loginPage: LoginPage }>` declares the name and type you're adding. The similar names describe different operations: `extends BasePage` uses JavaScript's class-inheritance syntax, which TypeScript also supports. `base.extend(...)` is a Playwright method that returns a test function with additional fixtures. TADA doesn't define a `loginPage` fixture; the lab adds one to show how to share setup across specs. The fixture receives its dependency `page`, loads the markup, then hands the object to the test with `await use(...)`. What happens at load time:

1. `page.route()` registers an interception for `/zaloguj`, resolved against `baseURL`.
2. `loginPage.gotoPage()` calls the inherited method, which navigates to `http://practice.test/zaloguj`.
3. Playwright catches that request and `route.fulfill()` supplies the lab HTML instead of contacting a server. Register the route **before** navigating. With a real local app, you would normally drop the interception and point `baseURL` to the running app instead.

Code after `use` is teardown; for example, use `try/finally` to release resources you acquired. Don't close the built-in `page` yourself; the runner owns it. This fixture demonstrates a test double: it exercises browser interactions, not real server-side authentication.

**`tests/sign-out.spec.ts`**

```ts
import { expect, test } from "./fixtures";

test("returns to sign-in after signing out", async ({ page, loginPage }) => {
  await loginPage.login("reader@example.test", "practice-only");
  await expect(page.getByRole("heading", { name: "Account" })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();

  await expect(loginPage.loginForm).toBeVisible();
  await expect(page.getByRole("heading", { name: "Account" })).toBeHidden();
});
```

`npx playwright test --project=chromium` should now give **3 passed**. This test proves it started signed in before asserting that sign-out works. `toBeHidden()` alone also passes if the element never existed, so the positive checks matter. It doesn't depend on a previous test signing in for it. For a real suite that needs authentication as setup, use an authorized test account and, if needed, [Playwright's saved authentication state](https://playwright.dev/docs/auth). Treat state files like credentials: don't commit or publish them. Test the actual sign-in UI separately.

## 7. Read the configuration

Compare the lab's small config to [TADA's actual config](TADA_Playwright/playwright.config.ts). A **project** is a named set of test options; it doesn't have to be a separate repository and can vary by browser, viewport, or environment.

| TADA setting | Effect and practical consequence |
| --- | --- |
| `testDir: "./tests"` | Discovers `.spec.*` and `.test.*` by default in that directory. `--list` shows what actually matched. |
| `projects` and `devices["Desktop Chrome"]` | Only `chromium` is active; the other browser and device examples are commented out. The Desktop Chrome preset uses bundled Chromium unless you configure a branded `channel`. Its project-level `viewport` (`1280x720` in TADA) overrides the top-level `1920x1080` setting. To set the larger viewport, put `viewport` after the device spread inside the project. |
| `use.baseURL` | TADA's URL includes `/zaloguj`. `page.goto("/zaloguj")` resolves from the site's origin; `page.goto("/")` goes to the origin root, not to the base URL's path. Usually put just the origin in `baseURL` and the route in the page object. An absolute URL (as in `example.spec.ts`) doesn't need `baseURL`. |
| `fullyParallel: true`, CI `workers: 1` | The runner can parallelize tests even within a file. CI uses one worker, so tests aren't executed concurrently there. Either way, tests shouldn't depend on a specific order or on shared mutable data. |
| CI `forbidOnly`, CI `retries: 1` | A focused `test.only()` is rejected on CI. A failed test gets one retry on CI but none locally. A pass on retry is evidence of flakiness, not a fix. |
| `reporter: [["json"], ["html"]]` | JSON goes to stdout unless an output file is configured. HTML normally goes in `playwright-report/`; per-test artifacts normally go in `test-results/`. |
| `trace: "on-first-retry"`, `screenshot: "only-on-failure"` | A local TADA run without a retry won't have a trace by default. Use `--trace on` for investigation. The lab uses `retain-on-failure`, so it records a trace for failures without requiring a retry. |
| `testIdAttribute: "data-test"`, `timeout: 30000` | Test IDs use the `data-test` attribute. The 30-second budget applies to each test; changing it is not the same as changing the assertion timeout. |
| Commented `dotenv` and `webServer` examples | TADA doesn't load `.env` or start an app through these blocks. For a real local app, either start it yourself or configure `webServer` with a start command and readiness URL. `baseURL` only resolves URLs; it doesn't start anything. |

## 8. Run and debug tests

Run these commands from the completed lab folder:

| Command | When to use it |
| --- | --- |
| `npx playwright test --list` | Check discovery, titles, and projects without launching a browser. |
| `npx playwright test --project=chromium` | Run the full lab headless (no visible browser window). |
| `npx playwright test tests/sign-in.spec.ts -g "shows the signed-in reader"` | Run one case by file and title. `-g` filters titles by a regular expression. |
| `npx playwright test tests/sign-in.spec.ts --headed` | Watch that file run in a visible browser. |
| `npx playwright test --ui` | Explore and rerun cases interactively, with steps and snapshots. |
| `npx playwright test tests/sign-in.spec.ts --debug` | Open Playwright Inspector to step through actions and examine locators. |
| `npx playwright test tests/sign-in.spec.ts --trace on` | Record a trace even if the run passes. |
| `npx playwright show-report` | Open the HTML report from a prior run. Open a case, then its trace attachment if there is one. |

TADA's [VS Code task](TADA_Playwright/.vscode/tasks.json) is a shortcut for running `tests/testarena.spec.ts` with `--debug` from that project. It isn't required for debugging; the CLI command runs Inspector directly.

**Debug in this order:**

1. Read the first failing line and its error. A missing browser executable calls for the browser install for the **local package version**. `No tests found` calls for checking the working directory, config, file path, and filter. `ERR_CONNECTION_REFUSED` in a `goto()` test usually means the app address is wrong or the server isn't listening.
2. For a locator or assertion failure, run one test in Inspector or open its trace. Inspect the locator, the before/after DOM snapshots, and the call log. On a server-backed app, check the console and network tabs to see whether the click made the expected request.
3. Distinguish the cause. Did the right screen never load, did the locator match zero or multiple elements, or did the app return the wrong result? Fix the cause before increasing timeouts.
4. Rerun the single case, then the full suite. `--repeat-each=5` can expose an intermittent failure. If it only fails in the full parallel suite, look for a shared account, reused data, or bad setup before reducing the worker count.

**Use Codegen as a starting point.** On a server you control, `npx playwright codegen http://localhost:3000` can record actions and suggest locators. The in-memory lab doesn't have a URL to give Codegen. Generated actions aren't a test plan: remove extra clicks, improve the locators, and add a meaningful assertion. Don't record real passwords or share traces or screenshots that contain them.

## 9. Take the suite to CI

CI should reproduce the same test on a clean machine: check out the repository, select a supported Node version, run `npm ci`, install the matching browser, run the tests, and retain failure diagnostics. [TADA's GitHub Actions workflow](TADA_Playwright/.github/workflows/playwright.yml) shows that sequence on Ubuntu and uploads the HTML report even after a test failure unless the run was cancelled. For a Chromium-only suite, `npx playwright install --with-deps chromium` installs just the requested browser and its OS dependencies on Linux. The workflow doesn't provision an app or seed test data.

GitHub discovers workflows in `.github/workflows/` at the repository root, not under `TADA_Playwright/` inside NovelTracker. If you adapt the workflow, set the shell working directory for the actual manifest and tests, and adjust the artifact upload path separately. In a monorepo, the npm install step generally runs at the workspace root, which isn't necessarily the test runner's working directory.

Keep reports and `test-results/` out of version control. Upload reports only where access is appropriate: they can include DOM snapshots, entered data, and requests. In a real test environment, use CI secrets, deterministic or uniquely named test data, and independent cleanup. A browser context isolates client-side state, not a shared test database. Don't point write tests at production.

## 10. Apply it to NovelTracker

Read the [create-novel Gherkin scenarios](spec/features/novels/create-novel.feature) beside the [actual Playwright tests](app/tests/e2e/novels/create-novel.spec.js). NovelTracker uses JavaScript and npm workspaces, not TADA's standalone TypeScript package. Don't port the login example as a NovelTracker requirement: authentication is deferred. The current suite uses small functions rather than classes; the same `Page`, locator, and assertion APIs apply.

| Gherkin or design step | What to look for in the spec |
| --- | --- |
| Open the form and enter details | `gotoCreate(page)` opens `/novels/new` and checks `Author`. `fillDetails(page, ...)` uses labels to enter the required fields. |
| Choose one or more genres | `selectGenres` opens the picker and checks boxes by role and exact name. It's not a native `<select>`. |
| Attach a picture | `setInputFiles(fixture("witcher-cover.jpg"))` uses a file fixture. Here a **file fixture** is test data, not the runner's `page` fixture. |
| Submit and verify the result | Check the success notice or actual validation message. When the browser cannot show persisted state, the API suite checks the API contract. Tests carry `@req:novels#REQ-nnn` in their titles for traceability. |

The [NovelTracker test config](app/tests/playwright.config.js) uses `BASE_URL` or `http://localhost:5173`. Run `npm run test:e2e` from the repository root after the test dependencies and app are ready; the test workspace regenerates image fixtures first. Use [the README](README.md#how-to-run-locally) for app startup and [STATUS.md](STATUS.md) for the current stage. A missing create form in the red phase is an expected product gap, not a reason to loosen a locator.

**Practice without a walkthrough:**

1. Rewrite the first test without looking. Explain aloud why there is no `await` on `getByRole()` but there is one on `.click()` and on `toHaveText()`.
2. Make two wrong-password cases with different strings using a loop that declares one `test()` per value. Give each case its own title. Both should assert the actual error. Why would an empty password test a different path?
3. Change the button text from `Sign in` to `Log in`, run a sign-in test, and inspect the failure trace. Then update the button locator or use its existing test ID as an explicit contract. Avoid arbitrary sleeps.
4. Read one NovelTracker scenario without opening its test. Write an Arrange/Act/Assert outline, pick locators and a user-visible outcome, then compare with the real spec. Don't change frozen scenarios as part of the exercise.

**Self-check:** The locator describes a query; actions resolve it and wait as needed. Empty passwords trigger this form's native `required` validation before the submit handler, unlike a wrong nonempty password. A passing `--list` confirms test discovery, not type correctness or browser behavior. If you can explain each of those distinctions and diagnose your intentional failure from the report, you're ready to start a test from a new scenario.

**Official references:** [Installation](https://playwright.dev/docs/intro), [locators](https://playwright.dev/docs/locators), [assertions](https://playwright.dev/docs/test-assertions), [page objects](https://playwright.dev/docs/pom), [fixtures](https://playwright.dev/docs/test-fixtures), [TypeScript](https://playwright.dev/docs/test-typescript), [trace viewer](https://playwright.dev/docs/trace-viewer), and [CI](https://playwright.dev/docs/ci).
