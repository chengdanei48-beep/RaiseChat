import { test, expect } from "@playwright/test";

test("フロントエンドとAPIサーバーが既定ポートで起動する", async ({ page, request }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/.+/);

  const apiRes = await request.get("http://localhost:4000/health");
  expect(apiRes.ok()).toBeTruthy();
  expect(await apiRes.json()).toEqual({ status: "ok" });
});
