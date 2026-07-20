# Asset Navigator (個人投資管理統合システム)

Asset Navigator は、ポートフォリオ（持高・配当）、投資アドバイザリー（リスクプロファイル・目標アロケーション・3年計画・リバランス指示）、マクロ・テーマリサーチ（マクロ先行指標監視・バリューチェーンテーマ・意思決定記録）を一元的に統合管理する個人投資家向けの統合マネジメントシステムです。

---

## 1. ディレクトリ構成

本プロジェクトはモノレポ構成となっており、フロントエンドとバックエンドのコードベースが明確に分かれています。

```
asset-navigator/
├── backend/                  # Python (FastAPI) バックエンド
│   ├── app/                  # アプリケーションロジック (API, Models, Services, Tasks)
│   ├── alembic/              # データベースマイグレーション
│   └── tests/                # テストコード
├── frontend/                 # React (Vite + TypeScript) フロントエンド
│   ├── src/
│   │   ├── modules/          # ドメイン別画面 (dashboard, portfolio, advisory, research)
│   │   ├── components/       # 共通UIコンポーネント (Layout等)
│   │   ├── api/              # APIクライアント
│   │   └── store/            # 状態管理 (Zustand)
│   └── public/
├── tools/                    # DBデータインポート/エクスポート CLI ツール
└── docs/                     # 各種設計書・仕様書 (Requirements, Architecture, Design)
```

---

## 2. 動作環境・セットアップ手順

### バックエンド (FastAPI)
Python v3.10以降推奨。仮想環境を使用してパッケージをインストールします。

1. **仮想環境の作成と依存関係のインストール:**
   ```bash
   cd backend
   python -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```

2. **環境変数の初期化:**
   `.env.example` をコピーして `.env` を作成します。
   必要に応じて `EDINET_API_KEY`（EDINET接続用）や、バックアップ/リストアAPIを保護するための `APP_API_KEY`（APIキー認証用）を設定してください。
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
   API は `http://localhost:8000` で提供され、対話型ドキュメントは `http://localhost:8000/docs` でアクセス可能です。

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
   
   * ※ `vite.config.ts` の proxy 設定により、フロントエンドから `/api/...` に送信されたリクエストは自動的に `http://localhost:8000` へ転送されます。

3. **プロダクションビルド・検証:**
   ```bash
   npm run build
   ```

---

## 4. フロントエンド・バックエンドの一括起動（開発用）

初回のみ各ディレクトリでセットアップ（依存パッケージのインストールやDBマイグレーションなど）を完了させた後、プロジェクトのルートディレクトリで以下のスクリプトを実行することで、フロントエンドとバックエンドの開発サーバーを同時に起動できます。

```bash
./dev.sh
```

* **スクリプトの動作:** バックエンド (`uvicorn`) とフロントエンド (`vite`) をバックグラウンドで並行起動します。`Ctrl+C` などでスクリプトの実行を終了すると、起動した両方のサーバープロセスが自動的にまとめて安全に停止します。

---

## 5. 設計・仕様ドキュメント

詳細な設計思想や要件定義については、`docs2` ディレクトリ以下のマークダウンをご確認ください。
* **システム要件:** [システム要件定義書.md](file:///home/fumiaki/devspace/asset-navigator/docs2/00_system_requirements/%E3%82%B7%E3%82%B9%E3%83%86%E3%83%A0%E8%A6%81%E4%BB%B6%E5%AE%9A%E7%BE%A9%E6%9B%B8.md)
* **システム構成・アーキテクチャ:** [アーキテクチャ設計書.md](file:///home/fumiaki/devspace/asset-navigator/docs2/02_architecture/%E3%82%A2%E3%83%BC%E3%82%AD%E3%83%86%E3%82%AF%E3%83%81%E3%83%A3%E8%A8%AD%E8%A8%88%E6%9B%B8.md)
* **API仕様:** [API設計書.md](file:///home/fumiaki/devspace/asset-navigator/docs2/04_api/API%E8%A8%AD%E8%A8%88%E6%9B%B8.md)
* **クラス・モジュール設計:** [クラスモジュール設計書.md](file:///home/fumiaki/devspace/asset-navigator/docs2/05_class_module/%E3%82%AF%E3%83%A9%E3%82%B9%E3%83%A2%E3%82%B8%E3%83%A5%E3%83%BC%E3%83%AB%E8%A8%AD%E8%A8%88%E6%9B%B8.md)
* **非機能要件・セキュリティ:** [非機能設計書.md](file:///home/fumiaki/devspace/asset-navigator/docs2/08_nonfunctional/%E9%9D%9E%E6%A9%9F%E8%83%BD%E8%A8%AD%E8%A8%88%E6%9B%B8.md)

---

## 6. データベースインポート・エクスポートツール (`db_tool.py`)

SQLite データベースに対して、コマンドラインから直接データをインポート・エクスポートするためのユーティリティが `tools/` ディレクトリ配下に備えられています。
テストデータの流し込みや、一括でのデータ移行（Delete/Insert など）が可能です。

詳細なオプションや CSV 仕様については、[tools/README.md](file:///home/fumiaki/devspace/asset-navigator/tools/README.md) をご参照ください。
