# What has been done so far...

## 1. Set up Playwright

```bash
mkdir playwright-lab
cd playwright-lab
npm init -y
npm install --save-dev @playwright/test
npx playwright install chromium
```

---

---

---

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

| Use                      | Example                                                           | Why                                                                                                                                                                             |
| ------------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Role and accessible name | `page.getByRole("button", { name: "Sign in", exact: true })`      | Describes the control the user interacts with. A button's accessible name may come from visible text or an accessibility label.                                                 |
| Associated label         | `page.getByLabel("Password")`                                     | Reads the input through its label. A password input doesn't have an implicit `textbox` role, so the label is the better choice.                                                 |
| Text content             | `page.getByText("Invalid practice credentials", { exact: true })` | Useful for non-interactive content. The locator doesn't assert visibility on its own. Use a role such as `heading` or `alert` when it better describes what you're looking for. |
| Deliberate test ID       | `page.getByTestId("login-submit")`                                | Use a stable test contract when a user-facing locator isn't suitable. The lab and TADA look for `data-test`; the Playwright default is `data-testid`.                           |
| CSS fallback             | `page.locator("#email")`                                          | How TADA finds the email field. Stable IDs can be fine; avoid selectors that depend on long CSS chains or incidental layout.                                                    |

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

| Base method                                                                            | What the original does                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`gotoPage()`](TADA_Playwright/pages/basePage.ts#L12-L14)                              | Awaits `this.page.goto(this.url)` in the stored tab. When called on a `LoginPage`, `this.url` is `/zaloguj`, and Playwright resolves it against `baseURL`. `Promise<void>` means the caller can await completion, but the wrapper doesn't return the navigation response or assert that the login form appeared.                                                                                                                                                           |
| [`assertElementText(selector, textToHave)`](TADA_Playwright/pages/basePage.ts#L16-L18) | Builds a locator for the supplied selector and starts a retrying text assertion. The source is missing `await` on `expect(...).toHaveText(...)`. The method being `async` doesn't make the outer call wait for the assertion unless the method awaits or returns it.                                                                                                                                                                                                       |
| [`randomString(len, type)`](TADA_Playwright/pages/basePage.ts#L20-L31)                 | Plain JavaScript data generation, unrelated to the browser. It lowercases `type`, then draws an index from `0..9` for `"number"`, `10..61` for `"letters"`, or `0..61` otherwise. `<< 0` truncates the nonnegative random value to an integer; `String.fromCharCode` maps the resulting ranges to `0-9`, `A-Z`, and `a-z`. For a positive integer `len`, the loop appends that many characters. No discovered test calls it; a random value is not a uniqueness guarantee. |

**[`LoginPage`](TADA_Playwright/pages/loginPage/loginPage.ts) adds login-specific behavior.** `export class LoginPage extends BasePage` is a named export, so the spec uses `import { LoginPage } ...` with braces. `extends BasePage` means `LoginPage` inherits the fields and methods of `BasePage`. The subclass first calls `super("/zaloguj", page)` because the parent constructor expects the route first and the tab second. It initializes the **same instance**, before the subclass assigns its own fields. A `LoginPage` **is a** `BasePage` and **has a** Playwright `Page`; it isn't a subclass of Playwright's `Page`.

| Login member                                                                                                     | What the original does                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`emailInput`, `passwordInput`, `loginButton`, `loginForm`](TADA_Playwright/pages/loginPage/loginPage.ts#L5-L17) | Hold `Locator` objects created with `page.locator(...)`. `#email`, `#password`, and `#login` match IDs; `.front-log` matches a CSS class. These are lazy queries, so the constructor doesn't need to be on the sign-in screen yet. They don't live in the empty selectors file.                                                                                                              |
| [`login(email, password)`](TADA_Playwright/pages/loginPage/loginPage.ts#L19-L23)                                 | Fills the two inputs and then clicks Submit. Each action is awaited in order. The arrow-function field (`login = async (...) => { ... }`) captures the instance's `this`; `gotoPage()` is instead a regular inherited method. The presence of hard-coded defaults doesn't make them appropriate test data. Pass the lab values or use an authorized test account in a real test environment. |
| [`checkLoginPageElements()`](TADA_Playwright/pages/loginPage/loginPage.ts#L25-L27)                               | Awaits one assertion: the `.front-log` form is visible. Despite the plural name, it doesn't check all inputs, and it doesn't prove sign-in succeeded.                                                                                                                                                                                                                                        |

The three sample spec styles are different on purpose: `example.spec.ts` uses locators directly, the TestArena exercise tries to share interactions in a class, and TodoMVC shares setup in plain helper functions. A class is useful when a screen has reusable behavior. For a short test, calling `page` directly can be clearer.

### Refactor the lab

Use the original's mistakes as a checklist when moving the lab's first test into a page object:

| What the code does today                                                                                                                                                                        | What to do in a test you write                                                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `const login = new LoginPage(page)` lives inside the `beforeEach` callback in [`testarena.spec.ts`](TADA_Playwright/tests/testarena.spec.ts). The test tries to use `login` outside that scope. | Instantiate it in the test or inject it as a fixture. Playwright can list the test, but executing its body would throw `ReferenceError: login is not defined`. A TypeScript type check can catch it earlier.      |
| The call to `login()` is commented out; the test is named for sign-in but clicks a logout control.                                                                                              | First test successful sign-in by asserting a signed-in marker. In a separate logout test, set up a signed-in state, log out, and check the return to the sign-in form.                                            |
| The final assertion in the spec and `BasePage.assertElementText()` aren't awaited.                                                                                                              | Use `await expect(...)` for Playwright's web assertions, including inside async helpers. Marking a method `async` doesn't automatically await what it starts.                                                     |
| `LoginPage.login()` has hard-coded credential defaults.                                                                                                                                         | Pass fake data for the lab. On an authorized test environment, pass a test account from environment variables or CI secrets. Don't commit real credentials or run against the external demo to learn the pattern. |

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

| Syntax                                         | Meaning                                                                                                                                                                                           |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `class LoginPage` / `new LoginPage(page)`      | A class describes fields and behavior. `new` constructs an instance for this test's tab. The constructor sets up the fields; it doesn't navigate or find matching elements yet.                   |
| `this.emailInput`                              | A field on this instance, not a global variable. `readonly` prevents reassignment in TypeScript after initialization; it doesn't freeze the whole object at runtime.                              |
| `extends BasePage` / `super("/zaloguj", page)` | A `LoginPage` inherits `url`, `page`, and `gotoPage()`. `super` calls the base constructor before the subclass uses `this`.                                                                       |
| `: Locator`, `: Page`, `: string`              | Type annotations help the editor and type checker; `import type` imports types without loading them at runtime. `Promise<void>` means an async operation completes without a useful return value. |
| `export default` / `export class LoginPage`    | The default export is imported without braces (`import BasePage ...`). A named export uses braces (`import { LoginPage } ...`).                                                                   |
| `async login(...)`                             | A normal method. TADA uses `login = async (...) => { ... }`, an arrow function stored in an instance field that captures `this`. For `loginPage.login(...)`, either style works.                  |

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
    await page.route(loginPage.url, (route) => route.fulfill({ contentType: "text/html", body: practiceLoginHtml }));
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

| TADA setting                                               | Effect and practical consequence                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `testDir: "./tests"`                                       | Discovers `.spec.*` and `.test.*` by default in that directory. `--list` shows what actually matched.                                                                                                                                                                                                                                                               |
| `projects` and `devices["Desktop Chrome"]`                 | Only `chromium` is active; the other browser and device examples are commented out. The Desktop Chrome preset uses bundled Chromium unless you configure a branded `channel`. Its project-level `viewport` (`1280x720` in TADA) overrides the top-level `1920x1080` setting. To set the larger viewport, put `viewport` after the device spread inside the project. |
| `use.baseURL`                                              | TADA's URL includes `/zaloguj`. `page.goto("/zaloguj")` resolves from the site's origin; `page.goto("/")` goes to the origin root, not to the base URL's path. Usually put just the origin in `baseURL` and the route in the page object. An absolute URL (as in `example.spec.ts`) doesn't need `baseURL`.                                                         |
| `fullyParallel: true`, CI `workers: 1`                     | The runner can parallelize tests even within a file. CI uses one worker, so tests aren't executed concurrently there. Either way, tests shouldn't depend on a specific order or on shared mutable data.                                                                                                                                                             |
| CI `forbidOnly`, CI `retries: 1`                           | A focused `test.only()` is rejected on CI. A failed test gets one retry on CI but none locally. A pass on retry is evidence of flakiness, not a fix.                                                                                                                                                                                                                |
| `reporter: [["json"], ["html"]]`                           | JSON goes to stdout unless an output file is configured. HTML normally goes in `playwright-report/`; per-test artifacts normally go in `test-results/`.                                                                                                                                                                                                             |
| `trace: "on-first-retry"`, `screenshot: "only-on-failure"` | A local TADA run without a retry won't have a trace by default. Use `--trace on` for investigation. The lab uses `retain-on-failure`, so it records a trace for failures without requiring a retry.                                                                                                                                                                 |
| `testIdAttribute: "data-test"`, `timeout: 30000`           | Test IDs use the `data-test` attribute. The 30-second budget applies to each test; changing it is not the same as changing the assertion timeout.                                                                                                                                                                                                                   |
| Commented `dotenv` and `webServer` examples                | TADA doesn't load `.env` or start an app through these blocks. For a real local app, either start it yourself or configure `webServer` with a start command and readiness URL. `baseURL` only resolves URLs; it doesn't start anything.                                                                                                                             |

## 8. Run and debug tests

Run these commands from the completed lab folder:

| Command                                                                     | When to use it                                                                                 |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `npx playwright test --list`                                                | Check discovery, titles, and projects without launching a browser.                             |
| `npx playwright test --project=chromium`                                    | Run the full lab headless (no visible browser window).                                         |
| `npx playwright test tests/sign-in.spec.ts -g "shows the signed-in reader"` | Run one case by file and title. `-g` filters titles by a regular expression.                   |
| `npx playwright test tests/sign-in.spec.ts --headed`                        | Watch that file run in a visible browser.                                                      |
| `npx playwright test --ui`                                                  | Explore and rerun cases interactively, with steps and snapshots.                               |
| `npx playwright test tests/sign-in.spec.ts --debug`                         | Open Playwright Inspector to step through actions and examine locators.                        |
| `npx playwright test tests/sign-in.spec.ts --trace on`                      | Record a trace even if the run passes.                                                         |
| `npx playwright show-report`                                                | Open the HTML report from a prior run. Open a case, then its trace attachment if there is one. |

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

| Gherkin or design step          | What to look for in the spec                                                                                                                                                                                    |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Open the form and enter details | `gotoCreate(page)` opens `/novels/new` and checks `Author`. `fillDetails(page, ...)` uses labels to enter the required fields.                                                                                  |
| Choose one or more genres       | `selectGenres` opens the picker and checks boxes by role and exact name. It's not a native `<select>`.                                                                                                          |
| Attach a picture                | `setInputFiles(fixture("witcher-cover.jpg"))` uses a file fixture. Here a **file fixture** is test data, not the runner's `page` fixture.                                                                       |
| Submit and verify the result    | Check the success notice or actual validation message. When the browser cannot show persisted state, the API suite checks the API contract. Tests carry `@req:novels#REQ-nnn` in their titles for traceability. |

The [NovelTracker test config](app/tests/playwright.config.js) uses `BASE_URL` or `http://localhost:5173`. Run `npm run test:e2e` from the repository root after the test dependencies and app are ready; the test workspace regenerates image fixtures first. Use [the README](README.md#how-to-run-locally) for app startup and [STATUS.md](STATUS.md) for the current stage. A missing create form in the red phase is an expected product gap, not a reason to loosen a locator.

**Practice without a walkthrough:**

1. Rewrite the first test without looking. Explain aloud why there is no `await` on `getByRole()` but there is one on `.click()` and on `toHaveText()`.
2. Make two wrong-password cases with different strings using a loop that declares one `test()` per value. Give each case its own title. Both should assert the actual error. Why would an empty password test a different path?
3. Change the button text from `Sign in` to `Log in`, run a sign-in test, and inspect the failure trace. Then update the button locator or use its existing test ID as an explicit contract. Avoid arbitrary sleeps.
4. Read one NovelTracker scenario without opening its test. Write an Arrange/Act/Assert outline, pick locators and a user-visible outcome, then compare with the real spec. Don't change frozen scenarios as part of the exercise.

**Self-check:** The locator describes a query; actions resolve it and wait as needed. Empty passwords trigger this form's native `required` validation before the submit handler, unlike a wrong nonempty password. A passing `--list` confirms test discovery, not type correctness or browser behavior. If you can explain each of those distinctions and diagnose your intentional failure from the report, you're ready to start a test from a new scenario.

**Official references:** [Installation](https://playwright.dev/docs/intro), [locators](https://playwright.dev/docs/locators), [assertions](https://playwright.dev/docs/test-assertions), [page objects](https://playwright.dev/docs/pom), [fixtures](https://playwright.dev/docs/test-fixtures), [TypeScript](https://playwright.dev/docs/test-typescript), [trace viewer](https://playwright.dev/docs/trace-viewer), and [CI](https://playwright.dev/docs/ci).
