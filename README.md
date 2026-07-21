# Asset Navigator (個人投資管理統合システム)

Asset Navigator は、ポートフォリオ（持高・配当）、ブリッジ（アロケーションスナップショット・リバランス指示）、マクロ・テーマリサーチ（マクロ先行指標監視・バリューチェーンテーマ・意思決定記録）を一元的に統合管理する個人投資家向けの統合マネジメントシステムです。

---

## 1. ディレクトリ構成

本プロジェクトはモノレポ構成となっており、フロントエンド、バックエンド、インフラCLI、各種設計ドキュメントが整理されています。

```
dojo-season-2/
├── backend/                  # Python (FastAPI + SQLAlchemy + Alembic) バックエンド
│   ├── app/                  # アプリケーションロジック (API, Core, Models, Services, Tasks)
│   ├── alembic/              # DBマイグレーション定義
│   └── tests/                # テストコード (pytest)
├── frontend/                 # React (Vite + TypeScript) フロントエンド
│   ├── src/
│   │   ├── modules/          # ドメイン別画面 (auth, portfolio, securities, settings)
│   │   ├── components/       # 共通UIコンポーネント (Layout等)
│   │   ├── api/              # APIクライアント
│   │   └── store/            # 状態管理 (Zustand)
│   └── public/
├── infra/                    # インフラ管理・デプロイスクリプト
│   └── cli/                  # Cloud Run / Artifact Registry デプロイスクリプト (deploy_cloudrun.sh)
├── docs/                     # 各種設計書・仕様書インデックス
└── Dockerfile                # PoC用シングルコンテナ統合ビルド定義 (Multi-stage build)
```

---

## 2. 動作環境・セットアップ手順

### バックエンド (FastAPI)
Python v3.10 以降推奨。仮想環境を使用してパッケージをインストールします。

1. **仮想環境の作成と依存関係のインストール:**
   ```bash
   cd backend
   python -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```

2. **環境変数の初期化:**
   `.env.example` をコピーして `.env` を作成します。
   必要に応じて `EDINET_API_KEY`（EDINET接続用）や、API保護のための `APP_API_KEY`（パスワード/APIキー認証用）を設定してください。
   ```bash
   cp .env.example .env
   ```

3. **マイグレーションの実行:**
   ```bash
   alembic upgrade head
   ```

4. **開発サーバーの起動:**
   ```bash
   uvicorn app.main:app --reload --port 8000
   ```
   API は `http://localhost:8000` で提供され、対話型 Swagger ドキュメントは `http://localhost:8000/docs` でアクセス可能です。

---

## 3. フロントエンド (Vite + React + TypeScript)
Node.js v18/v20 LTS 推奨。

1. **依存関係のインストール:**
   ```bash
   cd frontend
   npm install
   ```

2. **開発サーバーの起動:**
   ```bash
   npm run dev
   ```
   フロントエンド開発サーバーが `http://localhost:5173` で起動します。
   * ※ `vite.config.ts` の proxy 設定により、`/api/...` へのリクエストは自動的に `http://localhost:8000` へ転送されます。

3. **プロダクションビルド・検証:**
   ```bash
   npm run build
   ```

---

## 4. 開発用起動手順

ローカルでの開発・動作確認時には、以下の2つのターミナルを立ち上げて並行稼働させてください。

1. **ターミナル 1 (バックエンド):**
   ```bash
   cd backend
   source .venv/bin/activate
   uvicorn app.main:app --reload --port 8000
   ```
2. **ターミナル 2 (フロントエンド):**
   ```bash
   cd frontend
   npm run dev
   ```

---

## 5. コンテナ・Cloud Run デプロイ

フロントエンド静的アセットと FastAPI バックエンドを 1つの Docker コンテナイメージに統合し、Google Cloud Run 上で無料枠（Always Free）運用が可能です。

### ローカル Docker ビルド & 起動
```bash
docker build -t asset-navigator-poc -f Dockerfile .
docker run -p 8080:8080 -e APP_API_KEY="your_password" asset-navigator-poc
```
`http://localhost:8080` にアクセスして動作確認を行えます。

### Cloud Run への自動デプロイ
```bash
./infra/cli/deploy_cloudrun.sh
```
※ 実行には `gcloud` CLI のログイン・プロジェクト設定、および `backend/.env` に `APP_API_KEY` の設定が必要です。

---

## 6. 設計・仕様ドキュメント

システムの詳細設計および仕様定義は `docs` ディレクトリにて管理されています。[設計書インデックス](docs/README.md) を参照するか、各設計書をご確認ください。

* 01. **システム概要:** [システム概要設計書.md](docs/01_system_overview/システム概要設計書.md)
* 02. **アーキテクチャ:** [アーキテクチャ設計書.md](docs/02_architecture/アーキテクチャ設計書.md)
* 03. **DB設計:** [DB設計書.md](docs/03_database/DB設計書.md)
* 04. **API仕様:** [API設計書.md](docs/04_api/API設計書.md)
* 05. **クラス・モジュール:** [クラスモジュール設計書.md](docs/05_class_module/クラスモジュール設計書.md)
* 06. **シーケンス:** [シーケンス設計書.md](docs/06_sequence/シーケンス設計書.md)
* 07. **画面設計:** [画面設計書.md](docs/07_screen/画面設計書.md)
* 08. **非機能・セキュリティ:** [非機能設計書.md](docs/08_nonfunctional/非機能設計書.md)
* 09. **テスト計画:** [テスト計画書.md](docs/09_testing/テスト計画書.md) / [テスト環境構築手順書.md](docs/09_testing/テスト環境構築手順書.md)
* 10. **インフラ設計:** [インフラ設計（SQLite）.md](docs/10_infrastructure/インフラ設計（SQLite）.md)
