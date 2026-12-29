# RaiseChat 実装ロードマップ

- 作成日: 2026-12-20
- 版: 0.1
- 関連: [要件定義書](requirements.md)、[機能要件](features.md)、[画面設計](screens.md)、[データベース設計](database.md)、[技術スタック](tech-stack.md)

CLAUDE.mdの開発フロー(Issue→専用ブランチ→PR)に従い、各フェーズを1つ以上のGitHub Issueに対応させて進める。Must機能(Phase 0〜3)→Should機能(Phase 4〜7)→Could機能(Phase 8〜9)→品質固め(Phase 10)の順で進め、途中で時間切れになった場合でもMust機能だけは動く状態を保つ。

## テスト方針(全フェーズ共通)

| レベル | 技法 | 対象 | 具体例 |
|---|---|---|---|
| 単体(Vitest) | **ホワイトボックス**: 分岐・条件網羅 | ロジック関数(認可チェック、未読件数の算出、メンション抽出等) | 認可チェック: メンバーである/ない/オーナーである、の分岐を網羅 |
| 単体(Vitest) | **ブラックボックス**: 同値分割・境界値分析 | 入力検証(ユーザーID文字数、メッセージ文字数、ファイルサイズ) | メッセージ: 0文字/1文字/上限文字数/上限+1 |
| 結合(Vitest + テスト用DB) | ブラックボックス中心 | Express API⇔Prisma⇔PostgreSQLのやり取り、認可ミドルウェア | 非メンバーがプライベートチャンネルのメッセージを取得しようとして拒否されるか |
| E2E(Playwright) | **ブラックボックス**: ユースケース単位+デシジョンテーブル | features.mdの基本/代替フローそのまま。2ブラウザコンテキストでリアルタイム配信を確認 | ユーザーAが送信したメッセージが、別セッションのユーザーBの画面にWebSocket経由で即時反映されるか |
| 性能 | 応答時間・同時接続 | 下記「性能テスト」参照 | - |

各フェーズでは**テストを先に書いて(失敗を確認してから)実装する**(TDDのRed→Green→Refactor)。

## API仕様書の作成タイミング

- `docs/api.md`を新設し、REST API(例: `POST /api/channels`, `GET /api/channels/:id/messages`)とSocket.ioのイベント(例: `message:send`, `message:new`, `reaction:add`)を分けて、エンドポイント/イベント名・リクエスト/レスポンス(ペイロード)形式・エラーケースの表形式でまとめる。
- Phase 1終了時: features.md/screens.mdから判明している範囲でAPI・Socket.ioイベントの一覧だけ先に書く(骨子)。
- 各フェーズでそのフェーズのAPI・イベントを実装する**前に**、該当箇所の詳細をapi.mdに書き、それに対するテストケースを作ってから実装する(API-first)。

## 性能テスト

- **各フェーズ内の軽量確認**: チャンネル内チャット(Phase 3)で、複数クライアント接続時のメッセージ配信遅延を実装直後に軽く確認する。
- **Phase 10での通し確認**: `autocannon`/`k6`でREST APIの応答時間、Socket.ioの同時接続数と配信遅延を簡易負荷テストする。結果は`docs/performance.md`(Phase 10で新設)参照。

## CI

- Phase 0で`.github/workflows/ci.yml`を作成し、PR作成時に`npm run lint`/`npm run typecheck`/`npm run build`/`npm run test`(Vitest)を自動実行する。
- Playwright E2Eはテスト用PostgreSQL(CI上で起動するコンテナ等)に対してCIジョブで`npx playwright test`を自動実行する。

## フェーズ一覧

### Phase 0: 開発環境セットアップ + CI

- Next.js(App Router, TypeScript)のフロントエンド、Express + Socket.ioのAPIサーバーをモノレポ(例: `apps/web`, `apps/server`)またはディレクトリ分割で作成。`engines.node >= 22`
- Prisma導入、PostgreSQL(Neon等)への接続確認
- ESLint・Vitest・React Testing Library・Playwright導入
- `.env.local`/`.env.example`(DB接続文字列、JWTシークレット、Cloudinary等)
- `.github/workflows/ci.yml`を作成し、lint/typecheck/build/単体テストをPR時に自動実行
- フロントエンドがポート3000、APIサーバーがポート4000(仮)で起動することを確認。既定ポートはCLAUDE.mdで確定する

### Phase 1: DBスキーマ + 認証基盤(F-001) + API仕様書の骨子

