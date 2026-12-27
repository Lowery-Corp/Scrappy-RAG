import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";

const base = process.env.SCRAPPY_LIVE_BASE_URL;
if (!base) throw new Error("Set SCRAPPY_LIVE_BASE_URL to the deployed site URL");

const origin = new URL(base).origin;
const screenshotDir = process.env.SCRAPPY_SCREENSHOT_DIR;
const mockAnonymousSession = process.env.SCRAPPY_LIVE_MOCK_AUTH === "1";
if (screenshotDir) await mkdir(screenshotDir, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.SCRAPPY_TEST_CHROME,
  args: ["--no-sandbox"],
});

try {
  for (const [device, viewport] of Object.entries({
    desktop: { width: 1440, height: 900 },
    mobile: { width: 390, height: 844 },
  })) {
    let lastError;
    for (let attempt = 1; attempt <= 4; attempt++) {
      const context = await browser.newContext({ viewport });
      try {
        const page = await context.newPage();
        if (mockAnonymousSession) {
          await page.route("**/api/v1/auth/me", (route) => route.fulfill({
            status: 401,
            contentType: "application/json",
            body: JSON.stringify({ detail: "Unauthorized" }),
          }));
        }
        const errors = [];
        page.on("pageerror", (error) => errors.push(`JavaScript: ${error.message}`));
        page.on("console", (message) => {
          if (message.type() === "error" && /CORS|ERR_|SSL|certificate/i.test(message.text())) {
            errors.push(`Browser console: ${message.text()}`);
          }
        });
        page.on("requestfailed", (request) => {
          errors.push(`Request failed: ${request.method()} ${request.url()} (${request.failure()?.errorText})`);
        });
        page.on("response", (response) => {
          if (response.status() >= 500) {
            errors.push(`Server error: ${response.status()} ${response.url()}`);
          }
        });

        const authCheck = page.waitForResponse(
          (response) => new URL(response.url()).pathname === "/api/v1/auth/me",
          { timeout: 12000 },
        ).catch(() => null);
        const aboutResponse = await page.goto(`${origin}/about`, { waitUntil: "domcontentloaded" });
        assert.equal(aboutResponse?.status(), 200, `${device}: About did not load`);
        assert.equal((await authCheck)?.status(), 401,
          `${device}: anonymous session check failed; ${errors.join("; ")}`);
        await page.getByRole("heading", { level: 1, name: "From scattered files to clearer answers." }).waitFor();
        await page.getByRole("link", { name: /Create an account/ }).waitFor();
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true,
          `${device}: About overflows horizontally`);
        if (screenshotDir) await page.screenshot({ path: join(screenshotDir, `about-${device}.png`), fullPage: true });

        if (device === "mobile") {
          await page.getByRole("button", { name: "Open menu" }).click();
          await page.getByRole("button", { name: "Close menu" }).waitFor();
          await page.getByRole("button", { name: "Close menu" }).click();
          await page.getByRole("button", { name: "Open menu" }).waitFor();
        }

        await page.getByRole("link", { name: /Create an account/ }).click();
        await page.getByRole("heading", { level: 1, name: "Create your account" }).waitFor();
        await page.getByLabel("Username").fill("ui-smoke@example.invalid");
        await page.getByLabel("Password", { exact: true }).fill("Password1!");
        await page.getByLabel("Confirm Password").fill("Different1!");
        await page.getByRole("button", { name: "Create Account" }).click();
        await page.getByRole("alert").getByText("Passwords don't match").waitFor();
        await page.getByRole("link", { name: "Sign in here" }).click();
        await page.getByRole("heading", { level: 1, name: "Welcome back" }).waitFor();
        assert.equal(await page.getByRole("button", { name: "Sign in", exact: true }).isEnabled(), true);

        await page.goto(`${origin}/store`, { waitUntil: "domcontentloaded" });
        await page.getByRole("heading", { level: 1, name: "Welcome back" }).waitFor();
        assert.equal(new URL(page.url()).pathname, "/user/login", `${device}: protected route did not redirect`);
        assert.deepEqual(errors, [], `${device}: browser or network errors`);
        console.log(`PASS live ${device}: About, account form, navigation, protected route, and network`);
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        console.warn(`Live ${device} attempt ${attempt}/4 failed: ${error.message}`);
        if (attempt < 4) await new Promise((resolve) => setTimeout(resolve, 10000));
      } finally {
        await context.close();
      }
    }
    if (lastError) {
      console.error(`::error::Production ${device} UI smoke failed: ${lastError.message.replaceAll("\n", " ")}`);
      throw lastError;
    }
  }
} finally {
  await browser.close();
}
