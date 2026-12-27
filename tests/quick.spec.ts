import { test, expect, type BrowserContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
const origin = "http://localhost:3100";
async function setup(ctx: BrowserContext, provider: boolean) {
  const call = async (path: string, data: object) => {
    const res = await ctx.request.post(origin + "/api/" + path, {
      data,
      headers: {
        Origin: origin,
        "X-Basqo": "1",
        "Idempotency-Key": randomUUID(),
      },
    });
    expect(res.ok(), await res.text()).toBeTruthy();
    return res.json();
  };
  const { code } = await call("auth/join", {
    name: "Tester",
    side: provider ? "provider" : "client",
    email: randomUUID() + "@example.org",
    password: randomUUID(),
  });
  await call("auth/verify", { code });
  const common = {
    display: provider ? "Test photographer" : "Test client",
    given: "Test",
    surname: "Example",
    town: "Harare",
    languages: "English",
    type: "Individual",
    mode: "Both",
  };
  if (provider)
    await call("profile/provider", {
      ...common,
      title: "Photographer",
      skills: "Photo editing,Food photography,Product photography",
      services: "Restaurant photos",
      category: "Photography",
      experience: "3 years",
      unit: "per job",
      rate: 45,
      bio: "Test provider",
      area: "Avondale",
      schedule: "Daily",
    });
  else await call("profile/client", common);
}
test("mobile Quick Jobs · separate authenticated sessions", async ({
  browser,
}) => {
  test.setTimeout(90000);
  const a = await browser.newContext({
      viewport: { width: 360, height: 840 },
      permissions: [],
    }),
    b = await browser.newContext({ viewport: { width: 390, height: 880 } });
  await setup(a, false);
  await setup(b, true);
  const client = await a.newPage(),
    provider = await b.newPage();
  for (const page of [client, provider]) {
    page.on("pageerror", (e) => console.log(e.message));
    page.on("response", async (r) => {
      if (r.status() >= 400 && r.url().includes("/api/"))
        console.log(r.url(), await r.text().catch(() => ""));
    });
  }
  await provider.goto(origin + "/work");
  await provider.locator(".mobileNav .bolt").click();
  await expect(provider).toHaveURL(/provider\/quick-jobs$/);
  await expect(provider.getByText("Post a job")).toHaveCount(0);
  await provider.screenshot({
    animations: "disabled",
    path: "test-results/provider-hub.png",
  });
  await provider.getByText("Set availability").click();
  await provider.getByText("Save availability").click();
  await expect(
    provider.getByText("Available now", { exact: true }),
  ).toBeVisible();
  await client.goto(origin + "/hire");
  await client.locator(".mobileNav .bolt").click();
  await expect(client).toHaveURL(/client\/quick-jobs$/);
  await expect(client.getByText("List a service")).toHaveCount(0);
  await client.screenshot({
    animations: "disabled",
    path: "test-results/client-hub.png",
  });
  await client.getByRole("link", { name: "Find help now" }).click();
  const title = "Menu " + randomUUID().slice(0, 6);
  await client.locator("[name=title]").fill(title);
  await client
    .locator("[name=scope]")
    .fill("Photograph my restaurant menu in Avondale");
  await client.getByText("Use suggestions").click();
  await client.getByText("Use my location").click();
  await expect(client.getByText(/Location unavailable/)).toBeVisible();
  await client.locator("[name=cents]").fill("50");
  await client.getByText("Review request").click();
  await client.getByText("Find available professionals").click();
  await expect(client.locator("h1")).toHaveText("Finding professionals");
  await expect(provider.locator(".mobileNav .bolt .count")).toBeVisible();
  await provider.getByRole("heading", { name: title }).first().click();
  await provider.getByText("Considering this job").click();
  await expect(client.locator(".qcounts>div").nth(2).locator("b")).toHaveText(
    "1",
  );
  await provider.getByText("Make counteroffer").click();
  await provider.locator("dialog [name=cents]").fill("60");
  await provider.locator("dialog [name=note]").fill("Transport included.");
  await provider.locator("dialog [name=eta]").fill("15 min");
  await provider.getByText("Send offer").click();
  await expect(client.getByText("Transport included.").first()).toBeVisible();
  await client.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations === 1)
        .map((a) => a.finished),
    ),
  );
  await client.screenshot({ fullPage: true, path: "test-results/quick.png" });
  for (const p of [client, provider])
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
      p.viewportSize()!.width,
    );
  await client.getByText("Negotiate", { exact: true }).click();
  await client.locator("dialog [name=cents]").fill("55");
  await client.getByText("Send counteroffer").click();
  await expect(provider.locator(".qoffer")).toContainText("55.00");
  await provider.getByText("Negotiate", { exact: true }).click();
  await provider.getByText("Accept current terms").click();
  await client.getByText("Review hire").click();
  await client.getByText(/Confirm hire ·/).click();
  await expect(client.getByText("Hire confirmed")).toBeVisible();
  await provider.getByText("Open agreement").click();
  await expect(provider.getByText("Hire confirmed")).toBeVisible();
  expect(provider.url()).toEqual(client.url());
  for (const [i, page] of [client, provider].entries()) {
    await page.goto(origin + "/quick-jobs");
    await expect(page.locator(".mobileNav .bolt .count")).toHaveCount(0);
    await expect(page.getByText("Open agreement").first()).toBeVisible();
    await page.setViewportSize({ width: 1366, height: 940 });
    await expect(page.locator(".desktopNav a")).toHaveCount(8);
    await page.screenshot({
      animations: "disabled",
      path: "test-results/portal-" + i + ".png",
    });
    await page.goto(origin + (i ? "/hire" : "/work"));
    await expect(page).toHaveURL(new RegExp(i ? "/work$" : "/hire$"));
  }
  await a.close();
  await b.close();
});
test("Account photos and notification settings persist after reload", async ({
  page,
  context,
}) => {
  await setup(context, true);
  await page.goto("/account");
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "avatar.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        "base64",
      ),
    });
  await page.getByRole("button", { name: "Upload image" }).click();
  const photo = page.locator(".mediaGrid img");
  await expect(photo).toBeVisible();
  await page.getByText("Notification preferences", { exact: true }).click();
  await page.getByText("Vibration", { exact: true }).click();
  await expect(page.getByLabel("Vibration")).toBeChecked();
  await page.reload();
  await expect(photo).toBeVisible();
  await expect
    .poll(() => photo.evaluate((n) => (n as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  await page.getByText("Notification preferences", { exact: true }).click();
  await expect(page.getByLabel("Vibration")).toBeChecked();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(photo).toHaveCount(0);
});
