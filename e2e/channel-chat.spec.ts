import { test, expect, type Page } from "@playwright/test";

/**
 * 招待機能(F-010, Phase 6)が未実装のため、2ブラウザコンテキストでは
 * 同一アカウントにログインして2セッションとする(どちらもワークスペースの
 * ワークスペースメンバーであることに変わりはなく、Socket.ioのルーム配信の
 * 検証という目的には十分である)。
 */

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
  const username = `e2e_${Date.now()}`;
  const password = "password123";
  const workspaceName = `ws_${Date.now()}`;
  const channelName = "general";

  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();

  await register(pageA, username, password);

  await pageA.getByLabel("ワークスペース名").fill(workspaceName);
  await pageA.getByRole("button", { name: "ワークスペースを作成" }).click();
  await pageA.getByRole("button", { name: workspaceName }).click();

  await pageA.getByLabel("チャンネル名").fill(channelName);
  await pageA.getByRole("button", { name: "パブリックチャンネルを作成" }).click();
  await pageA.getByRole("button", { name: `# ${channelName}` }).click();
  await expect(pageA.getByLabel("メッセージ")).toBeVisible();

  await login(pageB, username, password);
  await pageB.getByRole("button", { name: workspaceName }).click();
  await pageB.getByRole("button", { name: `# ${channelName}` }).click();
  await expect(pageB.getByLabel("メッセージ")).toBeVisible();

  await pageA.getByLabel("メッセージ").fill("リアルタイム配信テスト");
  await pageA.getByRole("button", { name: "送信" }).click();

  await expect(pageB.getByText("リアルタイム配信テスト")).toBeVisible();
  await expect(pageA.getByText("リアルタイム配信テスト")).toBeVisible();

  await contextA.close();
  await contextB.close();
});
