import { test, expect, type Page } from "@playwright/test";

async function register(page: Page, username: string, password: string) {
  await page.goto("/");
  await page.getByRole("tab", { name: "新規登録" }).click();
  await page.getByLabel("ユーザーID").fill(username);
  await page.getByLabel("パスワード").fill(password);
  await page.getByRole("button", { name: "登録してログイン" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`ようこそ`) })).toBeVisible();
}

test("招待を送信し、承諾するとワークスペースのメンバーに追加される(F-010)", async ({ browser }) => {
  const inviterUsername = `e2e_owner_${Date.now()}`;
  const inviteeUsername = `e2e_invitee_${Date.now()}`;
  const password = "password123";
  const workspaceName = `ws_${Date.now()}`;

  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();

  await register(pageA, inviterUsername, password);
  await pageA.getByLabel("ワークスペース名").fill(workspaceName);
  await pageA.getByRole("button", { name: "ワークスペースを作成" }).click();
  await pageA.getByRole("button", { name: workspaceName }).click();

  await register(pageB, inviteeUsername, password);

  await pageA.getByLabel("招待するユーザー名").fill(inviteeUsername);
  await pageA.getByRole("button", { name: "ワークスペースに招待" }).click();
  await expect(pageA.getByLabel("招待するユーザー名")).toHaveValue("");

  await pageB.reload();
  await expect(pageB.getByText(workspaceName)).toBeVisible();
  await pageB.getByRole("button", { name: "承諾" }).click();

  await expect(pageB.getByRole("button", { name: workspaceName })).toBeVisible();

  await contextA.close();
  await contextB.close();
});
