import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
const origin = "http://localhost:3100";
async function setup(page: Page, provider: boolean) {
  await page.goto("/");
  await expect(page.locator(".hero")).toBeVisible();
  const selector = await page.evaluate(() =>
    sessionStorage.getItem("basqo.tab")!,
  );
  const call = async (path: string, data: object) => {
    const res = await page.request.post(origin + "/api/" + path, {
      data,
      headers: {
        Origin: origin,
        "X-Basqo": "1",
        "X-Basqo-Tab": selector,
        "Idempotency-Key": randomUUID(),
      },
    });
    expect(res.ok(), await res.text()).toBeTruthy();
    return res.json();
  };
  const { code } = await call("auth/join", {
    confirmed: true,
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
  return call;
}
test("mobile Quick Jobs · separate authenticated sessions", async ({
  browser,
}) => {
  test.setTimeout(90000);
  const a = await browser.newContext({
    viewport: { width: 360, height: 840 },
    permissions: [],
  });
  // Both tabs share every cookie and the same localStorage.
  const client = await a.newPage(),
    provider = await a.newPage();
  await provider.setViewportSize({ width: 390, height: 880 });
  await setup(client, false);
  await setup(provider, true);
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
  await client.getByText("Continue", { exact: true }).click();
  await client
    .locator("summary")
    .filter({ hasText: "Location and radius" })
    .click();
  await client.getByText("Use my location").click();
  await expect(client.getByText(/Location unavailable/)).toBeVisible();
  await client.getByText("Continue", { exact: true }).click();
  await client.locator("[name=cents]").fill("50");
  await client.getByText("Review request").click();
  await client.getByText("Find professionals").click();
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
  const agreement = client.url();
  expect(provider.url()).toEqual(agreement);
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
  // Reopen the agreement in both tabs and complete the job.
  for (const p of [client, provider]) {
    await p.goto(agreement);
    await expect(p.getByText("Hire confirmed")).toBeVisible();
    const [download] = await Promise.all([
      p.waitForEvent("download"),
      p.getByRole("button", { name: "Download PDF" }).click(),
    ]);
    expect(
      (await readFile(await download.path())).subarray(0, 5).toString(),
    ).toBe("%PDF-");
  }
  const message = "Here is the final brief for " + title;
  await client.getByLabel("Message", { exact: true }).fill(message);
  await client.getByRole("button", { name: "Send message" }).click();
  await expect(provider.getByText(message, { exact: true })).toBeVisible({
    timeout: 10000,
  });
  provider.once("dialog", (dialog) => dialog.accept());
  await provider.getByRole("button", { name: "Start work" }).click();
  await provider
    .locator("summary")
    .filter({ hasText: "Submit delivery" })
    .click();
  const form = provider
    .locator("details[open]")
    .filter({ hasText: "Submit delivery" });
  await form.getByLabel("Details").fill("Restaurant menu photos delivered.");
  await form.getByRole("button", { name: "Submit delivery" }).click();
  client.once("dialog", (dialog) => dialog.accept());
  await client.getByRole("button", { name: "Approve completion" }).click();
  for (const p of [client, provider])
    await expect(
      p.locator(".pill").filter({ hasText: /^completed$/ }),
    ).toBeVisible({
      timeout: 10000,
    });
  await provider.goto(origin + "/account");
  await provider.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(provider.locator(".hero")).toBeVisible();
  await client.reload();
  await expect(
    client.locator(".pill").filter({ hasText: /^completed$/ }),
  ).toBeVisible();
  await a.close();
});
test("Account photos and notification settings persist after reload", async ({
  page,
}) => {
  await setup(page, true);
  await page.goto("/account");
  await page.locator("input[type=file]").setInputFiles({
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
test("flexible remote project · mobile draft recovery in a different device timezone", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 375, height: 866 },
    timezoneId: "America/Los_Angeles",
  });
  const page = await context.newPage();
  await setup(page, false);
  await page.goto("/jobs/new/quick");
  const proceed = () =>
    page.getByRole("button", { name: "Continue", exact: true }).click();
  await proceed();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await page.locator("[name=title]").fill("Business website");
  await page.locator("[name=scope]").fill("A clean good website");
  await page.getByText("Use suggestions").click();
  await page.getByText("Improve my request").click();
  await page.getByText("Include", { exact: true }).first().click();
  await page.getByText("Use brief").click();
  await proceed();
  await page
    .getByRole("group", { name: "Urgency" })
    .getByText("Flexible")
    .click();
  await page.getByText("Custom deadline", { exact: true }).click();
  await expect(
    page.getByRole("group", { name: "Work duration" }).getByLabel("Days"),
  ).toHaveValue("14");
  await expect(
    page.getByRole("group", { name: "Search duration" }).getByLabel("Days"),
  ).toHaveValue("02");
  await expect(
    page.getByText("Project duration", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Draft saved")).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText("Offline · Keep this tab open")).toBeVisible();
  await page
    .getByRole("group", { name: "Work duration" })
    .getByLabel("Days")
    .fill("15");
  await context.setOffline(false);
  await expect(page.getByText("Draft saved")).toBeVisible();
  await page.getByText("Save and exit").click();
  await page.waitForURL(/client\/quick-jobs/);
  await page.reload();
  await page.getByText("Resume unfinished request").click();
  await expect(
    page.getByRole("group", { name: "Work duration" }).getByLabel("Days"),
  ).toHaveValue("15");
  await page
    .getByRole("group", { name: "Work duration" })
    .getByLabel("Days")
    .fill("14");
  await expect(page.getByText("Draft saved")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    375,
  );
  await page.locator(".wizard").screenshot({
    animations: "disabled",
    style: ".mobileNav{visibility:hidden!important}",
    path: "test-results/scheduling.png",
  });
  await proceed();
  await page.locator("[name=cents]").fill("200");
  await page.getByText("Review request").click();
  await expect(page.getByText("USD 200.00", { exact: true })).toBeVisible();
  await page.getByText("Find professionals", { exact: true }).click();
  await expect(
    page.locator(".qhead").getByText("Flexible · Project delivery · 14 days"),
  ).toBeVisible();
  await page.getByText("Duplicate as new draft").click();
  await page.locator("[name=title]").fill("Another website");
  await page.getByText("Save and exit").click();
  await page.waitForURL(/client\/quick-jobs/);
  await page.reload();
  await page.getByText(/Resume unfinished request/).click();
  await expect(page.locator("[name=title]")).toHaveValue("Another website");
  await context.close();
});

test("owner menu and live removal across two mobile portals", async ({
  browser,
}) => {
  test.setTimeout(60000);
  const ctx = await browser.newContext({
    viewport: { width: 375, height: 850 },
  });
  const client = await ctx.newPage(),
    provider = await ctx.newPage();
  const post = await setup(client, false),
    work = await setup(provider, true);
  const run = "Restaurant menu photography";
  const brief = {
    title: run,
    category: "Photography",
    scope: "Restaurant menu",
    area: "Avondale",
    mode: "On-site",
    skills: "Food photography",
    delivery: "Digital files",
    cents: 250,
    revisions: 1,
    kind: "quick",
    duration: 120,
    startMode: "Immediately",
    durationType: "Appointment",
    responseMinutes: 15,
  };
  await work("availability", { minutes: 120, area: "Avondale" });
  const { id } = await post("jobs", brief);
  await work("offers", {
    post: id,
    version: 1,
    cents: 260,
    scope: brief.scope,
    delivery: brief.delivery,
  });
  await provider.goto("/provider/quick-jobs");
  await expect(provider.getByRole("heading", { name: run })).toBeVisible();
  await expect(
    provider.getByRole("button", { name: "Manage " + run }),
  ).toHaveCount(0);
  await client.goto("/jobs/" + id);
  const menu = async (title: string, action: string) => {
    await client
      .getByRole("button", { name: "Manage " + title, exact: true })
      .click();
    await client
      .getByRole("group", { name: "Listing actions" })
      .getByRole("button", { name: action, exact: true })
      .click();
  };
  const confirm = async (label: string) =>
    client
      .getByRole("dialog")
      .getByRole("button", { name: label, exact: true })
      .click();
  await menu(run, "Delete");
  const modal = client.getByRole("dialog");
  await expect(modal).toContainText("Delete this job?");
  await expect(modal).toContainText("Affected offers1");
  await confirm("Cancel");
  await expect(modal).toHaveCount(0);
  await menu(run, "Delete");
  await client.screenshot({ path: "test-results/delete-job.png" });
  await confirm("Delete job");
  await expect(
    client.getByText("Job moved to Recently Deleted.", { exact: false }),
  ).toBeVisible();
  await expect(provider.getByRole("heading", { name: run })).toHaveCount(0, {
    timeout: 6000,
  });
  await client.getByRole("button", { name: "Undo" }).click();
  await expect(client.getByText("Restored to drafts.")).toBeVisible();
  await client.reload();
  await expect(
    client.locator(".libraryRow").filter({ hasText: run }),
  ).toContainText("Draft");
  await expect(provider.getByRole("heading", { name: run })).toHaveCount(0);
  const regular = {
    ...brief,
    kind: "standard",
    mode: "Remote",
    area: "Nationwide",
    title: "Website Developer",
    category: "Web & tech",
    scope: "Business website",
    skills: "Web development",
  };
  const web = await post("jobs", regular);
  await post("listings", {
    action: "cancel",
    items: [{ id: web.id, version: 1 }],
  });
  await post("jobs", {
    ...regular,
    title: "Brand identity design",
    cents: 120,
    draft: true,
  });
  await post("jobs", { ...regular, title: "Mobile app design", cents: 180 });
  await client.reload();
  const tab = async (name: string) =>
    (client.viewportSize()?.width || 0) <= 700
      ? client.getByLabel("Choose listing status").selectOption(name)
      : client
          .locator(".collectionTabs")
          .getByRole("button", { name: new RegExp("^" + name + " ") })
          .click();
  await tab("Cancelled");
  expect(
    await client
      .locator(".collectionTabs button")
      .evaluateAll((buttons) =>
        buttons.every((b) => b.scrollWidth <= b.clientWidth + 1),
      ),
  ).toBeTruthy();
  await client
    .getByRole("button", { name: "Manage Website Developer" })
    .click();
  await expect(client.locator(".listingMenu")).toContainText("Repost");
  await client.screenshot({
    animations: "disabled",
    path: "test-results/manage-mobile.png",
  });
  expect(
    await client.evaluate(() => document.documentElement.scrollWidth),
  ).toBe(375);
  await client.keyboard.press("Escape");
  await client.getByText(/Clear all cancelled jobs/).click();
  await confirm("Delete job");
  await client.reload();
  await tab("Recently deleted");
  await expect(client.locator(".libraryRow")).toContainText(
    "Website Developer",
  );
  await client.getByText("Empty Recently Deleted").click();
  await confirm("Permanently delete job");
  await expect(client.locator(".libraryRow")).toHaveCount(0);
  await tab("All jobs");
  await client.setViewportSize({ width: 1320, height: 880 });
  await client.getByLabel("Search listings").fill("design");
  await expect(client.locator(".libraryRow")).toHaveCount(2);
  await client.getByLabel("Search listings").fill("");
  await client.getByLabel("Search listings").blur();
  await client.getByRole("button", { name: "Dismiss", exact: true }).click();
  await client.screenshot({ path: "test-results/manage-desktop.png" });
  await client.getByLabel("Select Brand identity design").check();
  await client.getByLabel("Select Mobile app design").check();
  await client.getByText("Delete selected").click();
  await confirm("Delete 2 jobs");
  await tab("Recently deleted");
  await client.getByText("Select all").click();
  await client.getByText("Restore selected").click();
  await confirm("Restore 2 jobs");
  await tab("Drafts");
  await expect(client.locator(".libraryRow")).toHaveCount(3);
  const service = await work("services", {
    ...regular,
    kind: "service",
    title: "Photography package",
  });
  await provider.goto("/provider/services");
  await provider
    .getByRole("button", { name: "Manage Photography package" })
    .click();
  await provider
    .locator(".listingMenu")
    .getByText("Delete", { exact: true })
    .click();
  await provider
    .locator("dialog")
    .getByText("Delete service", { exact: true })
    .click();
  await expect(provider.locator(".libraryRow")).toHaveCount(0);
  await provider.goto("/services/" + service.id);
  await expect(provider.getByText(/no longer available/)).toBeVisible();
  await ctx.close();
});
