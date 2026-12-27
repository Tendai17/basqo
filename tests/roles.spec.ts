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
