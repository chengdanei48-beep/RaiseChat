---
name: quality-review
description: RaiseChatのPRを出す前に、プロジェクト固有の品質チェックリスト(docs整合性・認可・開発フロー・動作確認)を確認する。一般的なバグ検出は組み込みの/code-reviewと併用する。
---

# RaiseChat 品質レビュー チェックリスト

PRを作成する前、または実装範囲を一通り終えたタイミングで、変更した範囲ごとに以下を確認する。
結果(チェック済み項目・見つかった問題と対応)はPR本文に書く。

このチェックリストはRaiseChat固有の観点(docsとの整合性、認可、開発フロー、動作確認)に絞っている。
一般的なコードのバグ・CLAUDE.md違反の検出は組み込みスキル `/code-review` と併用すること(CLAUDE.mdの「品質レビュー」節を参照)。

## 1. 自動チェック

- [ ] `apps/server`: `npm run lint` / `npm run typecheck` / `npm run test` / `npm run build` が通る
- [ ] `apps/web`: 同上
- [ ] リアルタイム配信(Socket.io)や主要なユースケースに関わる変更がある場合は、Playwright E2E(`npx playwright test`)も実行する

## 2. 仕様との整合性

- [ ] 実装が `docs/requirements.md` ・ `docs/features.md` ・ `docs/screens.md` ・ `docs/database.md` と食い違っていないか。食い違っていればdocsを正として実装を直す(実在機能ならdocsに追記する)
- [ ] docsに明記のない機能・仕様を実装していないか。している場合は `docs/proposals.md` の手順に沿ってユーザー承認を得ているか
- [ ] Prismaスキーマを変更した場合、同じPRで `docs/database.md` も更新しているか
- [ ] 新規・変更したAPI/Socket.ioイベントを `docs/api.md` に記載しているか(API-first)

## 3. 認可・セキュリティ

- [ ] 認可チェック(チャンネルメンバーか、投稿者本人か、ワークスペースオーナーか等)を、クライアント側のUI非表示だけに頼らずAPI側ミドルウェア/ハンドラで行っているか
- [ ] JWTシークレット・DB接続文字列・Cloudinary APIキー・`.env.local` の内容をログ・レスポンス・コミット・PR本文に含めていないか
- [ ] 入力値のバリデーション(文字数・形式)が境界値を含めて実装・テストされているか

## 4. 開発フロー

- [ ] Issueを起票し、専用ブランチで作業しているか(mainから直接作業していないか)
- [ ] PR本文に `Closes #<Issue番号>` を含めているか

## 5. 動作確認

- [ ] 既定ポート(3000/4000)で起動確認したか。ポートが競合していた場合、使用中のプロセスをツリーキル(`taskkill /PID <pid> /T /F`)してから起動し、停止したプロセス(PID・コマンドライン)を報告したか
- [ ] 動作確認用に起動した常駐プロセス(`npm run dev`等)を作業終了時に停止したか(フォアグラウンドのBashツールで常駐コマンドを直接実行していないか)
