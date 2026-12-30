# RaiseChat 技術スタック

- 作成日: 2026-12-20
- 版: 0.1
- 関連: [要件定義書](requirements.md)

[requirements.md](requirements.md) の「9. 技術スタック」の詳細版。無料・軽量・1人開発・学習効果(リアルタイム通信を自前実装すること)を踏まえて選定した。バージョンは選定時点のメジャーバージョンであり、実装着手時に各公式サイトで最新版を再確認すること。

## 選定技術とバージョン

| 項目 | 技術 | バージョン(選定時点) | 選定理由 |
|---|---|---|---|
| フロントエンド | [Next.js](https://nextjs.org/) | 16系 | CookShare(前課題)での知見を活かせる。Vercelとの統合が強く無料でホスティングできる |
| UIライブラリ | [React](https://react.dev/) / React DOM | 19系(Next.js 16にバンドル) | Next.js 16系の必須要件 |
| 言語 | [TypeScript](https://www.typescriptlang.org/) | 5系 | 型チェックによりテスト前にバグを検出できる |
| 実行環境 | [Node.js](https://nodejs.org/) | 22 LTS以上(開発機の実バージョン: v24.21.0) | `package.json`の`engines.node`で強制し、フロント/バックエンドでバージョンを統一する |
| バックエンドAPI・リアルタイム通信 | Node.js + [Express](https://expressjs.com/) + [Socket.io](https://socket.io/) | Express 5系、Socket.io 4系 | REST APIはExpress、チャットのリアルタイム配信はSocket.ioのWebSocketで実装し、仕組みを自分の手で理解する |
| DB | [PostgreSQL](https://www.postgresql.org/)(ホスティング: [Neon](https://neon.tech/)などの無料枠) | 16系 | [ER図](database.md)のリレーショナルな構造(ワークスペース/チャンネル/メッセージ/スレッド)に合う。サーバーレスPostgresの無料枠を利用 |
| ORM | [Prisma](https://www.prisma.io/) | 6系 | スキーマ定義・マイグレーション・型安全なクエリをまとめて扱える |
| 認証 | 自前実装([bcrypt](https://www.npmjs.com/package/bcrypt) + [jsonwebtoken](https://www.npmjs.com/package/jsonwebtoken)) | - | 要件が「ユーザーID+パスワード、メール認証不要」のため、外部Authサービスより自前実装の方が要件に素直に合い、学習効果も高い。パスワードはbcryptでハッシュ化、認証状態はJWTで管理する |
| ファイルストレージ | [Cloudinary](https://cloudinary.com/) | - | 無料枠あり。画像・動画([F-015](features.md#f-015-画像動画ファイルの添付could))のアップロード・配信APIがシンプル |
| ファイルアップロード処理(APIサーバー) | [multer](https://www.npmjs.com/package/multer) | 2系 | ExpressでmultipartフォームデータからファイルをメモリBufferとして受け取り、ファイルサイズ上限(10MB)・MIMEタイプ(画像・動画のみ)をアップロード前に検証できる。検証後のBufferをCloudinaryのアップロードAPIにそのまま渡す |
| マークダウンレンダリング | [react-markdown](https://github.com/remarkjs/react-markdown) | 10系 | メッセージ本文のマークダウン記法([F-014](features.md#f-014-マークダウン記法対応could))をReact要素としてレンダリングする。`dangerouslySetInnerHTML`を使わず、既定で生HTMLを解釈しないためXSSのリスクが低い |
| ホスティング(フロントエンド) | [Vercel](https://vercel.com/) | - | Next.jsとの統合が強く無料プランで完結 |
| ホスティング(APIサーバー) | [Render](https://render.com/)等のNode.js常駐サーバーの無料枠 | - | Socket.ioはWebSocketの常時接続が必要なため、サーバーレスのVercelではなく常駐サーバーが動く無料ホスティングに分離する(詳細はリスク#2、[要件定義書](requirements.md)11章参照) |
| 単体テスト | [Vitest](https://vitest.dev/) + [React Testing Library](https://testing-library.com/) | - | CookShareと同じ構成。高速でNext.js公式が推奨 |
| E2Eテスト | [Playwright](https://playwright.dev/) | - | 無料・OSS。ブラウザ操作を伴うE2Eテストが可能。WebSocketによるリアルタイム反映の確認にも使う |
| Lint | [ESLint](https://eslint.org/) + `eslint-config-next` | - | Next.js公式のLint構成 |

## 整合性チェックの結論

- **Vercel + 別ホスティングの2系統構成**: Vercel(フロントエンド)はサーバーレスのためWebSocketの常時接続を維持できない。Socket.ioサーバーは別の常駐型無料ホスティング(Render/Railway等)に分離する。クライアントは2つのオリジン(Vercelのフロント、別ホストのSocket.ioサーバー)にアクセスすることになるため、CORS設定に注意する
- **認証をSupabase Auth等の外部サービスに頼らない**: 「メール認証不要・ユーザーID+パスワード」という要件のため、外部Authサービスよりも自前実装の方が要件に合致する。パスワードのハッシュ化(bcrypt)とJWTの検証ミドルウェアを自分で実装する
- **DBはSupabaseを使わずPostgreSQL単体(Neon等)+ Prisma**: CookShareと異なりSupabaseを使わないため、RLS(Row Level Security)によるDBレベルの認可は行わず、[データベース設計](database.md)の「認可方針」の通りアプリ(Express)側のミドルウェアで認可チェックを行う

## スケーリング方針(APIサーバー)

APIサーバー(Express + Socket.io)を将来的に複数インスタンスへスケールする場合、WebSocketは以下の制約があるため、単純に台数を増やすだけでは動作しない点に注意する。

- **スティッキーセッション(session affinity)が必要**: WebSocketクライアントは最初に接続したインスタンスと接続を維持し続けるため、ロードバランサーが途中で別インスタンスに振り替えることはできない。複数インスタンス構成では、同じクライアントからの通信を常に同じインスタンスへ送る設定が前提になる。
- **インスタンス間でのメッセージ中継が必要**: 例えばユーザーAがインスタンス1、ユーザーBがインスタンス2に接続している場合、単純な複数台構成だとインスタンス1発のメッセージがインスタンス2接続中のユーザーBに届かない。Socket.ioの[Redisアダプタ](https://socket.io/docs/v4/redis-adapter/)(`@socket.io/redis-adapter`)でPub/Subを介して全インスタンスに配信を共有する必要がある。

現状の方針(Renderの無料プラン・インスタンス1台構成)では、全クライアントが同一プロセスに接続するため上記の問題は発生せず、オートスケール・Redisアダプタは**不要**。これらが必要になるのは、将来的に有料プランで複数インスタンスへ水平スケーリングする場合に限る(Renderの無料プランはオートスケール非対応で、無アクセス時に自動スリープしコールドスタートが発生する点にも留意。具体的な提供内容は変更される可能性があるため実装・移行時に公式ドキュメントで要確認)。

## 冗長化方針

冗長化(redundancy)とは、サーバー・DBなどを複数用意し、単一障害点(SPOF)をなくすことで可用性を高める仕組み。スケーリング(負荷対応のための複数台構成)と手段は似ているが、目的は「障害時にもサービスを止めないこと」である点が異なる。

- **アプリケーションサーバー**: 複数インスタンス+ロードバランサーで構成し、1台が異常停止してもロードバランサーのヘルスチェックで検知し、残りのインスタンスにのみ振り分ける(フェイルオーバー)。WebSocket接続中だったクライアントはSocket.ioの自動再接続機能により、生きている別インスタンスへ繋ぎ直す形になる。
- **DB**: プライマリ(書き込み用)とレプリカ(読み取り用コピー)をリアルタイム同期させ、プライマリ障害時にレプリカを昇格させる(レプリケーション+自動フェイルオーバー)。Neon等のマネージドPostgresサービスは、有料プランでこれを自動的に提供することが多い。
- **インフラ**: マルチAZ(同一リージョン内の複数データセンターに分散)、マルチリージョン(地理的に離れた拠点に分散)によりさらに耐障害性を高める方式もある。

[要件定義書](requirements.md)の非機能要件(11章「可用性: 特になし、学習用途のため常時稼働の保証は不要」)の通り、本プロジェクトでは冗長化は要件に含まれない。現状のRender無料プラン・インスタンス1台構成のままで問題なく、上記は将来「常時稼働が必要」という要件が追加された場合の選択肢として記録しておく。

## インフラ自動化ツールとの関係(参考)

Terraform・Ansibleはいずれもインフラ自動化ツールだが、対象レイヤーと目的が異なる。

- **Terraform**: インフラの「プロビジョニング(構築)」ツール。クラウド(AWS/GCP/Azure等)上にVM・ネットワーク・DBなどのリソースを宣言的(HCL)に記述し、`.tfstate`で現状を管理しながら作成・変更・削除する。役割は「サーバーという箱を用意する」こと。
- **Ansible**: 「構成管理」ツール。既存サーバーに対してSSH(エージェントレス)で接続し、ソフトウェアインストール・設定ファイル配布・アプリデプロイなどをYAML(Playbook)で冪等に自動化する。役割は「箱の中身を整える」こと。
- 実務では「TerraformでVMを作成 → Ansibleでそのサーバーの中身を設定」という組み合わせで使われることが多い。

本プロジェクトはVercel・Render・Neon・Cloudinaryといずれもマネージド型のPaaS/DBaaSで構成しており、自前でVMを払い出してOS設定を行う必要がないため、現状の構成ではTerraform・Ansibleのいずれも不要。将来、自前のVM(EC2等)でサーバーを運用する構成に変更する場合に検討対象となる。

## 未確定・今後の検証事項

- Node.js常駐サーバーの無料ホスティング先(Render/Railway/Fly.io等)の比較検討(要件定義書11章リスク#2)
- Socket.ioのルーム機能(チャンネル単位の配信)とPrismaのトランザクション境界の整理
- メッセージ検索(F-016)をDBのLIKE検索で済ませるか、PostgreSQLの全文検索(`tsvector`)を使うか
- APIサーバーを将来複数インスタンス化する場合のスティッキーセッション設定・Redisアダプタ導入の要否(上記「スケーリング方針」参照。現状の無料枠1台構成では対応不要)
