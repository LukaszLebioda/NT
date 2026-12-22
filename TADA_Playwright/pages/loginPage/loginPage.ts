import { expect, Locator, Page } from "@playwright/test";
import BasePage from "../basePage";

export class LoginPage extends BasePage {
  readonly emailInput: Locator;
  readonly passwordInput: Locator;
  readonly loginButton: Locator;
  readonly loginForm: Locator;

  constructor(page: Page) {
    super("/zaloguj", page);

    this.emailInput = page.locator("#email");
    this.passwordInput = page.locator("#password");
    this.loginButton = page.locator("#login");
    this.loginForm = page.locator(".front-log");
  }

  login = async (email: string = "administrator@testarena.ok", password: string = "sumXQQ72$L"): Promise<void> => {
    await this.emailInput.fill(email);
    await this.passwordInput.fill(password);
    await this.loginButton.click();
  };

  checkLoginPageElements = async () => {
    await expect(this.loginForm).toBeVisible();
  };
}
