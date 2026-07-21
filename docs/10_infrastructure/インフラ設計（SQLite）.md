# インフラ構成設計書 (Cloud Run PoCシングルコンテナ構成)

| 項目 | 内容 |
|------|------|
| 文書バージョン | 1.4.0 |
| 作成日 | 2026-06-27 |
| 作成者 | （インフラ設計） |
| 最終更新日 | 2026-07-21 |

---

## 1. 全体システムアーキテクチャ

本インフラ設計は、GCP (Google Cloud Platform) の無料枠 (Always Free) を最大限に活用し、個人利用におけるランニングコストを完全に **0円** に抑えつつ、極めてシンプルにデプロイできる構成を定義します。

フロントエンド、バックエンド、およびデータベース（SQLite ファイル）のすべてを 1つの Docker コンテナイメージに統合し、Cloud Run 上でシングルコンテナとして配信する「PoC・デモ向けサーバーレス構成」です。

### 1.1 構成概要図

本システムは、ブラウザから直接 HTTPS（ポート8080経由）で Cloud Run サービスへ接続します。アクセス元の IP アドレス制限などは行わず、パブリック接続（`--allow-unauthenticated`）とします。

```mermaid
graph TD
    User["ユーザー (ブラウザ)"] -- "1. 直接アクセス (HTTPS / Port 8080)" --> CR["Cloud Run (統合コンテナ)<br/>service: asset-navigator-poc"]
    
    subgraph CR_Container["コンテナ内部 (Port 8080)"]
        CR --> API["FastAPI App (app/main.py)<br/>Auth: verify_api_key (X-API-Key)"]
        API -- "2. 静的アセット配信" --> Static["静的ファイルアセット<br/>(React ビルド成果物)"]
        API -- "3. 直接書き込み (WALモード無効)" --> DB_FILE[("SQLite DB File<br/>(/app/data/navigator.db)")]
    end

    subgraph External["外部サービス"]
        YF["Yahoo Finance API"]
    end

    CR -- "4. 価格・経済指標取得 (Outbound)" --> YF
    AR["Artifact Registry<br/>(asset-nav-images)"] -- "5. Container Image Pull" --> CR
```

---

## 2. 各コンポーネント設計

### 2.1 サーバーレスコンテナ (Cloud Run)

* **サービス名**: `asset-navigator-poc`
* **マシンタイプ・リソース割り当て**:
  - メモリ: 512MiB
  - vCPU: 1
* **ポート設定**: `8080`番ポートをリッスンし、Cloud Run が自動で受信した HTTPS リクエストをこのポートへルーティングします。
* **環境変数設定**:
  - `APP_API_KEY`: デプロイ実行時にローカル `backend/.env` から自動読み込みされ、`--set-env-vars="APP_API_KEY=${APP_API_KEY}"` として Cloud Run に環境変数として渡されます。
* **データ永続化（SQLite）**:
  - データベースはコンテナ内部の `/app/data/navigator.db` に同梱・生成されます。
  - **重要**: Cloud Run インスタンスが自動スリープ（スケール0）やコンテナ再起動された場合、コンテナの読み書き（Read-Write）レイヤーのデータはすべて初期状態へと消去・リセットされます。
  - **最大インスタンス数制限 (`--max-instances=1`)**:
    SQLite はローカルファイルベースのデータベースであるため、複数コンテナインスタンスが起動するとデータベースファイルがインスタンス間で分裂し、データの不整合（スプリットブレイン）が発生します。これを防ぐため、Cloud Run サービス全体の最大同時起動インスタンス数を **1** に制限して稼働させます。

### 2.2 データベース動作モード

* **WAL (Write-Ahead Logging) モードの無効化**:
  WSL2やWindows共有ファイルシステム（マウント環境）上での実行時に、WALモードで必須となる共有メモリロックがサポートされない制約があるため、本システムでは安全性を考慮し **WALモードを無効（デフォルトのジャーナルモード）** としています。同時実行アクセスに対しては、接続時の適切な `timeout`（30秒）設定によりロックの競合を回避しています。

