import { test, expect, type Page } from "@playwright/test";

async function register(page: Page, username: string, password: string) {
  await page.goto("/");
  await page.getByRole("tab", { name: "新規登録" }).click();
  await page.getByLabel("ユーザーID").fill(username);
  await page.getByLabel("パスワード").fill(password);
  await page.getByRole("button", { name: "登録してログイン" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`ようこそ`) })).toBeVisible();
}

async function inviteAndAccept(ownerPage: Page, inviteePage: Page, username: string) {
  await ownerPage.getByLabel("招待するユーザー名").fill(username);
  await ownerPage.getByRole("button", { name: "ワークスペースに招待" }).click();
  await expect(ownerPage.getByLabel("招待するユーザー名")).toHaveValue("");

  await inviteePage.reload();
  await inviteePage.getByRole("button", { name: "承諾" }).click();
}

test("プライベートチャンネルは招待したメンバーのみ閲覧でき、オーナーは削除できる(F-011/F-012)", async ({
  browser,
}) => {
  const ownerUsername = `e2e_owner_${Date.now()}`;
  const invitedUsername = `e2e_invited_${Date.now()}`;
  const outsiderUsername = `e2e_outsider_${Date.now()}`;
  const password = "password123";
  const workspaceName = `ws_private_${Date.now()}`;
  const channelName = `secret-room-${Date.now()}`;

  const contextOwner = await browser.newContext();
  const contextInvited = await browser.newContext();
  const contextOutsider = await browser.newContext();
  const ownerPage = await contextOwner.newPage();
  const invitedPage = await contextInvited.newPage();
  const outsiderPage = await contextOutsider.newPage();

  await register(ownerPage, ownerUsername, password);
  await ownerPage.getByLabel("ワークスペース名").fill(workspaceName);
  await ownerPage.getByRole("button", { name: "ワークスペースを作成" }).click();
  await ownerPage.getByRole("button", { name: workspaceName }).click();

  await register(invitedPage, invitedUsername, password);
  await register(outsiderPage, outsiderUsername, password);

  await inviteAndAccept(ownerPage, invitedPage, invitedUsername);
  await inviteAndAccept(ownerPage, outsiderPage, outsiderUsername);

  // メンバー一覧(招待チャンネル作成時の選択肢)を最新化するため、ワークスペースを開き直す
  await ownerPage.reload();
  await ownerPage.getByRole("button", { name: workspaceName }).click();

  // プライベートチャンネルを作成し、invitedのみをメンバーに選択する
  await ownerPage.getByLabel("チャンネル名").fill(channelName);
  await ownerPage.getByLabel("公開範囲").selectOption("private");
  await ownerPage.getByRole("checkbox", { name: invitedUsername }).click();
  await ownerPage.getByRole("button", { name: "プライベートチャンネルを作成" }).click();
  await expect(ownerPage.getByText(`🔒 ${channelName}`)).toBeVisible();

  // 招待されたメンバーには見える
  await invitedPage.getByRole("button", { name: workspaceName }).click();
  await expect(invitedPage.getByText(`🔒 ${channelName}`)).toBeVisible();

  // 招待されていないメンバーには見えない(認可チェック、F-011の事後条件)
  await outsiderPage.getByRole("button", { name: workspaceName }).click();
  await expect(outsiderPage.getByText(`🔒 ${channelName}`)).not.toBeVisible();

  // オーナーはワークスペース管理パネルからチャンネルを削除できる(F-012)
  await ownerPage.getByRole("button", { name: "ワークスペース管理" }).click();
  await ownerPage
    .getByRole("listitem")
    .filter({ hasText: channelName })
    .getByRole("button", { name: "削除" })
    .click();
  await expect(ownerPage.getByText(`🔒 ${channelName}`)).not.toBeVisible();

  await contextOwner.close();
  await contextInvited.close();
  await contextOutsider.close();
});
