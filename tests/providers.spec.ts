import { test, expect } from "@playwright/test";

test("Both portals discover providers and use the SMS challenge in the original portal", async ({
  page,
}) => {
  let enabled = false;
  await page.route("**/api/state", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: {
        ...(await response.json()),
        managed: true,
        local: false,
        phone: enabled,
        facebook: enabled,
        google: enabled,
      },
    });
  });
  const calls: unknown[] = [];
  await page.route("**/api/auth/phone*", async (route) => {
    calls.push(route.request().postDataJSON());
    if (route.request().url().endsWith("phone-verify"))
      await route.fulfill({
        status: 403,
        json: { error: "Invalid or expired text code." },
      });
    else await route.fulfill({ json: { sent: true } });
  });
  await page.goto("/login/client");
  await expect(page.getByLabel("Email address")).toBeVisible();
  await expect(page.getByRole("button", { name: /Continue with/ })).toHaveCount(
    0,
  );
  enabled = true;
  for (const side of ["client", "provider"])
    for (const mode of ["login", "signup"]) {
      const width = mode === "login" ? 360 : 1280;
      await page.setViewportSize({ width, height: 840 });
      await page.goto("/" + mode + "/" + side);
      for (const provider of ["Google", "Facebook", "phone"])
        await expect(
          page.getByRole("button", { name: "Continue with " + provider }),
        ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      if (width === 360) await expect(page.locator(".mobileNav")).toBeHidden();
      if (side === "client")
        await page.screenshot({
          path: "test-results/providers-" + mode + ".png",
          fullPage: true,
        });
      if (mode === "signup") {
        for (const name of ["Google", "Facebook", "phone"])
          await expect(
            page.getByRole("button", { name: "Continue with " + name }),
          ).toBeDisabled();
        await page.getByRole("checkbox", { name: /I confirm/ }).check();
      }
      await page.getByRole("button", { name: "Continue with phone" }).click();
      await expect(page.getByLabel("Email address")).toHaveCount(0);
      await page.getByLabel("Mobile number").fill("0770000001");
      await page.getByRole("button", { name: "Send code" }).click();
      await expect(
        page.getByRole("button", { name: /Resend in/ }),
      ).toBeDisabled();
      expect(calls.at(-1)).toMatchObject({
        side,
        signup: mode === "signup",
        phone: "0770000001",
      });
      await page.getByLabel("SMS code").fill("123456");
      await page.getByRole("button", { name: "Verify code" }).click();
      await expect(
        page.getByText("Invalid or expired text code."),
      ).toBeVisible();
      expect(calls.at(-1)).toEqual({ code: "123456" });
      await page.getByRole("button", { name: "Change number" }).click();
      await expect(page.getByLabel("Mobile number")).toHaveValue("0770000001");
      await page.getByRole("button", { name: "Other sign-in methods" }).click();
      await expect(page.getByLabel("Email address")).toBeVisible();
    }
});
