import { test, expect, type Page } from "@playwright/test";

async function register(page: Page, username: string, password: string) {
  await page.goto("/");
  await page.getByRole("tab", { name: "新規登録" }).click();
  await page.getByLabel("ユーザーID").fill(username);
  await page.getByLabel("パスワード").fill(password);
  await page.getByRole("button", { name: "登録してログイン" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`ようこそ`) })).toBeVisible();
}

test("スレッド返信が別セッションの画面にリアルタイムで反映される(F-013)", async ({ browser }) => {
  const usernameA = `e2e_thread_a_${Date.now()}`;
  const usernameB = `e2e_thread_b_${Date.now()}`;
  const password = "password123";
  const workspaceName = `ws_thread_${Date.now()}`;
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

  // Aが親メッセージを送信し、両者の画面に表示されるのを待つ
  await pageA.getByLabel("メッセージ").fill("スレッドの親メッセージ");
  await pageA.getByRole("button", { name: "送信" }).click();
  await expect(pageB.getByText("スレッドの親メッセージ")).toBeVisible();

  // Aがスレッドパネルを開いて返信する
  await pageA.getByRole("button", { name: "スレッドで返信" }).click();
  await expect(pageA.getByLabel("スレッドパネル")).toBeVisible();
  await pageA.getByLabel("返信", { exact: true }).fill("スレッド返信テスト");
  await pageA.getByRole("button", { name: "返信を送信" }).click();
  await expect(pageA.getByLabel("スレッドパネル").getByText("スレッド返信テスト")).toBeVisible();

  // チャンネル本体(Bの画面)には返信件数のみ表示され、本文は表示されない
  await expect(pageB.getByText("返信1件")).toBeVisible();
  await expect(pageB.getByText("スレッド返信テスト")).not.toBeVisible();

  // Bがスレッドパネルを開くと返信本文を確認できる
  await pageB.getByRole("button", { name: "スレッドで返信" }).click();
  await expect(pageB.getByLabel("スレッドパネル").getByText("スレッド返信テスト")).toBeVisible();

  await contextA.close();
  await contextB.close();
});
