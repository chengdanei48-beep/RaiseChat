# CLAUDE.md

このファイルはこのリポジトリで作業する際にClaude Codeが厳守すべきルールを定める。

## プロジェクト

Slack風のワークスペース/チャンネル型リアルタイムチャットアプリ「RaiseChat」(学習用)。ユーザー登録・ワークスペース/チャンネル作成・チャンネル内チャット・DM・スレッド・絵文字リアクション・メンション・メッセージ検索・管理者権限・通知を持つ。全体公開はせず、ワークスペース単位の登録制で利用する。仕様の正は `docs/`(要件定義書 `docs/requirements.md`、機能要件 `docs/features.md`、画面設計 `docs/screens.md`、データベース設計 `docs/database.md`、技術スタック `docs/tech-stack.md`、API・Socket.io仕様 `docs/api.md`)。実装が docs と食い違う場合は docs を正として直す(docs に無い実在機能は docs へ追記)。

要件定義・設計(`docs/`)に基づき、本実装を[実装ロードマップ](docs/roadmap.md)のフェーズに沿って進める。

## 要件外の提案機能の扱い(厳守)

`docs/requirements.md`・`docs/features.md`・`docs/screens.md`・`docs/database.md` に明記されていない機能・仕様を提案したくなった場合、**ユーザーの承認なしに実装してはならない**。[要件外提案管理台帳](docs/proposals.md)に提案内容を記録し、ユーザーに提示して承認を得てから実装する。手順の詳細は `docs/proposals.md` を参照。

## 技術スタック

Next.js(フロントエンド)+ Node.js/Express + Socket.io(API・リアルタイム通信)+ PostgreSQL(Prisma)+ Vercel/Render。バージョン・選定理由・整合性チェックの詳細は `docs/tech-stack.md` を参照。

- 認証はSupabase等の外部サービスに頼らず自前実装する(bcryptでパスワードハッシュ化、JWTでセッション管理)。生パスワード・JWTシークレットをログや応答に含めない。
- リアルタイム配信はSocket.io経由で行い、クライアントから直接DBを操作しない(すべてExpress API / Socket.ioサーバー経由)。
- テーブル定義は `docs/database.md` を正とする。Prismaスキーマ・マイグレーションを変更したら同じPRでdocsも更新する。
- 認可チェック(チャンネルメンバーか、ワークスペースオーナーか等)は `docs/database.md`「認可方針」の通りAPI側ミドルウェアで行う。クライアント側のUI非表示だけに頼らない。

## 画面の見た目(方針)

各フェーズで画面を実装する際は、同じフェーズ内で最低限のCSS(余白・配置・色程度の、読みやすく崩れていない見た目)を都度足す。本格的なデザイン(配色・コンポーネント設計等のデザインシステム)は別途相談して決める。理由: 最後にまとめて全画面を装飾すると、一度に触る範囲が広くなり手戻り(他画面のレイアウト崩れ等)が起きやすい。都度の小さい追加の方が差分が小さくレビューしやすく、低リスク。

## 開発環境のセットアップ(実装開始時)

1. Next.jsプロジェクト(フロントエンド)とExpress + Socket.ioプロジェクト(APIサーバー)を作成し、両方の `package.json` の `engines.node` を `>=22` に設定する(`docs/tech-stack.md` 参照)。
2. PostgreSQL(Neon等の無料枠)を用意し、接続文字列を `.env.local` に設定する(`.env.local` はコミットしない。雛形として `.env.example` を用意する)。
3. Prismaを導入し、`docs/database.md` のテーブル定義どおりにスキーマ・マイグレーションを作成する。
4. Cloudinaryのアカウントを作成し、APIキーをサーバー側の環境変数として設定する(ファイル添付機能用)。

## 開発フロー(厳守)

### 1. 作業開始前に必ずGitHub Issueを作成する

機能追加・修正に着手する前に、`gh issue create` で目的・背景・完了条件を明記したIssueを起票する。Issue番号は以降のブランチ名・PRで参照する。

### 2. Issueごとに専用ブランチを作成する

mainから直接作業しない。必ずIssueに対応する専用ブランチを作成してから作業する。

命名規則: `種別/issue番号-概要`

- 種別: `feature`, `fix`, `chore`, `docs` など
- 例: `feature/3-channel-chat`, `fix/5-dm-duplicate`

