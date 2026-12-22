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
| 3 | `GET /api/channels/:channelId/messages` | メッセージ履歴取得 | [詳細](#get-apichannelschannelidmessages) |
| 3 | `POST /api/channels/:channelId/messages` | メッセージ送信 | [詳細](#post-apichannelschannelidmessages) |
| 4 | `GET /api/users/me` | 自分のプロフィール取得(S-006の「現在のプロフィール」表示用) | [詳細](#get-apiusersme) |
| 4 | `PUT /api/users/me` | プロフィール更新 | [詳細](#put-apiusersme) |
| 4 | `GET /api/workspaces/:workspaceId/members` | ワークスペースメンバー一覧(DM相手選択用) | [詳細](#get-apiworkspacesworkspaceidmembers) |
| 4 | `POST /api/dm` | DM開始(既存DM再利用) | [詳細](#post-apidm) |
| 4 | `GET /api/dm` | 参加中のDM一覧 | [詳細](#get-apidm) |
| 5 | `PUT /api/messages/:id` | メッセージ編集 | [詳細](#put-apimessagesid) |
| 5 | `DELETE /api/messages/:id` | メッセージ削除 | [詳細](#delete-apimessagesid) |
| 5 | `POST /api/messages/:id/reactions` | リアクション追加/トグル | [詳細](#post-apimessagesidreactions) |
| 6 | `POST /api/invitations` | 招待発行 | [詳細](#post-apiinvitations) |
| 6 | `GET /api/invitations` | 自分宛ての招待一覧(承諾待ち) | [詳細](#get-apiinvitations) |
| 6 | `POST /api/invitations/:id/accept` | 招待承諾 | [詳細](#post-apiinvitationsidaccept) |
| 7 | `DELETE /api/workspaces/:workspaceId/members/:userId` | メンバーキック | [詳細](#delete-apiworkspacesworkspaceidmembersuserid) |
| 7 | `DELETE /api/channels/:channelId` | チャンネル削除 | [詳細](#delete-apichannelschannelid) |
| 8 | `GET /api/channels/:channelId/messages/:parentId/replies` | スレッド返信一覧取得 | [詳細](#get-apichannelschannelidmessagesparentidreplies) |
| 8 | `POST /api/channels/:channelId/messages/:parentId/replies` | スレッド返信送信 | [詳細](#post-apichannelschannelidmessagesparentidreplies) |
| 8b | `POST /api/attachments` | ファイル添付(Cloudinaryアップロード) | [詳細](#post-apiattachments) |
| 9 | `GET /api/search` | メッセージ検索 | [詳細](#get-apisearch) |
| 9 | `POST /api/channels/:channelId/read` | チャンネルを既読化 | [詳細](#post-apichannelschannelidread) |
| 9 | `GET /api/workspaces/:workspaceId/unread` | 未読・メンション件数一覧(初期表示用) | [詳細](#get-apiworkspacesworkspaceidunread) |

## Socket.ioイベント一覧(骨子)

| フェーズ | イベント名 | 方向 | 概要 |
|---|---|---|---|
| 3 | `channel:join` | client→server | チャンネルルームに参加([詳細](#socketioイベント詳細)) |
| 3 | `message:send` | client→server | メッセージ送信([詳細](#socketioイベント詳細)) |
| 3 | `message:new` | server→client | チャンネル内に新着メッセージを配信([詳細](#socketioイベント詳細)) |
| 5 | `message:update` | server→client | メッセージ編集・削除をチャンネル内に配信([詳細](#socketioイベント詳細-phase-5)) |
| 5 | `reaction:add` | server→client | リアクションの追加・削除をチャンネル内に配信([詳細](#socketioイベント詳細-phase-5)) |
| 8 | `thread:reply:send` | client→server | スレッド返信を送信([詳細](#socketioイベント詳細-phase-8)) |
| 8 | `thread:reply` | server→client | チャンネル内にスレッド返信を配信([詳細](#socketioイベント詳細-phase-8)) |
| 9 | `notification:new` | server→client | メンション・未読通知を該当ユーザーに配信([詳細](#socketioイベント詳細-phase-9)) |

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

---

## Phase 2: ワークスペース・パブリックチャンネルAPI

### バリデーションルール

- ワークスペース名(`name`): 1〜100文字(`workspaces.name varchar(100)` に合わせる)
- チャンネル名(`name`): 1〜100文字(`channels.name varchar(100)` に合わせる)
- チャンネル種別(`type`): このフェーズでは `"public"` のみ受け付ける([F-003](features.md#f-003-チャンネルの新規作成パブリックmust)。`private`は[F-011](features.md#f-011-プライベートチャンネル招待制should)(Phase 7)で対応、下記参照)

### ワークスペース認可ミドルウェア

- パスパラメータ`:workspaceId`を使うエンドポイントで、リクエストのユーザーが`workspace_members`に存在するかを確認する
- 存在しなければ`403`(メンバーでない)、ワークスペース自体が存在しなければ`404`を返す

### POST /api/workspaces

- 要認証
- リクエスト: `{ "name": string }`
- 処理: ワークスペースを作成し、作成者を`workspace_members`に`role="owner"`で登録する([F-002](features.md#f-002-ワークスペースの新規作成must))
- レスポンス(201): `{ "workspace": { "id": uuid, "name": string, "ownerId": uuid } }`
- エラー: `400`(名前のバリデーション)

### GET /api/workspaces

- 要認証
- 処理: リクエストユーザーが`workspace_members`に存在するワークスペースの一覧を返す(S-002の「参加中のワークスペース一覧」)
- レスポンス(200): `{ "workspaces": [{ "id": uuid, "name": string, "ownerId": uuid, "role": string }] }`

### POST /api/workspaces/:workspaceId/channels

- 要認証・要ワークスペースメンバー
- リクエスト: `{ "name": string, "type": "public" | "private", "memberUsernames"?: string[] }`(`memberUsernames`は`type="private"`のときのみ使用。Phase 7で`private`・`memberUsernames`に対応、[F-011](features.md#f-011-プライベートチャンネル招待制should))
- 処理: チャンネルを作成し、作成者を`channel_members`に登録する。パブリックチャンネルは「ワークスペース内の全メンバーが参加・閲覧できる」仕様([F-003](features.md#f-003-チャンネルの新規作成パブリックmust))のため、一覧取得時は`type="public"`であれば`channel_members`の有無を問わず返す(下記GET参照)。プライベートチャンネルの場合、`memberUsernames`で指定された各ユーザー名を解決し、ワークスペースメンバーであることを確認した上で、作成者とあわせて`channel_members`に登録する(それ以外のメンバーは参加・閲覧できない)
- レスポンス(201): `{ "channel": { "id": uuid, "workspaceId": uuid, "name": string, "type": string } }`
- エラー:
  - `400`: 名前のバリデーション、`type`が`"public"`/`"private"`以外、または`memberUsernames`に実在しないユーザー名・ワークスペースメンバーでないユーザー名が含まれる
  - `403`: ワークスペースのメンバーでない

### GET /api/workspaces/:workspaceId/channels

- 要認証・要ワークスペースメンバー
- 処理: 当該ワークスペースの`type="public"`の全チャンネル、および`type="private"`のうちリクエストユーザーが`channel_members`に存在するチャンネルを返す(招待されていないプライベートチャンネルは一覧に出ない、[F-011](features.md#f-011-プライベートチャンネル招待制should)の事後条件)
- レスポンス(200): `{ "channels": [{ "id": uuid, "workspaceId": uuid, "name": string, "type": string }] }`
- エラー: `403`(ワークスペースのメンバーでない)

---

## Phase 3: チャンネル内テキストチャット

### バリデーションルール

- メッセージ本文(`content`): 1〜4000文字(前後の空白のみは空文字扱いとし拒否する。`messages.content text`はDB上無制限だが、入力検証として上限を設ける)

### チャンネル認可ミドルウェア

- パスパラメータ`:channelId`を使うエンドポイント、およびSocket.ioの`channel:join`/`message:send`で共通して使う
- 対象チャンネルが存在しなければ`404`
- チャンネルが`type="public"`の場合: リクエストユーザーが当該チャンネルの`workspace_members`に存在するかを確認する(`docs/database.md`の通りパブリックチャンネルはワークスペース全メンバーが参加・閲覧できるため)
- チャンネルが`public`以外(`private`/`dm`、Phase 7以降)の場合: リクエストユーザーが`channel_members`に存在するかを確認する
- 上記を満たさなければ`403`

### GET /api/channels/:channelId/messages

- 要認証・要チャンネルアクセス
- クエリ: `before`(省略可、ISO8601タイムスタンプ。指定時はそれより前のメッセージを取得)、`after`(省略可、ISO8601タイムスタンプ。指定時はそれより後のメッセージを取得。再接続時にクライアントが保持する最新メッセージ以降の取りこぼし分だけを補うために使う。`before`と同時指定時は`before`を無視する)、`limit`(省略可、デフォルト50、最大100)
- 処理: `after`指定時は`created_at`昇順で`limit`件、それ以外は`created_at`降順で`limit`件取得し`created_at`昇順に並べ替えて返す(`before`/`after`未指定時は最新`limit`件)。`is_deleted=true`のメッセージも含めて返す(Phase 5で「削除済み」をクライアント側で表示するため)。ただし`is_deleted=true`のメッセージは`content`を空文字で返す(DB上の本文はそのまま保持し、APIレスポンスでのみ伏せる)
- レスポンス(200): `{ "messages": [Messageオブジェクト, ...] }`(Messageオブジェクトの形式は[「Messageオブジェクトの形式」](#messageオブジェクトの形式-phase-5)参照)
- エラー: `400`(before/afterの形式不正)、`403`(チャンネルアクセス不可)、`404`(チャンネル不存在)

### POST /api/channels/:channelId/messages

- 要認証・要チャンネルアクセス
- リクエスト: `{ "content": string }`
- 処理: メッセージをDBに保存し、Socket.io経由で`message:new`をチャンネルルーム(`channel:<channelId>`)に配信する([F-004](features.md#f-004-チャンネル内テキストチャットリアルタイムmust))。HTTP経由でもSocket.io接続の有無によらず送信できるようにする(Socket.io未接続環境向けのフォールバック。クライアントはSocket.io未接続を検知した場合、`message:send`の代わりにこのエンドポイントを使って送信する)
- レスポンス(201): `{ "message": Messageオブジェクト }`
- エラー: `400`(本文のバリデーション)、`403`(チャンネルアクセス不可)、`404`(チャンネル不存在)

### Socket.ioイベント詳細

- 接続時の認証: ハンドシェイクの`auth.token`にJWTを渡す。検証に失敗した場合は接続を拒否する
- `channel:join`(client→server): `{ "channelId": uuid }`。チャンネル認可ミドルウェアと同じチェックを行い、通過すれば`channel:<channelId>`ルームに`socket.join`する。失敗時は`error`イベントで`{ "code": string, "message": string }`を返す
- `message:send`(client→server): `{ "channelId": uuid, "content": string }`。POST /api/channels/:channelId/messagesと同じ検証・保存処理を行う。失敗時は`error`イベントで`{ "code": string, "message": string }`を送信者にのみ返す
- `message:new`(server→client): `channel:<channelId>`ルームに対して、保存したメッセージ(`POST`のレスポンスと同じ形式の`message`オブジェクト)をブロードキャストする

---

## Phase 4: プロフィール設定・ダイレクトメッセージ(DM)

### バリデーションルール

- `displayName`: 1〜50文字(Phase 1と同じ、`users.display_name varchar(50)`)
- `status`: 0〜50文字(空文字・未指定でステータスをクリアできる。`users.status varchar(50)`)
- `avatarUrl`: 空文字・未指定でクリア可能。指定する場合は`http://`または`https://`で始まる2048文字以内の文字列([F-015](features.md#f-015-画像動画ファイルの添付could)(Phase 8)でCloudinaryアップロードのエンドポイントを実装するまでは、クライアントが別途取得したURL文字列をそのまま設定する暫定仕様とする)

### GET /api/users/me

- 要認証
- 処理: 自分のプロフィールを返す(S-006の「現在のプロフィール」表示用)
- レスポンス(200): `{ "user": { "id": uuid, "username": string, "displayName": string, "status": string | null, "avatarUrl": string | null } }`

### PUT /api/users/me

- 要認証
- リクエスト: `{ "displayName"?: string, "status"?: string | null, "avatarUrl"?: string | null }`(指定したフィールドのみ更新する)
- 処理: 自分のプロフィールを更新する([F-005](features.md#f-005-プロフィール設定should))
- レスポンス(200): `{ "user": { "id": uuid, "username": string, "displayName": string, "status": string | null, "avatarUrl": string | null } }`
- エラー: `400`(いずれかのフィールドがバリデーションルールを満たさない)

### GET /api/workspaces/:workspaceId/members

- 要認証・要ワークスペースメンバー
- 処理: 当該ワークスペースの`workspace_members`一覧をユーザー情報付きで返す(S-003のDM相手選択に使う)
- レスポンス(200): `{ "members": [{ "id": uuid, "username": string, "displayName": string, "status": string | null, "avatarUrl": string | null, "role": string }] }`
- エラー: `403`(ワークスペースのメンバーでない)

### DMのモデル化

- DMは`channels.type = "dm"`、`name = null`の2人用チャンネルとして表現する([F-006](features.md#f-006-ダイレクトメッセージdmshould))。`channel_members`に2人を登録する
- 同じワークスペース内で同じ2人の`type="dm"`チャンネルが既にあれば、それを再利用し新規作成しない
- チャンネルアクセス認可は既存の「チャンネル認可ミドルウェア」(Phase 3)で`type != "public"`のため`channel_members`の有無を見る分岐がそのまま適用される

### POST /api/dm

- 要認証・要ワークスペースメンバー
- リクエスト: `{ "workspaceId": uuid, "userId": uuid }`(`userId`はDM相手)
- 処理: `workspaceId`内に自分と`userId`の2人だけの`type="dm"`チャンネルが既にあればそれを返し、なければ新規作成する。既存チャンネルを再利用する場合、両者の`channel_members`行が無ければ復元する(Phase 7のキック→再招待後にDMを開き直すケースでチャンネルメンバーが欠けたままにならないようにするため、[F-012](features.md#f-012-管理者権限オーナーshould)関連)
- レスポンス(200 既存を再利用 / 201 新規作成): `{ "channel": { "id": uuid, "workspaceId": uuid, "type": "dm", "partner": { "id": uuid, "username": string, "displayName": string } } }`
- エラー:
  - `400`: `userId`が自分自身を指している
  - `403`: 自分が`workspaceId`のメンバーでない
  - `404`: 相手(`userId`)が`workspaceId`のメンバーでない(ユーザー自体が存在しない場合も含む)

### GET /api/dm

- 要認証
- クエリ: `workspaceId`(必須)
- 処理: 自分が参加している当該ワークスペースの`type="dm"`チャンネルを一覧で返す(S-003の「DM一覧」)
- レスポンス(200): `{ "channels": [{ "id": uuid, "workspaceId": uuid, "type": "dm", "partner": { "id": uuid, "username": string, "displayName": string } }] }`
- エラー: `403`(ワークスペースのメンバーでない)

---

## Phase 5: メッセージ編集・削除・絵文字リアクション

### Messageオブジェクトの形式(Phase 5)

Phase 3で定義した形式にフィールドを追加する。`GET/POST /api/channels/:channelId/messages`、`PUT/DELETE /api/messages/:id`のレスポンス、および`message:new`/`message:update`のSocket.ioイベントで共通して使う。

```
{
  "id": uuid,
  "channelId": uuid,
  "userId": uuid,
  "username": string,
  "displayName": string,
  "content": string,
  "isEdited": boolean,
  "isDeleted": boolean,
  "createdAt": string,
  "reactions": [{ "emoji": string, "userIds": [uuid, ...] }]
}
```

- `isDeleted=true`の場合、DBは論理削除のみで本文を消さないが、APIレスポンス上の`content`は空文字で返す(本文の不要な露出を避けるため)。クライアント側で`isDeleted`を見て「このメッセージは削除されました」のような表示に差し替える([F-007](features.md#f-007-メッセージ編集削除should)の代替フロー)
- `reactions`は絵文字ごとにリアクションしたユーザーIDをまとめたもの。件数は`userIds.length`、自分がリアクション済みかは`userIds.includes(自分のuserId)`でクライアント側が判定する

### バリデーションルール(Phase 5)

- `emoji`: フロントエンドが提供する固定のリアクション集合(👍/❤️/😂/🎉)のいずれかであること。この集合以外は`400`

### メッセージ操作共通の認可

- `PUT/DELETE/POST /api/messages/:id`系は、まず`:id`のメッセージが存在するかを確認し(`404`)、そのメッセージが属するチャンネルに対して「チャンネル認可ミドルウェア」(Phase 3)と同じアクセスチェックを行う(`403`)
- `PUT/DELETE`はさらに`messages.user_id`がリクエストユーザーと一致することを確認する(`docs/database.md`「認可方針」)。一致しなければ`403`
- `PUT`と`POST .../reactions`は、対象メッセージが既に`is_deleted=true`の場合`409`を返す(削除済みメッセージは編集・リアクション不可)

### PUT /api/messages/:id

- 要認証・要メッセージアクセス・要本人
- リクエスト: `{ "content": string }`
- 処理: 本文を更新し`is_edited=true`にする。Socket.io経由で`message:update`をチャンネルルームに配信する
- レスポンス(200): `{ "message": Messageオブジェクト }`
- エラー: `400`(本文のバリデーション)、`403`(チャンネルアクセス不可/本人でない)、`404`(メッセージ不存在)、`409`(削除済み)

### DELETE /api/messages/:id

- 要認証・要メッセージアクセス・要本人
- 処理: `is_deleted=true`にする(論理削除)。Socket.io経由で`message:update`をチャンネルルームに配信する
- レスポンス(200): `{ "message": Messageオブジェクト }`(`isDeleted=true`)
- エラー: `403`(チャンネルアクセス不可/本人でない)、`404`(メッセージ不存在)

### POST /api/messages/:id/reactions

- 要認証・要メッセージアクセス(本人以外のチャンネル参加者も可)
- リクエスト: `{ "emoji": string }`
- 処理: 既に自分が同じメッセージに同じ`emoji`でリアクション済みなら削除(トグルオフ)、そうでなければ追加する(トグルオン)。[F-008](features.md#f-008-絵文字リアクションshould)。Socket.io経由で`reaction:add`をチャンネルルームに配信する
- レスポンス(200): `{ "reactions": [{ "emoji": string, "userIds": [uuid, ...] }] }`(そのメッセージの更新後のリアクション一覧)
- エラー: `400`(`emoji`のバリデーション)、`403`(チャンネルアクセス不可)、`404`(メッセージ不存在)、`409`(削除済み)

### Socket.ioイベント詳細(Phase 5)

- `message:update`(server→client): メッセージの編集・削除後、`channel:<channelId>`ルームに更新後のMessageオブジェクトを`{ "message": Messageオブジェクト }`の形式でブロードキャストする
- `reaction:add`(server→client): リアクションの追加・削除(トグル)後、`channel:<channelId>`ルームに`{ "messageId": uuid, "reactions": [{ "emoji": string, "userIds": [uuid, ...] }] }`をブロードキャストする

---

## Phase 6: メンション(F-009) + 友人の招待機能(F-010)

### メンション抽出・保存

- メッセージ送信(`POST /api/channels/:channelId/messages`・`message:send`共通)時、本文から`@[a-zA-Z0-9_-]+`(usernameと同じ文字種)のパターンで`@ユーザー名`を抽出する(重複は除く)
- 抽出した各ユーザー名について、該当ユーザーが実在し、かつそのメッセージの投稿先チャンネルに対して「チャンネル認可ミドルウェア」(Phase 3)と同じ基準でアクセス権を持つ場合のみ、`mentions`テーブルに`(message_id, mentioned_user_id)`を保存する(該当しないユーザー名は無視し、エラーにはしない)
- メンションされたユーザーへの通知UI配信(バッジ表示等)はPhase 9([F-017](features.md#f-017-通知未読メッセージメンションcould))で対応するため、現時点では保存のみ行う

### POST /api/invitations

- 要認証
- リクエスト: `{ "workspaceId": uuid, "invitedUsername": string }`
- 処理: リクエストユーザーが`workspaceId`のワークスペースメンバーであることを確認する。`invitedUsername`のユーザーが実在すること、既に当該ワークスペースのメンバーでないこと、同じ組み合わせの`pending`招待が既に存在しないことを確認し、招待(`status="pending"`)を作成する。[F-010](features.md#f-010-友人の招待機能should)
- レスポンス(201): `{ "invitation": { "id": uuid, "workspaceId": uuid, "invitedBy": uuid, "invitedUsername": string, "status": string, "createdAt": string } }`
- エラー: `400`(`invitedUsername`のバリデーション)、`403`(リクエストユーザーがワークスペースメンバーでない)、`404`(ワークスペース不存在、または`invitedUsername`のユーザーが不存在)、`409`(既にメンバー、または既に`pending`の招待が存在する)

### GET /api/invitations

- 要認証
- 処理: リクエストユーザーの`username`と`invited_username`が一致し、`status="pending"`の招待一覧を返す
- レスポンス(200): `{ "invitations": [{ "id": uuid, "workspaceId": uuid, "workspaceName": string, "invitedBy": uuid, "invitedByUsername": string, "status": string, "createdAt": string }, ...] }`

### POST /api/invitations/:id/accept

- 要認証
- 処理: `:id`の招待が存在するか確認する(`404`)。招待の`invited_username`がリクエストユーザーの`username`と一致するか確認する(`403`)。`status`が`pending`であることを確認する(`409`、既に`accepted`の場合)。確認後、ワークスペースメンバー(`workspace_members`、`role="member"`)に追加し、招待の`status`を`accepted`にする(同時承諾のレースは`workspace_members`の`unique(workspace_id, user_id)`制約で防ぎ、重複作成時は既存メンバーシップを結果として扱う)
- レスポンス(200): `{ "workspace": { "id": uuid, "name": string, "ownerId": uuid, "role": "member" } }`
- エラー: `403`(`invited_username`がリクエストユーザーと不一致)、`404`(招待不存在)、`409`(既に`accepted`)

---

## Phase 7: プライベートチャンネル(F-011) + 管理者権限(F-012)

権限デシジョンテーブルは[docs/database.md「権限デシジョンテーブル」](database.md#権限デシジョンテーブルphase-7-f-012)を参照。

### DELETE /api/workspaces/:workspaceId/members/:userId

- 要認証・要ワークスペースメンバー
- 処理: リクエストユーザーが当該ワークスペースの`role="owner"`であることを確認する。対象`:userId`が当該ワークスペースのメンバーであることを確認する。対象がオーナー自身(`role="owner"`)の場合は拒否する。確認後、対象ユーザーの`workspace_members`の行を削除し、あわせて当該ワークスペース配下の全チャンネルの`channel_members`からも対象ユーザーの行を削除する(プライベートチャンネルへのアクセス権を残さないため、[F-012](features.md#f-012-管理者権限オーナーshould)の事後条件)
- レスポンス(200): `{ "workspaceId": uuid, "userId": uuid }`
- エラー: `403`(リクエストユーザーがオーナーでない、または対象がオーナー自身)、`404`(ワークスペース不存在、または対象ユーザーが当該ワークスペースのメンバーでない)

### DELETE /api/channels/:channelId

- 要認証
- 処理: `:channelId`が存在するか確認する(`404`)。リクエストユーザーが当該チャンネルが属するワークスペースの`role="owner"`であることを確認する(チャンネルの種別・作成者は問わない)。確認後、チャンネルを削除する(`channel_members`・`messages`等は`on delete cascade`で連動削除される)
- レスポンス(200): `{ "channel": { "id": uuid } }`
- エラー: `403`(リクエストユーザーが当該ワークスペースのオーナーでない)、`404`(チャンネル不存在)

---

## Phase 8: スレッド機能(F-013) + マークダウン記法(F-014)

ファイル添付(F-015)は[Phase 8b](#phase-8b-画像動画ファイルの添付f-015)を参照。

### スレッドの制約

- スレッド返信は1階層のみとする(返信への返信は不可)。`:parentId`が指すメッセージ自身が既に`parent_message_id`を持つ(=返信である)場合は`400`を返す
- `Messageオブジェクトの形式`(下記)に`parentMessageId`(返信の場合のみ非null)・`replyCount`(トップレベルメッセージのみ、返信数)を追加する
- チャンネル本体のメッセージ一覧(`GET /api/channels/:channelId/messages`)は、トップレベルのメッセージ(`parent_message_id IS NULL`)のみを返す(返信件数は`replyCount`で表示、[F-013](features.md#f-013-スレッド返信機能could)の事後条件)。返信本文の一覧はスレッドパネル用の下記エンドポイントで別途取得する

### Messageオブジェクトの形式(Phase 8での追加フィールド)

```json
{
  "id": "uuid",
  "channelId": "uuid",
  "userId": "uuid",
  "username": "string",
  "displayName": "string",
  "content": "string",
  "isEdited": false,
  "isDeleted": false,
  "createdAt": "ISO8601",
  "reactions": [],
  "parentMessageId": "uuid | null",
  "replyCount": 0
}
```

### GET /api/channels/:channelId/messages/:parentId/replies

- 要認証・要チャンネル認可(Phase 3のチャンネル認可ミドルウェアと同じ基準)
- 処理: `:parentId`のメッセージが存在し、当該チャンネルに属し、かつトップレベル(`parent_message_id IS NULL`)であることを確認する。確認後、`parent_message_id = :parentId`の返信を`created_at`昇順で全件返す
- レスポンス(200): `{ "parentMessage": Message, "replies": [Message, ...] }`
- エラー: `404`(親メッセージ不存在、または当該チャンネルに属さない)、`400`(`:parentId`が指すメッセージ自身が返信である場合)

### POST /api/channels/:channelId/messages/:parentId/replies

- 要認証・要チャンネル認可
- リクエスト: `{ "content": string }`(バリデーションはPhase 3の本文バリデーションと同じ)
- 処理: `:parentId`の検証は上記GETと同じ。検証後、`parent_message_id = :parentId`でメッセージを作成する。メンション抽出・保存(Phase 6)は返信にも適用する
- 配信: Socket.ioの`thread:reply`イベントで返信をチャンネルルームに配信し、あわせて親メッセージの`replyCount`更新を`message:update`イベントで配信する(チャンネル本体表示の返信件数をリアルタイムに更新するため)
- レスポンス(201): `{ "message": Message }`
- エラー: `400`(本文のバリデーション、または`:parentId`が返信を指す)、`404`(親メッセージ不存在、または当該チャンネルに属さない)

### Socket.ioイベント詳細(Phase 8)

- `thread:reply:send`(client→server): `{ "channelId": string, "parentMessageId": string, "content": string }`。処理内容は`POST .../replies`と同じ(チャンネル認可・`:parentId`検証・本文バリデーション)。エラー時は既存の`error`イベント(`{ "code": string, "message": string }`)を返す
- `thread:reply`(server→client): `{ "message": Message }`。返信が作成されたチャンネルのルームに配信する
- 返信作成時は`message:update`(Phase 5)も使って親メッセージ(更新後の`replyCount`を含む)をチャンネルルームに配信する

### マークダウンレンダリング(F-014)

- サーバー側では本文をそのまま(マークダウン記法を含むプレーンテキストとして)保存・送信する。変換・サニタイズは行わない
- フロントエンド側で表示時にのみ[react-markdown](tech-stack.md)でレンダリングする(太字・箇条書き・コードブロック等)。`dangerouslySetInnerHTML`を使わず、既定で生HTMLを解釈しないため、メッセージ本文に含まれるHTML/スクリプトはエスケープされプレーンテキストとして表示される(XSS対策)

---

## Phase 8b: 画像・動画ファイルの添付(F-015)

アップロードと送信を2段階に分ける(クライアントがまず`POST /api/attachments`でファイルをCloudinaryにアップロードしてURLを取得し、そのURLを含めてメッセージ送信エンドポイントを呼ぶ)。

### バリデーションルール

- 添付ファイルはMIMEタイプが`image/*`または`video/*`のいずれかに一致するもののみ許可する(`docs/database.md`の`attachments.file_type`は`image`/`video`の2値)
- ファイルサイズは10MBまで
- メッセージ本文(`content`)は、添付がある場合に限り空文字を許可する(画像・動画のみの投稿を許可するため)。添付がない場合は従来通りPhase 3のバリデーション(1〜4000文字)を適用する

### POST /api/attachments

- 要認証
- リクエスト: `multipart/form-data`、フィールド名`file`(1ファイルのみ)
- 処理: ファイルのMIMEタイプ・サイズを検証した後、Cloudinaryにアップロードする(チャンネル・メッセージとの紐付けはまだ行わない。紐付けは後続の`POST .../messages`または`POST .../replies`で行う)
- レスポンス(201): `{ "attachment": { "url": "string(Cloudinaryの配信URL)", "fileType": "image" | "video" } }`
- エラー: `400`(画像・動画以外のファイル形式、ファイルサイズ超過、ファイル未指定)、`401`(未認証)、`502`(Cloudinary側のアップロード失敗)

### POST /api/channels/:channelId/messages ・ POST /api/channels/:channelId/messages/:parentId/replies の変更

- リクエストに`attachment`(省略可): `{ "url": "string", "fileType": "image" | "video" }`を追加する。`url`は`POST /api/attachments`のレスポンスをそのまま渡す想定とし、サーバー側では`https://res.cloudinary.com/<このアプリのCLOUDINARY_CLOUD_NAME>/`で始まるURLのみ受理する(`res.cloudinary.com`は全ユーザー共有のドメインのため、ドメインのみの確認では他人のCloudinaryアカウントの画像URLを添付として送信できてしまう。自分のcloud_name配下のパスであることまで確認することで、クライアントが任意のURLを指定してメッセージに紐付けることを防ぐ)
- `attachment`指定時は本文(`content`)を省略または空文字にできる(上記バリデーションルール参照)
- 保存したメッセージの`attachments`配列(1要素)に反映される(下記「Messageオブジェクトの形式」参照)

### Socket.ioイベント詳細(Phase 8b)

- `message:send`・`thread:reply:send`(client→server)に、上記と同じ`attachment`(省略可)フィールドを追加する。検証ルールもREST版と同じ

### Messageオブジェクトの形式(Phase 8bでの追加フィールド)

```json
{
  "...": "(Phase 1・5・8のフィールドは省略)",
  "attachments": [
    { "url": "string", "fileType": "image" }
  ]
}
```

- `attachments`は常に配列で返す(現時点では1メッセージにつき0件または1件。`docs/database.md`の`attachments`テーブルは1対多のため、将来複数添付に対応する余地を残す)
- `is_deleted=true`のメッセージは`content`と同様に`attachments`も空配列で返す

---

## Phase 9: メッセージ検索(F-016) + 通知(未読メッセージ・メンション)(F-017)

### 未読・メンション集計の考え方

- 「未読」は、自分以外のユーザーが投稿したメッセージのうち、自分がそのチャンネルを最後に既読化した日時(`channel_members.last_read_at`)より後に作成されたものの件数とする
- パブリックチャンネルは、ワークスペースメンバーであれば`channel_members`に行が無くてもアクセスできる(Phase 3のチャンネル認可ミドルウェア参照)。そのため、まだ一度も既読化(`POST .../read`)を行っていないパブリックチャンネルでは`channel_members`の行が存在しないことがある。この場合は、`workspace_members.joined_at`(ワークスペース参加日時)を未読集計の起点として使う(private/dmはアクセスに`channel_members`の行を要するため、この代替は発生しない)
- 「メンション」は、自分宛ての`mentions`(Phase 6)のうち、上記と同じ起点より後に作成されたものの件数とする

### POST /api/channels/:channelId/read

- 要認証・要チャンネル認可(Phase 3のチャンネル認可ミドルウェアと同じ基準)
- 処理: リクエストユーザーの`channel_members`行の`last_read_at`を現在時刻で更新する。行が存在しない場合(主にパブリックチャンネルで未作成の場合)は新規作成する(この作成は既読追跡のみが目的で、認可には影響しない。認可はチャンネル種別に基づく既存の判定を変更しない)
- 配信: Socket.ioの`notification:new`イベントで、リクエストユーザー自身の個人ルームへ`{ "channelId": string, "unreadCount": 0, "mentionCount": 0 }`を配信する(複数タブ・複数デバイスでの表示を揃えるため)
- レスポンス(200): `{ "channelId": string, "lastReadAt": "ISO8601" }`
- エラー: `404`(チャンネル不存在)、`403`(アクセス権なし)、`401`(未認証)

### GET /api/workspaces/:workspaceId/unread

- 要認証・要ワークスペースメンバー
- 処理: リクエストユーザーがアクセス可能な(パブリック全て、および自分が`channel_members`に存在するprivate/dmの)全チャンネルについて、上記の集計方法で未読件数・メンション件数を算出する
- レスポンス(200): `{ "badges": [{ "channelId": string, "unreadCount": number, "mentionCount": number }, ...] }`
- エラー: `403`(ワークスペースメンバーでない)、`404`(ワークスペース不存在)、`401`(未認証)

### GET /api/search

- 要認証
- クエリパラメータ: `workspaceId`(必須、uuid)、`q`(必須、検索キーワード、1〜200文字)
- 処理: リクエストユーザーが`workspaceId`のワークスペースメンバーであることを確認した後、そのワークスペース内でリクエストユーザーがアクセス可能な(パブリック全て、および自分が`channel_members`に存在するprivate/dmの)チャンネル・DMのメッセージのうち、`content`に`q`を含む(大小文字区別なしの部分一致)ものを、新しい順に最大50件返す(削除済みメッセージは対象外)
- レスポンス(200): `{ "results": [{ "message": Message, "channel": { "id": uuid, "name": "string | null", "type": "public" | "private" | "dm" } }, ...] }`
- エラー: `400`(`workspaceId`または`q`のバリデーション)、`403`(ワークスペースメンバーでない)、`404`(ワークスペース不存在)、`401`(未認証)

### Socket.ioイベント詳細(Phase 9)

- `notification:new`(server→client): `{ "channelId": string, "unreadCount": number, "mentionCount": number }`。リクエストユーザー個人のルーム(サーバー内部でソケット接続時に自動的に参加させる)へ配信する
- 配信タイミング: (1) チャンネルにメッセージが投稿された時、投稿者以外の受信対象ユーザー(パブリックチャンネルはワークスペースメンバー全員、それ以外は`channel_members`)それぞれへ、そのチャンネルの最新の未読・メンション件数を配信する。(2) `POST /api/channels/:channelId/read`で自分自身の既読化を行った時、ゼロ件のバッジを自分自身の個人ルームへ配信する(複数タブ対応)
