import { test, expect, type Page } from "@playwright/test";

async function register(page: Page, username: string, password: string) {
  await page.goto("/");
  await page.getByRole("tab", { name: "新規登録" }).click();
  await page.getByLabel("ユーザーID").fill(username);
  await page.getByLabel("パスワード").fill(password);
  await page.getByRole("button", { name: "登録してログイン" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`ようこそ`) })).toBeVisible();
}

// docs/roadmap.md フェーズ10: 主要ユースケース(登録→ワークスペース作成→チャット→DM→通知)を
// 1本のE2Eで通しで確認する(個別の機能ごとのE2Eは他のspecに既にある)
test("登録→ワークスペース作成→チャンネルチャット→DM→未読通知が一通り動作する", async ({ browser }) => {
  const usernameA = `e2e_full_a_${Date.now()}`;
  const usernameB = `e2e_full_b_${Date.now()}`;
  const password = "password123";
  const workspaceName = `ws_full_${Date.now()}`;
  const channelName = "general";

  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();

  // 登録→ワークスペース作成(F-001/F-002)
  await register(pageA, usernameA, password);
  await pageA.getByLabel("ワークスペース名").fill(workspaceName);
  await pageA.getByRole("button", { name: "ワークスペースを作成" }).click();
  await pageA.getByRole("button", { name: workspaceName }).click();

  // パブリックチャンネル作成(F-003)
  await pageA.getByLabel("チャンネル名").fill(channelName);
  await pageA.getByRole("button", { name: "パブリックチャンネルを作成" }).click();

  // 別ユーザーを招待して同じワークスペースのメンバーにする(F-010)
  await register(pageB, usernameB, password);
  await pageA.getByLabel("招待するユーザー名").fill(usernameB);
  await pageA.getByRole("button", { name: "ワークスペースに招待" }).click();
  await expect(pageA.getByLabel("招待するユーザー名")).toHaveValue("");
  await pageB.reload();
  await pageB.getByRole("button", { name: "承諾" }).click();
  await pageB.getByRole("button", { name: workspaceName }).click();

  // Aのメンバー一覧(DM開始の選択肢)を最新化するため、ワークスペースを開き直す
  await pageA.reload();
  await pageA.getByRole("button", { name: workspaceName }).click();

  // チャンネルチャット(F-006)がリアルタイムに配信される
  await pageA.getByRole("button", { name: `# ${channelName}` }).click();
  await pageB.getByRole("button", { name: `# ${channelName}` }).click();
  await pageA.getByLabel("メッセージ").fill("通しテスト: チャンネルチャット");
  await pageA.getByRole("button", { name: "送信" }).click();
  await expect(pageB.getByText("通しテスト: チャンネルチャット")).toBeVisible();
  await expect(pageB.getByText("通しテスト: チャンネルチャット")).toHaveCount(1);

  // DM(F-008)を開始して送受信できる
  // 「メンバー(DMを開始)」クリックのhandleStartDmは非同期(DM作成APIのレスポンス待ち)で
  // 実際のチャンネル切り替えが行われるため、単に「メッセージ」欄の存在(既に開いていた
  // #generalのものかもしれない)だけでなく、DMのチャンネル名(見出し)に切り替わるまで待つ
  await pageA.getByRole("button", { name: usernameB }).click();
  await expect(pageA.getByRole("heading", { name: `# ${usernameB}`, level: 3 })).toBeVisible();
  await pageA.getByLabel("メッセージ").fill("通しテスト: DM");
  await pageA.getByRole("button", { name: "送信" }).click();

  // Bの自分のDM一覧にはまだ反映されていない(Aが開始した直後のため)ので、
  // 開き直して最新化してから、DM一覧の方のボタンを開く
  // (「メンバー(DMを開始)」のボタンを使うとhandleStartDmが非同期にhandleOpenChannelを
  // 呼び直すため、後続のチャンネル切り替えと競合してテストが不安定になる)
  await pageB.reload();
  await pageB.getByRole("button", { name: workspaceName }).click();
  // 「ダイレクトメッセージ」一覧と「メンバー(DMを開始)」一覧の両方に同名のボタンが
  // あるため、DOM上で先に描画される前者(DM一覧側)を明示的に選ぶ
  await pageB.getByRole("button", { name: usernameA }).first().click();
  await expect(pageB.getByText("通しテスト: DM")).toBeVisible();

  // チャンネル一覧(バッジ表示欄)はどのチャンネル・DMを開いていても常にサイドバーに
  // 表示されたままなので、Bは引き続きDMを開いた状態のままでよい

  // 通知(F-017): Aがチャンネルに投稿すると、Bの未読バッジがリアルタイムに更新される
  // (AはDM送信後、チャンネルチャットに戻ってから投稿する)
  await pageA.getByRole("button", { name: `# ${channelName}` }).click();
  await expect(pageA.getByLabel("メッセージ")).toBeVisible();
  await pageA.getByLabel("メッセージ").fill("通しテスト: 未読通知");
  await pageA.getByRole("button", { name: "送信" }).click();
  // 未読バッジの件数は、本テストの行き来(DM閲覧等)で確定的な値にならないため
  // 「何らかの正の数が表示される」ことのみを確認する
  const channelListItemB = pageB.getByRole("listitem").filter({ hasText: channelName });
  await expect(channelListItemB.getByText(/^[1-9]\d*$/)).toBeVisible();

  // Bがチャンネルを開くと既読化され、バッジが消える
  await pageB.getByRole("button", { name: `# ${channelName}` }).click();
  await expect(pageB.getByText("通しテスト: 未読通知")).toBeVisible();
  await expect(channelListItemB.getByText(/^[1-9]\d*$/)).not.toBeVisible();

  await contextA.close();
  await contextB.close();
});
