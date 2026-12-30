# RaiseChat デプロイ・リリース方針

- 作成日: 2026-12-29
- 版: 0.1
- 関連: [要件定義書](requirements.md)、[技術スタック](tech-stack.md)、[実装ロードマップ](roadmap.md)、[要件外提案管理台帳](proposals.md)(P-001)

## 1. 採用する方針: GitHub Flow + 自動デプロイ(1段構え)

[CLAUDE.md](../CLAUDE.md)の開発フロー(Issueごとに専用ブランチを作成し、PR経由で`master`にマージする)は、そのまま**GitHub Flow**というブランチ運用モデルに相当する。

- `master`(main)は常に「デプロイ可能な状態」を保つ唯一の長命ブランチ
- 作業は必ず`種別/issue番号-概要`ブランチで行い、PRでレビュー・CI(`npm run lint`/`typecheck`/`build`/`test`、Playwright E2E)を通してから`master`にマージする
- **`master`にマージされたら、自動的に本番環境(Vercel/Render)へデプロイする**

検証環境(staging)を別に設ける「2段構え」(後述)は採用しない。`master`へのマージ = 本番反映、という1段構えである。

## 1-1. 本番URL(2026-12-30 稼働開始)

| サービス | URL |
|---|---|
| フロントエンド(Vercel) | https://raise-chat-5zny-irrowadri-mouchi1.vercel.app |
| APIサーバー(Render) | https://raisechat-ky0p.onrender.com(ヘルスチェック: `/health`) |

ログイン/新規登録→ワークスペース作成までの疎通確認済み。GitHub Secretsの`PRODUCTION_WEB_URL`/`PRODUCTION_API_URL`にも同じURLを設定済みで、`master`マージ後に[deploy-verify.yml](../.github/workflows/deploy-verify.yml)が自動でヘルスチェックを行う。

## 2. 環境構成

| 環境 | ブランチ | デプロイ先 |
|---|---|---|
| 本番(production) | `master` | フロントエンド: Vercel / APIサーバー: Render / DB: Neon |

検証用の別環境は用意しない。学習目的・1人開発で、かつ全体公開しない(ワークスペース単位の登録制)という要件定義書の性質上、本番環境1つで十分と判断した。

## 3. 自動デプロイの仕組み

デプロイの自動化は2段階に分かれる。

### 3-1. デプロイのトリガー(Vercel/Render側のGit連携機能を使う)

Vercel・RenderはいずれもGitHubリポジトリと連携するだけで、指定ブランチ(`master`)へのpush/マージを検知して自動的にビルド・デプロイする機能を標準で持つ。GitHub Actions側で明示的に「デプロイを実行する」処理を書く必要はない。

- **Vercel**: プロジェクト作成時にGitHubリポジトリを連携し、「Production Branch」を`master`に設定する。以後`master`へのマージで自動的に本番ビルド・デプロイが走る。
- **Render**: Web Service作成時にGitHubリポジトリを連携し、「Auto-Deploy」を有効化、対象ブランチを`master`に設定する。以後`master`へのpushで自動的に再ビルド・再起動される。

### 3-2. デプロイ後の検証(GitHub Actionsでスモークテスト)

トリガー自体はVercel/Render側に任せるが、「本当に反映されたか」をGitHub Actions側で確認する仕組みを用意する([.github/workflows/deploy-verify.yml](../.github/workflows/deploy-verify.yml))。

- `master`へのpushをトリガーに、デプロイが反映されるまで少し待ってから、APIサーバーのヘルスチェックエンドポイント(`GET /health`、`apps/server/src/app.ts`に実装済み)と、フロントエンドのトップページへ`curl`でリクエストし、正常応答(200系)を確認する
- 本番URLはリポジトリのSecrets(`PRODUCTION_WEB_URL`、`PRODUCTION_API_URL`)に設定する。**Vercel/Renderとの連携が済み、実際の本番URLが発行されるまではSecretsが空なので、ワークフローは失敗せず安全にスキップする**

