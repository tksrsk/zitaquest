# ジタクエスト

家の中の目印を探し、カメラで読み取って謎を解くブラウザゲームです。1人でも複数人でも遊べます。

## 遊び方

1. **問題を作る** で問題文、回答、ヒントを登録します。
2. **クエストを編集する** で、チェックポイントごとに問題と場所のヒントを設定します。探索の目印はQRか図柄です。図柄を登録する場合は **図柄を撮影** で模様を枠に合わせ、枠が緑になったら撮影します。既存の写真も選べます。チェックポイントを編集したら画面下の **保存** を押します。
3. **探検する** からルームを作ります。プレイヤーは招待QRをスマホで読み、名前を入力して参加します。1人で遊ぶときも同じ手順です。ホストは参加者がそろってから開始します。
4. 場所のヒントを頼りに目印を探します。QRのチェックポイントでは、誰かが読み取ると全員に問題が開きます。図柄のチェックポイントでは、参加者全員がそれぞれのカメラで図柄を見つけるとARバトルに進みます。
5. ARバトルでは、図柄に重なって現れる守護者を狙い、光の玉を下に引いて離します。複数人なら交互に撃つと盾が壊れ、狙われた仲間を援護できます。1人なら自分の光弾で盾を壊し、敵の攻撃を止められます。守護者を倒すと問題が開き、正解すると次の目印に進みます。

管理画面では参加者ごとの進行を確認できます。同じブラウザとURLなら、作成済みのルームを一覧から開き直せます。問題や目印の設定を変えた場合は、新しいルームを作ると反映されます。

図柄の読み取りには MindAR 標準を使います。探索画面の右上にある **操作** から **MindAR ＋ 色補助** に切り替えられます。

## 開発環境を起動する

Laravel 8 / PHP 8.0、MySQL、React / TypeScript、Laravel Mix を使っています。AR検出は MindAR、守護者の描画は Three.js です。

この手順では、Docker の外部ボリューム `project` にリポジトリが置かれている構成を使います。`docker-compose.override.yml` がなければサンプルをコピーし、設定変更はそこか `.env` に記載します。

```sh
test -f .env || cp .env.example .env
test -f docker-compose.override.yml || cp docker-compose.override.example.yml docker-compose.override.yml
```

新しい環境では `.env` の `DB_HOST` を `mysql`、`REDIS_HOST` を `redis` に設定し、`DB_USERNAME` を `root` 以外のユーザー名にして `DB_PASSWORD` を設定します。既存のMySQLボリュームを使う場合は、作成済みユーザーの設定に合わせます。リポジトリの配置が既定の `Private/zitaquest` と異なる場合は、`ZITAQUEST_PROJECT_SUBPATH` にボリューム内の相対パスを指定します。

```sh
docker compose run --rm --no-deps laravel.test composer install
docker compose up -d
docker compose exec laravel.test php artisan key:generate
docker compose exec laravel.test php artisan migrate
npm ci
npm run dev
```

`key:generate` は `APP_KEY` が空のときだけ実行します。MySQLの初期化中にマイグレーションが接続エラーになった場合は、MySQLが起動してから再実行してください。Webpack 4 のビルドで OpenSSL エラーが出る環境では、`NODE_OPTIONS=--openssl-legacy-provider npm run dev` を使えます。

ローカルの既定URLは `http://localhost:8080/` です。本番用のフロントエンドを作る場合は `npm run prod` を使います。

### スマホからHTTPSで開く

ライブカメラを使うには、スマホから信頼できるHTTPSで開く必要があります。Cloudflare Quick Tunnelを使う場合は、次のコマンドを実行します。

```sh
docker compose up -d cloudflare
docker compose logs --tail=30 cloudflare
```

ログに表示された `https://…trycloudflare.com` をホストも開き、そこからルームを作ると、同じURLを使った招待QRが発行されます。Quick TunnelのURLは外部からアクセスでき、再起動すると変わります。

同じWi-Fi内でCaddyを使う場合は、`.env` の `ZITAQUEST_LAN_HOST` にDockerホストのLANアドレスを指定し、`docker compose up -d https` で起動します。スマホでCaddyのローカルCAを信頼したうえで、既定では `https://<ホストのLANアドレス>:8443/` を開きます。ホストが `localhost` からルームを作る運用なら、招待QR用のHTTPS URLを `ZITAQUEST_JOIN_ORIGIN` に設定できます。

### テスト

```sh
docker compose exec -T laravel.test php artisan test
npx tsc --noEmit
```

協力ルームのテストはSQLiteのインメモリDBを使います。
