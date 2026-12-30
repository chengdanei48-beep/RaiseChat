# RaiseChat

Slack風のワークスペース/チャンネル型リアルタイムチャットアプリです。学習目的で、要件定義から設計・実装まで一通り作ります。ワークスペースを作成してチャンネルで話題ごとにやり取りしたり、DMで個別に相談したりできます。メッセージの編集・削除、絵文字リアクション、メンション、スレッド返信、画像・動画の添付、メッセージ検索にも対応します。

- ワークスペース単位の登録制で利用します(全体公開はしません)。
- ボイスチャンネル(音声・映像通話)は対象外です(詳細は [要件定義書](docs/requirements.md) 2.2節)。
- 要件定義・設計(`docs/`)に基づき、[実装ロードマップ](docs/roadmap.md)のフェーズに沿って実装を進めます。現在はPhase 0〜10(Must〜Could機能一式、E2E通しテスト・性能測定)まで実装済みで、本番環境(Vercel/Render/Neon)へのデプロイも完了しています。`master`マージで自動デプロイされる仕組みを含め、詳細は[デプロイ・リリース方針](docs/deployment.md)を参照してください。

## 主な機能

| 区分 | 内容 | 優先度 |
|---|---|---|
| ユーザー登録・ログイン・ログアウト | ユーザーID+パスワードによる登録・ログイン(メール認証不要) | Must |
| ワークスペースの新規作成 | ワークスペースを作成し、作成者がオーナー(管理者権限)になる | Must |
| チャンネルの新規作成(パブリック) | ワークスペース内に話題別のチャンネルを作成 | Must |
| チャンネル内テキストチャット | Socket.ioによるリアルタイムメッセージ配信 | Must |
| プロフィール設定 | アバター画像・表示名・ステータスの設定 | Should |
| ダイレクトメッセージ(DM) | 1対1の非公開チャット | Should |
| メッセージ編集・削除 | 投稿者本人のみ編集・削除可能 | Should |
| 絵文字リアクション | メッセージへの絵文字リアクション | Should |
| メンション | `@ユーザー名`で名指しし通知する | Should |
| 友人の招待機能 | ワークスペースへの招待 | Should |
| プライベートチャンネル | 招待制のチャンネル | Should |
| 管理者権限(オーナー) | メンバー招待・キック、チャンネル削除 | Should |
| スレッド(返信)機能 | メッセージへの返信をまとめて表示 | Could |
| マークダウン記法対応 | メッセージ本文の装飾表示 | Could |
| 画像・動画ファイルの添付 | Cloudinary経由でのファイル添付 | Could |
| メッセージ検索 | 参加チャンネル・DM横断のキーワード検索 | Could |
| 通知 | 未読メッセージ・メンションのバッジ表示 | Could |

機能の詳細(ユースケース)は [機能要件](docs/features.md)、画面は [画面設計](docs/screens.md) を参照してください。

**対象外**: ボイスチャンネル(音声・映像通話)。

## 技術スタック

無料枠で完結し、1人開発でも運用しやすい構成を選定しています。バージョンと選定理由・組み合わせ上の整合性チェックは [技術スタック](docs/tech-stack.md) を参照してください。

| 区分 | 技術 |
|---|---|
| フロントエンド | Next.js(React + TypeScript) |
| バックエンドAPI・リアルタイム通信 | Node.js + Express + Socket.io |
| データベース | PostgreSQL(Prisma ORM、Neon等の無料枠) |
| 認証 | 自前実装(bcrypt + JWT、外部Authサービスは使わない) |
| ファイルストレージ | Cloudinary(無料枠) |
| ホスティング | Vercel(フロントエンド)+ Render等(APIサーバー) |
| テスト | Vitest + React Testing Library(単体)、Playwright(E2E) |

## ドキュメント

| ファイル | 内容 |
|---|---|
| [docs/requirements.md](docs/requirements.md) | 要件定義書(背景・目的・スコープ・ペルソナ・非機能要件・制約・リスク・マイルストーン・変更履歴。各詳細ドキュメントへのハブ) |
| [docs/features.md](docs/features.md) | 機能要件(F-001〜F-017のユースケース: アクター・事前条件・基本フロー・事後条件) |
| [docs/screens.md](docs/screens.md) | 画面一覧(S-001〜S-008)・画面遷移図(Mermaid) |
| [docs/database.md](docs/database.md) | ER図・テーブル定義・認可方針 |
| [docs/tech-stack.md](docs/tech-stack.md) | 技術スタックのバージョン・選定理由・組み合わせの整合性チェック結果 |
| [docs/roadmap.md](docs/roadmap.md) | 実装のフェーズ計画・テスト方針・API仕様書作成タイミング・性能テスト・CI方針 |
| [docs/deployment.md](docs/deployment.md) | デプロイ・リリース方針(GitHub Flow、自動デプロイの仕組み、セットアップ手順) |
| [CLAUDE.md](CLAUDE.md) | 開発フロー・ポート規約などの開発ルール |

## 画面

| ID | 画面名 | 概要 |
|---|---|---|
| S-001 | ログイン/新規登録 | ユーザーID・パスワードでログイン、または新規登録 |
| S-002 | ワークスペース作成・選択 | 参加中のワークスペース一覧、新規作成 |
| S-003 | メイン画面 | ログイン後の最初の画面。チャンネル一覧・DM一覧+メッセージエリア |
| S-004 | スレッドパネル | メッセージへの返信一覧 |
| S-005 | チャンネル作成・設定 | パブリック/プライベートの切り替え、招待 |
| S-006 | プロフィール設定 | アバター・表示名・ステータス |
| S-007 | ワークスペース管理 | オーナー向け: メンバー招待・キック |
| S-008 | メッセージ検索結果 | キーワードでの横断検索 |

画面遷移図は [docs/screens.md](docs/screens.md) を参照してください。

## データ設計

テーブルは `users` / `workspaces` / `workspace_members` / `channels` / `channel_members` / `messages` / `attachments` / `reactions` / `mentions` / `invitations` です。認証情報(パスワードハッシュ)も含めて自前の`users`テーブルで管理します。詳細は [データベース設計](docs/database.md) を参照してください。

## セットアップ・起動

`apps/web`(Next.js)と`apps/server`(Express + Socket.io)それぞれで `npm install` 後、`.env.example` を参考に `.env.local` を用意し、`npm run dev` で起動します。既定ポートはフロントエンドが3000、APIサーバーが4000です(詳細・ポート規約は [CLAUDE.md](CLAUDE.md) 参照)。

## 開発の進め方

1. 作業前に GitHub Issue を作成する(`gh issue create`)
2. `種別/issue番号-概要` の専用ブランチを作る(例: `feature/3-channel-chat`)
3. main へ直接 push せず、PR(本文に `Closes #3` など)経由でマージする

詳細は [CLAUDE.md](CLAUDE.md) を参照してください。