---

## 3. ネットワーク・アクセス制御設計

* **HTTPS 接続**:
  - ユーザーは Cloud Run に割り当てられた一意の HTTPS URL（`https://[サービス名]-[ランダム文字列].run.app`）を介して安全に通信します。
  - `APP_API_KEY` 設定時は、フロントエンド `LoginPage` および `RequireAuth` コンポーネントがパスワードを要求し、`X-API-Key` ヘッダーを付与して全 API リクエストを保護します。
* **アウトバウンド通信 (インターネット接続)**:
  - バックエンドによる Yahoo Finance からの価格や為替レート、マクロ経済指標の取得（Outbound通信）は、Cloud Run に標準搭載されている外部アクセスゲートウェイを通じてそのまま実行されます。特別な VPC 設定や Cloud NAT は不要です。

---

## 4. バックアップ・復元設計

### 4.1 アプリケーション機能によるバックアップ・復元

Cloud Run はコンテナが揮発性であるため、以下の手動運用でデータの永続化を行います。

* **エクスポート**: 
  Web UI 上の設定画面から「SQLiteデータベースのダウンロード（復元用）」を実行し、ブラウザ経由で安全にデータベースファイルをローカルPCにダウンロード（バックアップ）できます（`GET /api/export/sqlite`、`X-API-Key` 認証必須）。
* **インポート**: 
  コンテナ再起動やスリープによりデータがリセットされた際、保存しておいた `.db` バックアップファイルを Web UI 設定画面の「SQLiteファイルをアップロードして復元」機能でアップロードすることで、即座に状態を復元できます（`POST /api/import/sqlite/restore`、`X-API-Key` 認証必須）。

---

## 5. デプロイ用スクリプト

デプロイを自動化するため、[infra/cli/deploy_cloudrun.sh](file:///home/fumiaki/devspace/dojo-season-2/infra/cli/deploy_cloudrun.sh) が用意されています。

| スクリプト名 | 役割概要 |
|---|---|
| `deploy_cloudrun.sh` | ルートの Dockerfile をビルドして Artifact Registry へプッシュし、`APP_API_KEY` を適用して最大インスタンス数1の制限で Cloud Run へデプロイするスクリプト。古いタグ無しイメージの自動クリーンアップも行う。 |

---

## 6. コスト試算（Always Free枠の活用）

すべての枠が GCP の Always Free（永続無料枠）の範囲内に収まるように構成されています。

| コンポーネント | GCP サービス | 無料枠条件 | 本システムでの想定利用量 | 予想費用 |
|---|---|---|---|---|
| **Webアプリ / API** | Cloud Run | 月間 200万リクエスト / 18万GiB秒メモリ / 36万vCPU秒 | PoC の検証利用のみ（利用しない時間帯は0起動） | **0円** |
| **データベース** | SQLite ファイル | Cloud Run 内に同梱 | データベースファイルサイズ < 1GB | **0円** |
| **コンテナレジストリ** | Artifact Registry | 500 MB ストレージ | 統合コンテナイメージ 1個保存 | **0円** |

> [!IMPORTANT]
> **Artifact Registry の無料枠（500MB）に関する注意点とイメージ軽量化方針**
> イメージが 500MB を超過しないよう、以下の設計およびクリーンアップ方針を適用します。
> * **マルチステージビルド**: [Dockerfile](file:///home/fumiaki/devspace/dojo-season-2/Dockerfile) にて、フロントエンドビルド用の Node.js 依存関係を最終イメージから排除し、実行環境には `python:3.12-slim` を使用して軽量化。
> * **自動削除設定**: `deploy_cloudrun.sh` 内で Artifact Registry のタグなし（untagged）になった古いイメージを自動削除する処理を実行。
