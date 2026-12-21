# RaiseChat API仕様書

- 作成日: 2026-12-21
- 版: 0.1
- 関連: [要件定義書](requirements.md)、[機能要件](features.md)、[画面設計](screens.md)、[データベース設計](database.md)、[実装ロードマップ](roadmap.md)

[実装ロードマップ](roadmap.md)の各フェーズで、該当箇所の詳細をこのファイルに書いてから実装する(API-first)。REST APIとSocket.ioイベントを分けて記載する。

## REST API 一覧(骨子)

| フェーズ | メソッド/パス | 概要 | 詳細 |
|---|---|---|---|
| 1 | `POST /api/auth/register` | ユーザー登録 | [詳細](#post-apiauthregister) |
| 1 | `POST /api/auth/login` | ログイン | [詳細](#post-apiauthlogin) |
| 1 | `POST /api/auth/logout` | ログアウト | [詳細](#post-apiauthlogout) |
| 1 | `GET /api/auth/me` | ログイン中ユーザー情報取得 | [詳細](#get-apiauthme) |
| 2 | `POST /api/workspaces` | ワークスペース作成 | Phase 2で記載 |
| 2 | `GET /api/workspaces` | 参加中ワークスペース一覧 | Phase 2で記載 |
| 2 | `POST /api/workspaces/:workspaceId/channels` | チャンネル作成(パブリック) | Phase 2で記載 |
| 2 | `GET /api/workspaces/:workspaceId/channels` | チャンネル一覧 | Phase 2で記載 |
| 3 | `GET /api/channels/:channelId/messages` | メッセージ履歴取得 | Phase 3で記載 |
| 3 | `POST /api/channels/:channelId/messages` | メッセージ送信 | Phase 3で記載 |
| 4 | `PUT /api/users/me` | プロフィール更新 | Phase 4で記載 |
| 4 | `POST /api/dm` | DM開始(既存DM再利用) | Phase 4で記載 |
| 5 | `PUT /api/messages/:id` | メッセージ編集 | Phase 5で記載 |
| 5 | `DELETE /api/messages/:id` | メッセージ削除 | Phase 5で記載 |
| 5 | `POST /api/messages/:id/reactions` | リアクション追加/トグル | Phase 5で記載 |
| 6 | `POST /api/invitations` | 招待発行 | Phase 6で記載 |
| 6 | `POST /api/invitations/:id/accept` | 招待承諾 | Phase 6で記載 |
| 7 | `DELETE /api/workspaces/:workspaceId/members/:userId` | メンバーキック | Phase 7で記載 |
| 7 | `DELETE /api/channels/:channelId` | チャンネル削除 | Phase 7で記載 |
| 8 | `POST /api/channels/:channelId/messages/:parentId/replies` | スレッド返信 | Phase 8で記載 |
| 8 | `POST /api/attachments` | ファイル添付(Cloudinaryアップロード) | Phase 8で記載 |
| 9 | `GET /api/search` | メッセージ検索 | Phase 9で記載 |

## Socket.ioイベント一覧(骨子)

| フェーズ | イベント名 | 方向 | 概要 |
|---|---|---|---|
| 3 | `channel:join` | client→server | チャンネルルームに参加 |
| 3 | `message:send` | client→server | メッセージ送信 |
| 3 | `message:new` | server→client | チャンネル内に新着メッセージを配信 |
| 5 | `message:update` | server→client | メッセージ編集・削除をチャンネル内に配信 |
| 5 | `reaction:add` | server→client | リアクションの追加・削除をチャンネル内に配信 |
| 9 | `notification:new` | server→client | メンション・未読通知を該当ユーザーに配信 |

## 共通仕様

- 認証が必要なエンドポイントは `Authorization: Bearer <JWT>` ヘッダーを要求する
- エラーレスポンスは `{ "error": { "code": string, "message": string } }` の形式に統一する
- バリデーションエラーは `400`、未認証は `401`、認可エラー(権限不足)は `403`、未存在は `404`、重複等の競合は `409` を使う

---

## Phase 1: 認証API

### バリデーションルール

- `username`: 3〜32文字、半角英数字と `_` `-` のみ(`users.username varchar(32)` に合わせる)
- `password`: 8〜72文字(bcryptの入力上限である72バイトに合わせる)
- `displayName`: 登録時は未指定なら `username` と同じ値を初期値として使う(1〜50文字、`users.display_name varchar(50)` に合わせる)。変更は[F-005 プロフィール設定](features.md#f-005-プロフィール設定should)(Phase 4)で行う

### POST /api/auth/register

- リクエスト: `{ "username": string, "password": string }`
- レスポンス(201): `{ "user": { "id": uuid, "username": string, "displayName": string } }`
- エラー:
  - `400`: `username`/`password`がバリデーションルールを満たさない
  - `409`: `username`が既に使われている([F-001](features.md#f-001-ユーザー登録ログインログアウトmust)の代替フロー)

### POST /api/auth/login

- リクエスト: `{ "username": string, "password": string }`
- レスポンス(200): `{ "token": string, "user": { "id": uuid, "username": string, "displayName": string } }`
- エラー:
  - `401`: `username`が存在しない、またはパスワードが一致しない(どちらの場合もユーザーID特定を防ぐため同じメッセージにする)

### POST /api/auth/logout

- 要認証
- サーバー側でJWTのセッション状態は管理しない(トークンに有効期限を持たせるのみ)ため、本エンドポイントはクライアントにトークン破棄を促す合図として`204`を返すのみ
- レスポンス(204): なし

### GET /api/auth/me

- 要認証
- レスポンス(200): `{ "user": { "id": uuid, "username": string, "displayName": string } }`
- エラー: `401`(トークンが無効・期限切れ)

### 認証ミドルウェア

- `Authorization: Bearer <JWT>` を検証し、`req.user = { id, username }` を設定する
- トークンの検証に失敗したら `401` を返す
- 各フェーズの認可チェック(チャンネルメンバーか、ワークスペースオーナーか等)は、このミドルウェアで設定した`req.user.id`を使い、`docs/database.md`「認可方針」の通り個別のルートハンドラ/専用ミドルウェアで行う
