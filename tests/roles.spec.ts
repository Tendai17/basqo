import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
test("Public Quick Jobs and permanent signup routes on mobile and desktop", async ({
  page,
}) => {
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/quick-jobs");
    await expect(
      page.getByRole("link", { name: "Find someone now" }),
    ).toHaveAttribute("href", /signup\/client/);
    await expect(
      page.getByRole("link", { name: "Receive Quick Jobs" }),
    ).toHaveAttribute("href", /signup\/provider/);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toEqual(width);
    await page.screenshot({
      animations: "disabled",
      path: "test-results/public-quick-" + width + ".png",
    });
  }
  const manifest = await (
    await page.request.get("/manifest.webmanifest")
  ).json();
  expect(manifest.shortcuts[0].url).toBe("/quick-jobs");
  await page.getByText("Find someone now").click();
  await expect(page.locator("h1")).toHaveText(
    "Find the right person for the job.",
  );
  await page.goto("/signup/provider");
  await expect(page.locator("h1")).toHaveText(
    "Turn your skills into opportunities.",
  );
});
async function submit(
  page: Page,
  email: string,
  password: string,
  button: string,
) {
  if (button === "Create account")
    await page.getByRole("checkbox", { name: /I confirm/ }).check();
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(password);
  await page
    .locator("form")
    .getByRole("button", { name: button, exact: true })
    .click();
}
for (const side of ["client", "provider"])
  test(side + " login, wrong portal, session and logout", async ({ page }) => {
    const other = side === "client" ? "provider" : "client",
      email = randomUUID() + "@example.org",
      pass = randomUUID();
    await page.goto("/signup/" + side);
    await submit(page, email, pass, "Create account");
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await expect(page.getByText("Individual", { exact: true })).toBeVisible();
    await page.goto("/account");
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page.locator(".hero")).toBeVisible();
    await page.goto("/login/" + other);
    await submit(page, email, pass, "Sign in");
    await expect(page.getByRole("alert")).toContainText(
      "This account is registered as a " +
        side +
        ". Please sign in through the " +
        side +
        " portal.",
    );
    await page.getByRole("alert").getByRole("link").click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      new RegExp(side + " sign in", "i"),
    );
    await submit(page, email, pass, "Sign in");
    await expect(page.getByText("Individual", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText("Individual", { exact: true })).toBeVisible();
    await page.goto(side === "provider" ? "/services" : "/jobs");
    await expect(page).toHaveURL(
      new RegExp("/" + (side === "client" ? "hire" : "work") + "$"),
    );
    await page.goto("/join/" + other);
    await expect(page).toHaveURL(
      new RegExp("/" + (side === "client" ? "hire" : "work") + "$"),
    );
    await page.goto("/" + other + "/quick-jobs");
    await expect(page).toHaveURL(new RegExp("/" + side + "/quick-jobs$"));
    await page.goto("/account");
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page.locator(".hero")).toBeVisible();
    await page.goBack();
    await expect(page.getByText(email)).toHaveCount(0);
    expect((await (await page.request.get("/api/state")).json()).me).toBeNull();
  });