### 3. mainへの直接pushは禁止。必ずPR経由でマージする

`git push origin main` のような直接pushは行わない。

作業完了後は `gh pr create` でPRを作成しマージする。PR本文にはIssue番号への参照(例: `Closes #3`)を含める。

## 品質レビュー

PRを出す前や、全体を点検するときは、次の2つを**両方**実施する。**変更した範囲ごとに、PR を出す前に必ず実施する。** 結果(チェック済み項目・見つかった問題と対応)は PR 本文に書く。

1. スキル `quality-review`(`.claude/skills/quality-review/SKILL.md`)で、本プロジェクト固有のチェックリスト(docsとの整合性・認可・開発フロー・動作確認)を確認する。
2. 組み込みスキル `/code-review`(目安: `medium` 以上)で、一般的なバグ・CLAUDE.md違反を検出する。

`npm run lint` / `npm run typecheck` / `npm run build` / `npm run test`(Vitest)が通ること(フロントエンド・APIサーバーの両方)。E2Eテスト(Playwright)は主要なユースケース・リアルタイム配信に関わる変更時に実行する。JWTシークレット・DB接続文字列・Cloudinary APIキー・`.env.local` を表示・コミット・送信しない。

PR作成・push時には `.github/workflows/claude-code-review.yml` によりClaude Codeの自動レビュー(GitHub Actions、`claude-code-action`)がインラインコメントを投稿する。これは上記1・2の代わりにはならない補助的なチェックであり、1・2の実施を省略してよい理由にはしない。

## 動作確認でのサーバー起動(厳守)

動作確認のためにサーバーを起動するときは、必ずアプリの既定ポートで起動する。ポートが競合しても、別のポートに逃げてはならない。

### 既定ポート

| 対象 | ポート | 定義箇所 |
|---|---|---|
| フロントエンド(Next.js開発サーバー) | 3000 | Next.jsの既定値(`next dev`) |
| APIサーバー(Express + Socket.io) | 4000 | 本プロジェクトで固定(`.env.local`の`PORT`) |

PostgreSQLはクラウド上の無料枠(Neon等)を使うため、ローカルにDBコンテナを立てる必要はない(ローカルDBを使う場合は `docs/tech-stack.md` に手順を追記する)。

### ルール

1. サーバーを起動する前に、既定ポート(3000・4000)が使われていないか確認する。
2. **使われていた場合は、必ずそのポートを使っているプロセスを停止してから、既定ポートで起動する。** 別ポートでの起動は禁止する。
3. 同じアプリのサーバーがすでに既定ポートで動いている場合も、最新のコードを反映するため、停止して起動し直す。
4. 停止したプロセス(PID・コマンドライン)は、作業報告でユーザーに伝える。
5. 起動後は、両方のポートで応答することを確認する(例: `http://localhost:3000/`、`http://localhost:4000/health`等)。
6. `npm run dev`(`tsx watch`等、終了しない常駐コマンド)を、Bash・PowerShellいずれのツールでもフォアグラウンド実行しない。ツールのタイムアウト等で最上位プロセスだけが終了させられても、Windowsでは `bash`や`npm.cmd`が経由する `cmd.exe → node` のような多段の子プロセスに終了シグナルが伝播せず、孫プロセスがポートを掴んだまま孤児化して残ることがある(実際にこれが原因でポート4000の残留が繰り返し発生した)。動作確認でサーバーを立てる場合は、Playwrightの`webServer`設定に任せるか、`run_in_background`で起動し作業終了時に明示的に(下記のツリーキルで)停止する。

### ポートを使っているプロセスの停止(PowerShell)

`Stop-Process` はターゲットPIDのみを止め、子プロセス(`cmd.exe`経由で起動された孫プロセス等)が残ることがあるため、**必ずツリーキル(`taskkill /T`)を使う。**

```powershell
foreach ($port in 3000, 4000) {
  $pids = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
          Select-Object -ExpandProperty OwningProcess -Unique
  foreach ($p in $pids) {
    Get-CimInstance Win32_Process -Filter "ProcessId=$p" | Select-Object ProcessId, Name, CommandLine  # 報告用に控える
    taskkill /PID $p /T /F 2>$null
  }
}
```

停止後、ポートが解放されたこと(`Get-NetTCPConnection -LocalPort $port -State Listen` が何も返さないこと)を確認してから起動する。
