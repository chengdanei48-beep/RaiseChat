import { test, expect, type Page } from "@playwright/test";

async function register(page: Page, username: string, password: string) {
  await page.goto("/");
  await page.getByRole("tab", { name: "新規登録" }).click();
  await page.getByLabel("ユーザーID").fill(username);
  await page.getByLabel("パスワード").fill(password);
  await page.getByRole("button", { name: "登録してログイン" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`ようこそ`) })).toBeVisible();
}

async function login(page: Page, username: string, password: string) {
  await page.goto("/");
  await page.getByLabel("ユーザーID").fill(username);
  await page.getByLabel("パスワード").fill(password);
  await page.getByRole("button", { name: "ログイン" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`ようこそ`) })).toBeVisible();
}

test("チャンネル内メッセージが別セッションの画面にリアルタイムで反映される", async ({ browser }) => {
  const usernameA = `e2e_a_${Date.now()}`;
  const usernameB = `e2e_b_${Date.now()}`;
  const password = "password123";
  const workspaceName = `ws_${Date.now()}`;
  const channelName = "general";

  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();

  await register(pageA, usernameA, password);

  await pageA.getByLabel("ワークスペース名").fill(workspaceName);
  await pageA.getByRole("button", { name: "ワークスペースを作成" }).click();
  await pageA.getByRole("button", { name: workspaceName }).click();

  await pageA.getByLabel("チャンネル名").fill(channelName);
  await pageA.getByRole("button", { name: "パブリックチャンネルを作成" }).click();

  // 招待(F-010)で別ユーザーを同じワークスペースのメンバーにしてからチャンネルに入る
  await register(pageB, usernameB, password);
  await pageA.getByLabel("招待するユーザー名").fill(usernameB);
  await pageA.getByRole("button", { name: "ワークスペースに招待" }).click();
  await expect(pageA.getByLabel("招待するユーザー名")).toHaveValue("");
  await pageB.reload();
  await pageB.getByRole("button", { name: "承諾" }).click();

  await pageA.getByRole("button", { name: `# ${channelName}` }).click();
  await expect(pageA.getByLabel("メッセージ")).toBeVisible();

  await pageB.getByRole("button", { name: workspaceName }).click();
  await pageB.getByRole("button", { name: `# ${channelName}` }).click();
  await expect(pageB.getByLabel("メッセージ")).toBeVisible();

  await pageA.getByLabel("メッセージ").fill("リアルタイム配信テスト");
  await pageA.getByRole("button", { name: "送信" }).click();

  await expect(pageB.getByText("リアルタイム配信テスト")).toBeVisible();
  await expect(pageA.getByText("リアルタイム配信テスト")).toBeVisible();

  // 既存アカウントでのログイン画面の動作も合わせて確認する(新規登録とは別の画面)
  const contextC = await browser.newContext();
  const pageC = await contextC.newPage();
  await login(pageC, usernameA, password);
  await contextC.close();

  await contextA.close();
  await contextB.close();
});
