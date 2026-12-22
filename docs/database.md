# RaiseChat データベース設計

- 作成日: 2026-12-20
- 版: 0.1
- 関連: [要件定義書](requirements.md)、[技術スタック](tech-stack.md)(PostgreSQL/Prisma)

[requirements.md](requirements.md) の「7. データ要件」の詳細版。認証をSupabase等の外部Authサービスに委ねず自前実装するため、パスワードハッシュも含めて`users`テーブルで管理する。DMは「2人用のチャンネル」として`channels`(type=dm)にモデル化し、通常のチャンネルとテーブルを共通化する。

## ER図

```mermaid
erDiagram
    USERS ||--o{ WORKSPACE_MEMBERS : "所属する"
    USERS ||--o{ CHANNEL_MEMBERS : "参加する"
    USERS ||--o{ MESSAGES : "投稿する"
    USERS ||--o{ REACTIONS : "付ける"
    USERS ||--o{ MENTIONS : "メンションされる"
    USERS ||--o{ INVITATIONS : "招待する/される"
    WORKSPACES ||--o{ WORKSPACE_MEMBERS : "持つ"
    WORKSPACES ||--o{ CHANNELS : "持つ"
    WORKSPACES ||--o{ INVITATIONS : "発行する"
    CHANNELS ||--o{ CHANNEL_MEMBERS : "持つ"
    CHANNELS ||--o{ MESSAGES : "持つ"
    MESSAGES ||--o{ MESSAGES : "返信する(スレッド)"
    MESSAGES ||--o{ ATTACHMENTS : "添付される"
    MESSAGES ||--o{ REACTIONS : "付けられる"
    MESSAGES ||--o{ MENTIONS : "含む"

    USERS {
        uuid id
        string username
        string password_hash
        string display_name
        string avatar_url
        string status
        timestamp created_at
    }
    WORKSPACES {
        uuid id
        string name
        uuid owner_id
        timestamp created_at
    }
    WORKSPACE_MEMBERS {
        uuid id
        uuid workspace_id
        uuid user_id
        string role
        timestamp joined_at
    }
    CHANNELS {
        uuid id
        uuid workspace_id
        string name
        string type
        uuid created_by
        timestamp created_at
    }
    CHANNEL_MEMBERS {
        uuid id
        uuid channel_id
        uuid user_id
        timestamp joined_at
        timestamp last_read_at
    }
    MESSAGES {
        uuid id
        uuid channel_id
        uuid user_id
        uuid parent_message_id
        text content
        boolean is_edited
        boolean is_deleted
        timestamp created_at
        timestamp updated_at
    }
    ATTACHMENTS {
        uuid id
        uuid message_id
        string url
        string file_type
        timestamp created_at
    }
    REACTIONS {
        uuid id
        uuid message_id
        uuid user_id
        string emoji
        timestamp created_at
    }
    MENTIONS {
        uuid id
        uuid message_id
        uuid mentioned_user_id
        timestamp created_at
    }
    INVITATIONS {
        uuid id
        uuid workspace_id
        uuid invited_by
        string invited_username
        string status
        timestamp created_at
    }
```

## テーブル定義

### users

| 列名 | 型 | 制約 | 説明 |
|---|---|---|---|
| id | uuid | PK | |
| username | varchar(32) | unique, not null | ログインに使うユーザーID |
| password_hash | varchar(255) | not null | bcryptでハッシュ化したパスワード |
| display_name | varchar(50) | not null | 表示名 |
| avatar_url | text | null可 | アバター画像(Cloudinary) |
| status | varchar(50) | null可 | 例: 「取り込み中」 |
| created_at | timestamp | not null, default now() | |

### workspaces

| 列名 | 型 | 制約 | 説明 |
|---|---|---|---|
| id | uuid | PK | |
| name | varchar(100) | not null | |
| owner_id | uuid | FK(users.id), not null | 管理者権限を持つ作成者 |
| created_at | timestamp | not null, default now() | |

### workspace_members

| 列名 | 型 | 制約 | 説明 |
|---|---|---|---|
| id | uuid | PK | |
| workspace_id | uuid | FK(workspaces.id) on delete cascade, not null | |
| user_id | uuid | FK(users.id) on delete cascade, not null | |
| role | varchar(20) | not null, default 'member' | `owner` / `member` |
| joined_at | timestamp | not null, default now() | |

- `unique(workspace_id, user_id)`

### channels