## 4. セットアップ手順(ユーザー側で実施が必要な作業)

以下はアカウント作成・外部サービスの管理画面上の操作であり、Claude Codeでは代行できないため、ユーザー自身が行う。依存関係があるため、**Neon→Render→Vercelの順**で進める(DBが無いとAPIサーバーが起動できず、APIサーバーが無いとフロントエンドの疎通確認ができないため)。

1. **Neon(DB)**: アカウント作成 → PostgreSQLプロジェクト作成 → 接続文字列(Connection string)を控える
2. **Render(APIサーバー)**: アカウント作成 → `apps/server`をルートとしてWeb Service作成 → GitHubリポジトリ連携 → Auto-Deployを有効化・対象ブランチを`master`に設定 → 環境変数(`DATABASE_URL`に手順1の接続文字列、JWTシークレット、Cloudinary APIキー等、`apps/server/.env.example`参照)を設定 → 初回デプロイ後、本番DBに対して`npx prisma migrate deploy`を実行 → 発行されたURLの`/health`で正常応答を確認
3. **Vercel(フロントエンド)**: アカウント作成 → `apps/web`をルートとしてプロジェクト作成 → GitHubリポジトリ連携 → Production Branchを`master`に設定 → 環境変数(手順2で発行されたAPIサーバーのURL等、`apps/web/.env.example`参照)を設定 → 初回デプロイ後、ログイン等の疎通確認
4. **GitHubリポジトリのSecrets**: `Settings > Secrets and variables > Actions`で以下を追加
   - `PRODUCTION_WEB_URL`(手順3で発行されたURL。例: `https://raisechat.vercel.app`)
   - `PRODUCTION_API_URL`(手順2で発行されたURL。例: `https://raisechat-api.onrender.com`)

JWTシークレット・DB接続文字列・Cloudinary APIキーは、GitHubのSecretsやコミットには含めず、Vercel/Renderそれぞれの環境変数設定機能で直接設定する([CLAUDE.md](../CLAUDE.md)の方針通り)。

## 5. 比較検討した代替案(記録)

### 5-1. Gitフロー(Git Flow)

`main`/`develop`/`feature/*`/`release/*`/`hotfix/*`という複数の長命・短命ブランチを役割ごとに使い分ける厳格なモデル。

- メリット: リリースタイミングを人為的に区切れる。複数バージョンの並行サポートがしやすい
- デメリット: ブランチの種類が多く操作が複雑。頻繁な自動デプロイとは相性が悪い
- 判断: 本プロジェクトはリリース頻度が低い・複数バージョン並行サポートの必要がないパッケージソフト的性質を持たないため、採用しない

### 5-2. 2段構え(検証環境+本番環境、GitLab Flow的構成)

`master`へのマージで検証環境(staging)へ自動デプロイし、検証後に`master`→`production`ブランチへマージすることで本番環境へ反映する構成。

| 観点 | メリット | デメリット |
|---|---|---|
| 本番の安全性 | 検証環境で確認してから本番に出せる。切り戻しも容易 | - |
| 運用コスト | - | デプロイ先・DB・環境変数がすべて2系統になり管理コストが倍増 |
| 無料枠 | - | Render/Neonの無料枠はサービス数・プロジェクト数に制限があり、2系統目が無料枠を超過しやすい |
| 判断コスト | - | 「いつ`production`へ反映するか」の運用ルールが毎回必要になり、1人開発だと形骸化しやすい |

判断: 学習目的・1人開発・無料枠・全体公開なし(現状ユーザー数は実質0〜友人数名)という性質上、2段構えは明らかにオーバースペック。将来、実際に友人を招待して使い始め「検証環境が欲しい」という具体的必要性が出た時点で移行を検討する。

### 5-3. 結論

**GitHub Flow(1段構え、`master`マージ=本番自動デプロイ)を採用**。CLAUDE.mdの既存の開発フロー(Issue→専用ブランチ→PR→`master`マージ)にそのまま乗る形であり、追加の学習・運用コストが最小で済む。
