import { test, expect } from "@playwright/test";
import { LoginPage } from "../pages/loginPage/loginPage";

test.describe("Example testarena tests", () => {
  test.beforeEach(async ({ page }) => {
    // new LoginPage(page).gotoPage();
    // new LoginPage(page).login();
    const login = new LoginPage(page);
  });

  test("should login to test arena", async ({ page }) => {
    await login.gotoPage();

    await page.locator(".header_logout").click();

    expect(page.locator(".top_avatar_header .user-info small")).not.toBeVisible();
  });
});

// test("should login out", async ({ page }) => {});