- `database.md`どおりに全テーブルをPrismaスキーマ・マイグレーションとして作成
- ユーザー登録(bcryptでパスワードハッシュ化)・ログイン(JWT発行)・ログアウト・認証ミドルウェアを実装
- `docs/api.md`を新設し、全エンドポイント・Socket.ioイベントの一覧(骨子)を記載
- 同値分割テスト: 新規登録成功/ユーザーID重複/パスワード不正形式、ログイン成功/失敗
- S-001(ログイン/新規登録画面)をフロントエンドに実装し、認証APIと接続する。ログイン成功後はS-002(ワークスペース作成・選択、Phase 2で実装)への遷移を仮実装する

### Phase 2: ワークスペース作成(F-002) + パブリックチャンネル作成(F-003)

- `docs/api.md`に`/api/workspaces`、`/api/channels`(POST)を追記
- ワークスペース作成時にオーナーとして`workspace_members`に登録するロジックのテスト
- S-002(ワークスペース作成・選択)、S-005(チャンネル作成・設定、まずパブリックのみ)

### Phase 3: チャンネル内テキストチャット(F-004, S-003)

- Socket.ioサーバーを立ち上げ、チャンネルIDをルームとしてメッセージを配信する設計を`docs/api.md`に追記
- 結合テスト: メッセージ送信→DB保存→Socket.io配信までの一連の流れ
- E2E: 2ブラウザコンテキストでのリアルタイム配信確認(TDDでテストを先に書く)
- S-003(メイン画面)のチャンネル一覧・メッセージ一覧・入力欄

### Phase 4: プロフィール設定(F-005) + ダイレクトメッセージ(F-006)

- `docs/api.md`に`/api/users/me`(プロフィール更新)、`/api/dm`を追記
- DMは「2人用チャンネル」(type=dm)として作成・再利用するロジックのテスト(既存DMがあれば新規作成しない)
- S-006(プロフィール設定)、S-003のDM一覧・DM画面

### Phase 5: メッセージ編集・削除(F-007) + 絵文字リアクション(F-008)

- `docs/api.md`に`/api/messages/:id`(PUT/DELETE)、`/api/messages/:id/reactions`を追記
- 境界値テスト: 編集・削除の権限チェック(投稿者本人/他人)
- デシジョンテーブル: 同じ絵文字への二重リアクション(トグル動作)

### Phase 6: メンション(F-009) + 友人の招待機能(F-010)

- `docs/api.md`に`/api/invitations`を追記
- メッセージ本文から`@ユーザー名`を抽出し`mentions`に保存するロジックのホワイトボックステスト(先頭/文中/複数メンション/該当ユーザーなし)
- 招待→承諾でワークスペースメンバーに追加されるフローのE2E

### Phase 7: プライベートチャンネル(F-011) + 管理者権限(F-012)

- `docs/api.md`にチャンネル作成時の`type=private`、`/api/workspaces/:id/members/:userId`(キック)、チャンネル削除を追記
- デシジョンテーブル: 役割(owner/member)×操作(招待/キック/チャンネル削除)の許可マトリクス
- S-007(ワークスペース管理)

### Phase 8: スレッド機能(F-013) + マークダウン記法(F-014) + ファイル添付(F-015)

- `docs/api.md`にスレッド返信(`parent_message_id`指定)、Cloudinaryアップロードのエンドポイントを追記
- 境界値テスト: ファイルサイズ上限、対応ファイル形式(image/video)
- S-004(スレッドパネル)、メッセージ本文のマークダウンレンダリング

### Phase 9: メッセージ検索(F-016) + 通知(F-017)

- `docs/api.md`に`/api/search`を追記
- 同値分割: 検索キーワードがヒットする/しない、自分が参加していないチャンネルは結果に出ないことの確認(認可)
- 未読バッジ(`channel_members.last_read_at`を使った算出)・メンション通知のリアルタイム更新

### Phase 10: 品質固め・性能テスト・デプロイ

- Playwright E2Eで主要ユースケース(登録→ワークスペース作成→チャット→DM→通知)を通し、CI上で自動実行されることを確認
- `autocannon`/`k6`での性能確認、結果を`docs/performance.md`に記録
- `docs/api.md`の最終レビュー(実装との差異がないか)
- Vercel(フロントエンド)+ Render等(APIサーバー)+ Neon等(DB)へデプロイ、既定ポート・環境変数を確認
- `master`マージ時の自動デプロイ・デプロイ後のヘルスチェック検証を構築する(詳細は[デプロイ・リリース方針](deployment.md))