| 列名 | 型 | 制約 | 説明 |
|---|---|---|---|
| id | uuid | PK | |
| workspace_id | uuid | FK(workspaces.id) on delete cascade, not null | |
| name | varchar(100) | not null | DMの場合は未使用(null許容) |
| type | varchar(20) | not null | `public` / `private` / `dm` |
| created_by | uuid | FK(users.id), not null | |
| dm_key | varchar(73) | null可 | `type="dm"`のみ使用。2人のuser_idを昇順でソートして`:`で連結した文字列(例: `<小さいuuid>:<大きいuuid>`)。同じ2人のDMが重複作成されないよう一意制約の対象にする([F-006](features.md#f-006-ダイレクトメッセージdmshould)) |
| created_at | timestamp | not null, default now() | |

- `unique(workspace_id, dm_key)`(`dm_key`がnullの行同士は一意制約の対象外になるため、`public`/`private`チャンネルには影響しない)

### channel_members

| 列名 | 型 | 制約 | 説明 |
|---|---|---|---|
| id | uuid | PK | |
| channel_id | uuid | FK(channels.id) on delete cascade, not null | |
| user_id | uuid | FK(users.id) on delete cascade, not null | |
| joined_at | timestamp | not null, default now() | |
| last_read_at | timestamp | null可 | 未読バッジ([F-017](features.md#f-017-通知未読メッセージメンションcould))の算出に使用 |

- `unique(channel_id, user_id)`
- プライベートチャンネル・DMへのアクセス可否は、このテーブルに行があるかどうかで判定する(アプリ側の認可チェック)
- パブリックチャンネルはワークスペースメンバー全員がアクセスでき、アクセス判定にこのテーブルを使わないため、メンバー全員分の行が常に存在するとは限らない(作成者以外は行を持たないまま参加できる)。`last_read_at`はこの行が無いと持てないため、`POST /api/channels/:channelId/read`([詳細](api.md#post-apichannelschannelidread))実行時に行が無ければ作成する(この作成はあくまで既読追跡のためであり、アクセス判定ロジック自体は変えない)。行がまだ無い間の未読集計の起点は`workspace_members.joined_at`で代替する([詳細](api.md#phase-9-メッセージ検索f-016--通知未読メッセージメンションf-017))

### messages

| 列名 | 型 | 制約 | 説明 |
|---|---|---|---|
| id | uuid | PK | |
| channel_id | uuid | FK(channels.id) on delete cascade, not null | |
| user_id | uuid | FK(users.id), not null | |
| parent_message_id | uuid | FK(messages.id) on delete cascade, null可 | スレッド返信の場合に親メッセージを指す([F-013](features.md#f-013-スレッド返信機能could)) |
| content | text | not null | マークダウン記法を含む本文([F-014](features.md#f-014-マークダウン記法対応could)) |
| is_edited | boolean | not null, default false | |
| is_deleted | boolean | not null, default false | 論理削除([F-007](features.md#f-007-メッセージ編集削除should)) |
| created_at | timestamp | not null, default now() | |
| updated_at | timestamp | not null, default now() | |

### attachments

| 列名 | 型 | 制約 | 説明 |
|---|---|---|---|
| id | uuid | PK | |
| message_id | uuid | FK(messages.id) on delete cascade, not null | |
| url | text | not null | Cloudinaryの配信URL |
| file_type | varchar(20) | not null | `image` / `video` |
| created_at | timestamp | not null, default now() | |

### reactions

| 列名 | 型 | 制約 | 説明 |
|---|---|---|---|
| id | uuid | PK | |
| message_id | uuid | FK(messages.id) on delete cascade, not null | |
| user_id | uuid | FK(users.id) on delete cascade, not null | |
| emoji | varchar(20) | not null | 絵文字コード |
| created_at | timestamp | not null, default now() | |

- `unique(message_id, user_id, emoji)`(同じ絵文字の二重押下を防ぐ)

### mentions

| 列名 | 型 | 制約 | 説明 |
|---|---|---|---|
| id | uuid | PK | |
| message_id | uuid | FK(messages.id) on delete cascade, not null | |
| mentioned_user_id | uuid | FK(users.id) on delete cascade, not null | |
| created_at | timestamp | not null, default now() | |

### invitations

| 列名 | 型 | 制約 | 説明 |
|---|---|---|---|
| id | uuid | PK | |
| workspace_id | uuid | FK(workspaces.id) on delete cascade, not null | |
| invited_by | uuid | FK(users.id), not null | |
| invited_username | varchar(32) | not null | 招待先のユーザーID |
| status | varchar(20) | not null, default 'pending' | `pending` / `accepted` |
| created_at | timestamp | not null, default now() | |

- `unique(workspace_id, invited_username) where status = 'pending'`(部分一意インデックス。同じワークスペース・招待先ユーザー名への`pending`招待の重複作成を防ぐ。`accepted`の古い行は対象外とすることで、メンバーが後で抜けた場合などの再招待を妨げない)

## 認可方針(共通)

Supabase RLSのようなDBレベルの行制御は使わず、**アプリ(Express)側のミドルウェアで認可チェック**を行う方針とする。

- チャンネルへのアクセス: リクエストのユーザーIDが`channel_members`に存在するかを都度確認する(パブリックチャンネルは`workspace_members`の存在で代替)
- ワークスペース管理操作(キック・チャンネル削除): `workspace_members.role = 'owner'`であることを確認する(ワークスペースへの招待はメンバーなら誰でも可能。[F-010](features.md#f-010-友人の招待機能should)、下記デシジョンテーブル参照)
- メッセージの編集・削除: `messages.user_id`がリクエストのユーザーIDと一致することを確認する

## 権限デシジョンテーブル(Phase 7, F-012)

役割(`workspace_members.role`)×操作の許可マトリクス。◯は許可、✕は`403 FORBIDDEN`。

| 操作 | owner | member |
|---|---|---|
| ワークスペースへの招待(F-010) | ◯ | ◯ |
| プライベートチャンネル作成(F-011) | ◯ | ◯ |
| メンバーのキック(F-012) | ◯(ただし自分自身=オーナーはキック不可) | ✕ |
| チャンネルの削除(F-012) | ◯(ワークスペース内の任意のチャンネル。パブリック/プライベート問わず) | ✕ |

- メンバーがキックされた場合、そのワークスペース配下の全チャンネルの`channel_members`からも当該ユーザーの行を削除する(プライベートチャンネルへのアクセス権を残さないため)
- オーナーは各ワークスペースに1人のみ(`workspaces.owner_id`)であり、オーナー自身をキック対象にすることはできない(オーナー交代機能は本フェーズの対象外)

## インデックス方針

- `messages(channel_id, created_at)`: チャンネル内のメッセージ履歴を時系列で取得するため
- `channel_members(user_id)`: ユーザーが参加しているチャンネル一覧を取得するため
- `mentions(mentioned_user_id)`: 自分宛てのメンション一覧・未読バッジの算出のため