test("copied links, cloned storage and sign-out stay isolated in one browser", async ({
  context,
  page,
}) => {
  test.setTimeout(60000);
  const provider = await context.newPage(),
    second = await context.newPage();
  const email = randomUUID() + "@example.org",
    password = randomUUID();
  const other = randomUUID() + "@example.org";
  async function register(p: Page, side: string, name: string) {
    await p.goto("/signup/" + side);
    await submit(p, name, password, "Create account");
    await p.getByRole("button", { name: "Verify", exact: true }).click();
    await expect(p.getByText("Individual", { exact: true })).toBeVisible();
    await p.goto("/account");
    await expect(p.getByText(name, { exact: true })).toBeVisible();
  }
  const logout = (p: Page) =>
    p.getByRole("button", { name: "Sign out", exact: true }).click();
  await register(page, "client", email);
  await provider.goto(page.url());
  await expect(provider.getByText(email, { exact: true })).toHaveCount(0);
  await register(provider, "provider", other);
  await page.reload();
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  // Reproduce sessionStorage cloning, including a duplicated browser tab.
  const original = await page.evaluate(() =>
    sessionStorage.getItem("basqo.tab")!,
  );
  await second.goto("/");
  await second.evaluate(
    (value) => sessionStorage.setItem("basqo.tab", value),
    original,
  );
  await second.goto(page.url());
  await expect(
    second.getByRole("link", { name: "Join free" }).first(),
  ).toBeVisible();
  expect(
    await second.evaluate(() => sessionStorage.getItem("basqo.tab")),
  ).not.toEqual(original);
  await logout(page);
  await expect(page.locator(".hero")).toBeVisible();
  await provider.reload();
  await expect(provider.getByText(other, { exact: true })).toBeVisible();
  async function login(p: Page) {
    await p.goto("/login/client");
    await submit(p, email, password, "Sign in");
    await expect(p.getByText("Individual", { exact: true })).toBeVisible();
    await p.goto("/account");
    await expect(p.getByText(email, { exact: true })).toBeVisible();
  }
  await login(page);
  await login(second);
  await logout(page);
  await expect(page.locator(".hero")).toBeVisible();
  await second.reload();
  await expect(second.getByText(email, { exact: true })).toBeVisible();
  await login(page);
  await page.getByText("Devices and privacy").click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Sign out everywhere" }).click();
  await expect(page.locator(".hero")).toBeVisible();
  await second.reload();
  await expect(
    second.getByRole("link", { name: "Join free" }).first(),
  ).toBeVisible();
  await provider.reload();
  await expect(provider.getByText(other, { exact: true })).toBeVisible();
});

test("permanent signup, safe duplicate response and four independent identities", async ({
  page,
  context,
}) => {
  test.setTimeout(60000);
  const tabs = [
    page,
    await context.newPage(),
    await context.newPage(),
    await context.newPage(),
  ];
  const emails = tabs.map(() => randomUUID() + "@example.org");
  const roles = ["client", "provider", "provider", "client"];
  const password = randomUUID();
  await page.setViewportSize({ width: 360, height: 850 });
  await page.goto("/signup");
  await expect(
    page.getByRole("heading", { name: "How would you like to use Basqo?" }),
  ).toBeVisible();
  await expect(
    page.getByText(/Each email address can only be registered/),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/registration-choice.png",
    fullPage: true,
  });
  for (const [i, p] of tabs.entries()) {
    await p.goto("/signup/" + roles[i]);
    if (i === 1) {
      await submit(p, emails[0].toUpperCase(), password, "Create account");
      const notice = p
        .getByRole("status")
        .filter({ hasText: /account may already exist/ });
      await expect(notice).toBeVisible();
      await expect(notice).not.toContainText(/client|provider/i);
      await expect(
        notice.getByRole("link", { name: "Sign in", exact: true }),
      ).toBeVisible();
      await expect(
        notice.getByRole("link", { name: "Forgot password?" }),
      ).toBeVisible();
      await notice.getByRole("link", { name: "Use another email" }).click();
      await expect(p.locator("[name=email]")).toHaveValue("");
    }
    await submit(p, emails[i], password, "Create account");
    await p.getByRole("button", { name: "Verify", exact: true }).click();
    await expect(p.getByText("Individual", { exact: true })).toBeVisible();
    await p.goto("/account");
    await expect(p.getByText(emails[i], { exact: true })).toBeVisible();
  }
  await tabs[1].getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(tabs[1].locator(".hero")).toBeVisible();
  for (const i of [0, 2, 3]) {
    await tabs[i].reload();
    await expect(tabs[i].getByText(emails[i], { exact: true })).toBeVisible();
  }
});
