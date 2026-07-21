# DB設計書

| 項目 | 内容 |
|------|------|
| 文書バージョン | 1.4.0 |
| 作成日 | 2026-06-20 |
| 作成者 | （リバースエンジニアリング） |
| 最終更新日 | 2026-07-21 |

---

## 1. DB概要

| 項目 | 内容 |
|------|------|
| DBMS | SQLite 3（ローカル: `backend/app.db` / Docker: `/app/data/navigator.db`）/ PostgreSQL互換 |
| ORM | SQLAlchemy 2.0.50（Mapped API） |
| マイグレーションツール | Alembic 1.18.4 |
| 接続設定 | `backend/app/core/database.py`（環境変数 `DATABASE_URL`） |


---

## 2. テーブル一覧

| # | テーブル名 | 論理名 | モデルファイル | 概要 |
|---|-----------|-------|-------------|------|
| 1 | securities | 銘柄マスター | models/common.py | 投資対象の銘柄情報 |
| 2 | prices | 株価履歴 | models/common.py | 銘柄ごとの日次終値 |
| 3 | exchange_rates | 為替レート | models/common.py | USD/JPY 日次レート |
| 4 | market_indices | 市場指数 | models/common.py | 日経平均等の指数 |
| 5 | app_settings | アプリ設定 | models/common.py | KVS形式のシステム設定 |
| 6 | accounts | 口座マスター | models/portfolio.py | 証券口座情報 |
| 7 | tags | タグマスター | models/portfolio.py | 取引・配当のラベル |
| 8 | transactions | 取引履歴 | models/portfolio.py | 売買取引レコード |
| 9 | dividends | 配当金履歴 | models/portfolio.py | 受取配当金レコード |
| 10 | corporate_actions | コーポレートアクション | models/portfolio.py | 株式分割・合併等 |
| 11 | transaction_tags | 取引タグ中間 | models/portfolio.py | transactions ↔ tags |
| 12 | dividend_tags | 配当タグ中間 | models/portfolio.py | dividends ↔ tags |
| 13 | user_profiles | ユーザープロファイル | models/advisory.py | 投資家属性・リスク許容度 |
| 14 | target_allocations | 目標アロケーション | models/advisory.py | 資産クラス別目標比率 |
| 15 | investment_plans | 投資計画 | models/advisory.py | 3ヵ年投資プラン |
| 16 | review_logs | レビューログ | models/advisory.py | プロファイル改訂履歴 |
| 17 | macro_indicators | マクロ指標マスター | models/research.py | 経済指標の定義 |
| 18 | macro_snapshots | マクロスナップショット | models/research.py | 指標の日次取得値 |
| 19 | themes | 投資テーマ | models/research.py | テーマ投資の管理 |
| 20 | theme_securities | テーマ銘柄中間 | models/research.py | themes ↔ securities |
| 21 | financial_data | 財務データ | models/research.py | 企業決算情報 |
| 22 | screening_templates | スクリーニング設定 | models/research.py | 銘柄スクリーニング条件 |
| 23 | investment_decisions | 投資判断 | models/research.py | 買い・売り判断レコード |
| 24 | decision_transactions | 判断-取引連携 | models/bridge.py | investment_decisions ↔ transactions |
| 25 | allocation_snapshots | アロケーションスナップショット | models/bridge.py | 月次資産配分実績 |
| 26 | rebalance_orders | リバランス指示 | models/bridge.py | リバランス発注指示 |

---

## 3. ER図

```mermaid
erDiagram
    securities {
        int id PK
        string symbol UK
        string name
        string asset_class
        string sub_type
        string exposure
        string market
        string currency
        bool is_active
        int price_unit
        text notes
        datetime created_at
        datetime updated_at
    }

    prices {
        int id PK
        int security_id FK
        date price_date
        decimal close_price
        string source
        datetime created_at
    }

    exchange_rates {
        int id PK
        date rate_date UK
        decimal usd_jpy
        string source
        datetime created_at
    }

    market_indices {
        int id PK
        date index_date
        string index_code
        string index_name
        decimal close_value
        datetime created_at
    }

    app_settings {
        string key PK
        string value
        datetime updated_at
    }

    accounts {
        int id PK
        string name UK
        bool is_nisa
        string brokerage
        string account_number
        text notes
        datetime created_at
    }

    tags {
        int id PK
        string name UK
        string color
        datetime created_at
    }

    transactions {
        int id PK
        int security_id FK
        date trade_date
        string trade_type
        decimal quantity
        decimal price
        decimal commission
        decimal fx_rate
        int account_id FK
        text notes
        datetime created_at
    }

    dividends {
        int id PK
        int security_id FK
        date ex_date
        date payment_date
        decimal amount_per_share
        decimal quantity
        decimal fx_rate
        int account_id FK
        decimal jp_tax_rate
        decimal us_withholding_rate
        bool is_received
        decimal amount_after_tax_jpy
        decimal amount_after_tax_local
        string source
        text notes
        datetime created_at
    }

    corporate_actions {
        int id PK
        int security_id FK
        date action_date
        string action_type
        decimal ratio
        int new_security_id FK
        string status
        datetime applied_at
        string source
        text notes
        datetime created_at
    }

    transaction_tags {
        int transaction_id FK
        int tag_id FK
    }

    dividend_tags {
        int dividend_id FK
        int tag_id FK
    }

    user_profiles {
        int id PK
        int age
        string family_composition
        int num_children
        decimal annual_income_jpy
        string income_stability
        bool dual_income
        decimal savings_jpy
        decimal investment_assets_jpy
        decimal liabilities_jpy
        decimal monthly_expenses_jpy
        decimal monthly_investment_jpy
        decimal lump_sum_jpy
        int target_retirement_age
        string objective_axis
        string style_axis
        string drawdown_tolerance
        string volatility_tolerance
        string risk_type
        json qualitative_answers_json
        text notes
        bool is_current
        datetime created_at
        datetime updated_at
    }

    target_allocations {
        int id PK
        int user_profile_id FK
        decimal stock_pct
        decimal reit_pct
        decimal bond_pct
        decimal gold_pct
        decimal fund_pct
        decimal jpy_pct
        decimal usd_pct
        bool is_current
        datetime created_at
    }

    investment_plans {
        int id PK
        int target_allocation_id FK
        int plan_year
        decimal new_investment_jpy
        decimal sell_amount_jpy
        decimal tax_cost_jpy
        decimal commission_jpy
        decimal net_asset_increase_jpy
        decimal target_achievement_rate
        decimal estimated_drawdown_jpy
        decimal estimated_volatility_pct
        datetime created_at
    }

    review_logs {
        int id PK
        date review_date
        string review_type
        string event_trigger
        bool profile_updated
        bool allocation_updated
        bool plan_updated
        int new_profile_id FK
        text notes
        datetime created_at
    }

    macro_indicators {
        int id PK
        string code UK
        string name
        string unit
        string source
        string fetch_frequency
        decimal threshold_upper
        decimal threshold_lower
        decimal threshold_change_rate
        bool is_active
        datetime created_at
        datetime updated_at
    }

    macro_snapshots {
        int id PK
        int indicator_id FK
        date snapshot_date
        decimal value
        decimal change_from_previous
        bool is_alert
        datetime created_at
    }

    themes {
        int id PK
        string name
        text rationale
        text sources
        string status
        date detected_at
        date review_date
        date closed_at
        text notes
        datetime created_at
        datetime updated_at
    }

    theme_securities {
        int id PK
        int theme_id FK
        int security_id FK
        string value_chain_layer
        bool is_bottleneck
        text incorporation_status
        text notes
        datetime created_at
        datetime updated_at
    }

    financial_data {
        int id PK
        int security_id FK
        int fiscal_year
        string fiscal_period
        date report_date
        decimal revenue
        decimal operating_profit
        decimal net_profit
        decimal roe
        decimal equity_ratio
        decimal operating_cf
        decimal free_cf
        decimal dividend_per_share
        decimal payout_ratio
        string source
        string edinet_doc_id
        string data_type
        datetime last_fetched_at
        decimal eps
        decimal bps
        datetime created_at
    }

    screening_templates {
        int id PK
        string name
        json conditions_json
        text notes
        datetime created_at
        datetime updated_at
    }

    investment_decisions {
        int id PK
        int security_id FK
        date decision_date
        string decision_type
        string macro_regime
        int theme_id FK
        text rationale
        decimal target_price
        decimal stop_loss_price
        json snapshot_json
        string status
        datetime created_at
    }

    decision_transactions {
        int id PK
        int decision_id FK
        int transaction_id FK
        datetime linked_at
    }

    allocation_snapshots {
        int id PK
        date snapshot_date
        decimal total_value_jpy
        decimal actual_stock_pct
        decimal actual_bond_pct
        decimal actual_reit_pct
        decimal actual_gold_pct
        decimal actual_fund_pct
        decimal actual_jpy_pct
        decimal actual_usd_pct
        int target_allocation_id FK
        decimal gap_stock_pct
        decimal gap_bond_pct
        decimal gap_reit_pct
        decimal gap_gold_pct
        decimal gap_fund_pct
        decimal gap_jpy_pct
        decimal gap_usd_pct
        string alert_level
        datetime created_at
    }

    rebalance_orders {
        int id PK
        int plan_id FK
        int security_id FK
        string order_type
        string asset_class
        string currency
        decimal recommended_amount_jpy
        string priority
        text reason
        string status
        int transaction_id FK
        date target_date
        datetime created_at
    }

    %% ---- リレーション ----
    securities ||--o{ prices : "has"
    securities ||--o{ transactions : "has"
    securities ||--o{ dividends : "has"
    securities ||--o{ corporate_actions : "subject"
    securities ||--o{ theme_securities : "included in"
    securities ||--o{ financial_data : "has"
    securities ||--o{ investment_decisions : "has"
    securities ||--o{ rebalance_orders : "targeted by"

    accounts ||--o{ transactions : "belongs to"
    accounts ||--o{ dividends : "belongs to"

    tags }o--o{ transactions : "transaction_tags"
    tags }o--o{ dividends : "dividend_tags"

    corporate_actions }o--o| securities : "new_security"

    user_profiles ||--o{ target_allocations : "has"
    user_profiles ||--o{ review_logs : "new_profile"

    target_allocations ||--o{ investment_plans : "has"
    target_allocations ||--o{ allocation_snapshots : "compared with"

    investment_plans ||--o{ rebalance_orders : "generates"

    macro_indicators ||--o{ macro_snapshots : "has"

    themes ||--o{ theme_securities : "has"
    themes ||--o{ investment_decisions : "triggers"

    investment_decisions ||--o{ decision_transactions : "linked to"
    transactions ||--o{ decision_transactions : "linked from"
    transactions ||--o{ rebalance_orders : "executes"
```

---

## 4. テーブル定義（全テーブル）

### ■ models/common.py

---

### 4.1 securities（銘柄マスター）

| カラム名 | 型 | NOT NULL | PK/UK/FK | デフォルト | 説明 |
|---------|---|---------|----------|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| symbol | VARCHAR(20) | ○ | UK | | ティッカー（例: 7203.T, AAPL） |
| name | VARCHAR(200) | ○ | | | 銘柄名 |
| asset_class | VARCHAR(20) | ○ | | | 資産クラス: `stock` / `bond` / `reit` / `gold` / `fund` |
| sub_type | VARCHAR(20) | | | | サブ区分: `individual` / `etf` / `reit` / `-` |
| exposure | VARCHAR(20) | ○ | | | エクスポージャー: `stock` / `bond` / `reit` / `gold` / `fund` |
| market | VARCHAR(10) | ○ | | | 市場: `JP` / `foreign` |
| currency | VARCHAR(3) | ○ | | | 通貨: `JPY` / `USD` |
| is_active | BOOLEAN | ○ | | `true` | 有効フラグ（`false`=論理削除済み） |
| price_unit | INTEGER | ○ | | `1` | 価格単位（非株式資産の価格スケール調整用） |
| notes | TEXT | | | | 備考 |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |
| updated_at | DATETIME | ○ | | now(UTC) | 更新日時（onupdate=now(UTC)） |

**リレーション（1対多）:** prices, transactions, dividends, corporate_actions, theme_securities, financial_data, investment_decisions, rebalance_orders

---

### 4.2 prices（株価履歴）

| カラム名 | 型 | NOT NULL | PK/FK | デフォルト | 説明 |
|---------|---|---------|-------|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| security_id | INTEGER | ○ | FK→securities (CASCADE) | | 銘柄ID（INDEX） |
| price_date | DATE | ○ | | | 価格日付（INDEX） |
| close_price | NUMERIC(18,6) | ○ | | | 終値 |
| source | VARCHAR(20) | ○ | | | 取得元: `yahoo` / `csv` / `manual` |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |

**ユニーク制約:** `uq_prices_security_price_date` (security_id, price_date)

---

### 4.3 exchange_rates（為替レート）

| カラム名 | 型 | NOT NULL | PK/UK | デフォルト | 説明 |
|---------|---|---------|-------|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| rate_date | DATE | ○ | UK | | レート日付 |
| usd_jpy | NUMERIC(10,4) | ○ | | | USD/JPY レート |
| source | VARCHAR(20) | ○ | | | 取得元: `yahoo` / `manual` |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |

---

### 4.4 market_indices（市場指数）

| カラム名 | 型 | NOT NULL | PK | デフォルト | 説明 |
|---------|---|---------|-----|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| index_date | DATE | ○ | | | 指数日付 |
| index_code | VARCHAR(20) | ○ | | | 指数コード（例: `^N225`） |
| index_name | VARCHAR(100) | ○ | | | 指数名称 |
| close_value | NUMERIC(18,4) | ○ | | | 終値 |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |

**ユニーク制約:** `uq_market_indices_date_code` (index_date, index_code)

---

### 4.5 app_settings（アプリ設定）

| カラム名 | 型 | NOT NULL | PK | デフォルト | 説明 |
|---------|---|---------|-----|-----------|------|
| key | VARCHAR(50) | ○ | PK | | 設定キー（例: `jp_dividend_tax_rate`） |
| value | VARCHAR(200) | ○ | | | 設定値（文字列） |
| updated_at | DATETIME | ○ | | now(UTC) | 更新日時（onupdate=now(UTC)） |

---

### ■ models/portfolio.py

---

### 4.6 accounts（口座マスター）

| カラム名 | 型 | NOT NULL | PK/UK | デフォルト | 説明 |
|---------|---|---------|-------|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| name | VARCHAR(50) | ○ | UK | | 口座名（例: `SBI証券 特定口座`） |
| is_nisa | BOOLEAN | ○ | | `false` | NISA口座フラグ（trueの場合、税率=0） |
| brokerage | VARCHAR(100) | | | | 証券会社名 |
| account_number | VARCHAR(50) | | | | 口座番号 |
| notes | TEXT | | | | 備考 |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |

**リレーション（1対多）:** transactions, dividends

---

### 4.7 tags（タグマスター）

| カラム名 | 型 | NOT NULL | PK/UK | デフォルト | 説明 |
|---------|---|---------|-------|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| name | VARCHAR(50) | ○ | UK | | タグ名 |
| color | VARCHAR(7) | | | | 表示カラー（例: `#3B82F6`） |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |

**リレーション（多対多）:** transactions（transaction_tags経由）、dividends（dividend_tags経由）

---

### 4.8 transaction_tags（取引タグ中間テーブル）

| カラム名 | 型 | NOT NULL | PK/FK | 説明 |
|---------|---|---------|-------|------|
| transaction_id | INTEGER | ○ | PK, FK→transactions (CASCADE) | 取引ID |
| tag_id | INTEGER | ○ | PK, FK→tags (CASCADE) | タグID |

---

### 4.9 dividend_tags（配当タグ中間テーブル）

| カラム名 | 型 | NOT NULL | PK/FK | 説明 |
|---------|---|---------|-------|------|
| dividend_id | INTEGER | ○ | PK, FK→dividends (CASCADE) | 配当ID |
| tag_id | INTEGER | ○ | PK, FK→tags (CASCADE) | タグID |

---

### 4.10 transactions（取引履歴）

| カラム名 | 型 | NOT NULL | PK/FK | デフォルト | 説明 |
|---------|---|---------|-------|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| security_id | INTEGER | ○ | FK→securities (CASCADE) | | 銘柄ID（INDEX） |
| trade_date | DATE | ○ | | | 取引日（INDEX） |
| trade_type | VARCHAR(4) | ○ | | | 種別: `buy` / `sell` |
| quantity | NUMERIC(18,6) | ○ | | | 数量 |
| price | NUMERIC(18,6) | ○ | | | 単価（現地通貨） |
| commission | NUMERIC(18,6) | ○ | | `0` | 手数料 |
| fx_rate | NUMERIC(18,6) | | | | 約定時為替レート（外貨のみ） |
| account_id | INTEGER | ○ | FK→accounts (RESTRICT) | | 口座ID |
| notes | TEXT | | | | 備考 |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |

**リレーション（多対多）:** tags（transaction_tags経由）
**リレーション（1対多）:** decision_transactions, rebalance_orders

---

### 4.11 dividends（配当金履歴）

| カラム名 | 型 | NOT NULL | PK/FK | デフォルト | 説明 |
|---------|---|---------|-------|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| security_id | INTEGER | ○ | FK→securities (CASCADE) | | 銘柄ID（INDEX） |
| ex_date | DATE | ○ | | | 権利確定日（INDEX） |
| payment_date | DATE | | | | 支払日 |
| amount_per_share | NUMERIC(18,6) | ○ | | | 1株当たり配当額（現地通貨） |
| quantity | NUMERIC(18,6) | ○ | | | 保有数量 |
| fx_rate | NUMERIC(18,6) | | | | 為替レート（外貨銘柄のみ） |
| account_id | INTEGER | ○ | FK→accounts (RESTRICT) | | 口座ID |
| jp_tax_rate | NUMERIC(5,4) | | | | 国内所得税率（小数。例: 0.2042） |
| us_withholding_rate | NUMERIC(5,4) | | | | 米国源泉税率（小数。例: 0.10） |
| is_received | BOOLEAN | ○ | | `false` | 受領済フラグ |
| amount_after_tax_jpy | NUMERIC(18,6) | ○ | | | 税引後金額（円換算） |
| amount_after_tax_local | NUMERIC(18,6) | ○ | | | 税引後金額（現地通貨） |
| source | VARCHAR(20) | ○ | | `"yahoo"` | 取得元: `yahoo` / `manual` / `csv` |
| notes | TEXT | | | | 備考 |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |

**ユニーク制約:** `uq_dividends_sec_ex_acc` (security_id, ex_date, account_id)

---

### 4.12 corporate_actions（コーポレートアクション）

| カラム名 | 型 | NOT NULL | PK/FK | デフォルト | 説明 |
|---------|---|---------|-------|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| security_id | INTEGER | ○ | FK→securities (CASCADE) | | 対象銘柄（INDEX） |
| action_date | DATE | ○ | | | 実施日（INDEX） |
| action_type | VARCHAR(20) | ○ | | | 種別: `split` / `reverse_split` / `transfer` / `delisting` |
| ratio | NUMERIC(18,6) | | | | 比率（分割比率等） |
| new_security_id | INTEGER | | FK→securities (SET NULL) | | 移管先銘柄（`transfer`の場合） |
| status | VARCHAR(20) | ○ | | `"pending"` | 状態: `pending` / `applied` / `cancelled` |
| applied_at | DATETIME | | | | 適用日時（apply実行時に設定） |
| source | VARCHAR(20) | ○ | | `"yahoo"` | 取得元: `yahoo` / `manual` |
| notes | TEXT | | | | 備考 |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |

---

### ■ models/advisory.py

---

### 4.13 user_profiles（ユーザープロファイル）

| カラム名 | 型 | NOT NULL | PK | デフォルト | 説明 |
|---------|---|---------|-----|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| age | INTEGER | ○ | | | 年齢 |
| family_composition | VARCHAR(20) | ○ | | | 家族構成: `single` / `couple` / `family` |
| num_children | INTEGER | ○ | | `0` | 子供の数 |
| annual_income_jpy | NUMERIC(18,0) | ○ | | | 年収（円） |
| income_stability | VARCHAR(20) | ○ | | | 収入安定性: `stable` / `variable` / `self_employed` |
| dual_income | BOOLEAN | ○ | | `false` | 共働きフラグ |
| savings_jpy | NUMERIC(18,0) | ○ | | | 預貯金（円） |
| investment_assets_jpy | NUMERIC(18,0) | ○ | | | 現在の運用資産（円） |
| liabilities_jpy | NUMERIC(18,0) | ○ | | `0` | 負債総額（円） |
| monthly_expenses_jpy | NUMERIC(18,0) | ○ | | | 月次生活費（円） |
| monthly_investment_jpy | NUMERIC(18,0) | ○ | | | 月次積立額（円） |
| lump_sum_jpy | NUMERIC(18,0) | ○ | | `0` | 一括投資予定額（円） |
| target_retirement_age | INTEGER | | | | 目標リタイア年齢 |
| objective_axis | VARCHAR(20) | ○ | | | 投資目的: `asset_growth` / `income` / `preservation` / `hybrid` |
| style_axis | VARCHAR(20) | ○ | | | 投資スタイル: `passive` / `active` / `thematic` / `diversified` |
| drawdown_tolerance | VARCHAR(1) | ○ | | | 最大下落耐性: `A`(10%未満) / `B`(20%未満) / `C`(30%未満) / `D`(30%以上) |
| volatility_tolerance | VARCHAR(1) | ○ | | | ボラティリティ耐性: `A` / `B` / `C` / `D` |
| risk_type | VARCHAR(30) | ○ | | | リスクタイプ（API登録時に自動計算） |
| qualitative_answers_json | JSON | | | | 定性的質問の回答（JSON形式） |
| notes | TEXT | | | | 備考 |
| is_current | BOOLEAN | ○ | | `true` | 現在有効フラグ（新規作成時に旧プロファイルを`false`化） |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |
| updated_at | DATETIME | ○ | | now(UTC) | 更新日時（onupdate=now(UTC)） |

**リレーション（1対多）:** target_allocations, review_logs

---

### 4.14 target_allocations（目標アロケーション）

| カラム名 | 型 | NOT NULL | PK/FK | デフォルト | 説明 |
|---------|---|---------|-------|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| user_profile_id | INTEGER | ○ | FK→user_profiles (CASCADE) | | プロファイルID |
| stock_pct | NUMERIC(5,2) | ○ | | | 株式目標比率（%） |
| reit_pct | NUMERIC(5,2) | ○ | | | REIT目標比率（%） |
| bond_pct | NUMERIC(5,2) | ○ | | | 債券目標比率（%） |
| gold_pct | NUMERIC(5,2) | ○ | | | ゴールド目標比率（%） |
| fund_pct | NUMERIC(5,2) | ○ | | | ファンド目標比率（%） |
| jpy_pct | NUMERIC(5,2) | ○ | | | JPY比率目標（%） |
| usd_pct | NUMERIC(5,2) | ○ | | | USD比率目標（%） |
| is_current | BOOLEAN | ○ | | `true` | 現在有効フラグ |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |

**リレーション（1対多）:** investment_plans, allocation_snapshots

---

### 4.15 investment_plans（投資計画）

| カラム名 | 型 | NOT NULL | PK/FK | デフォルト | 説明 |
|---------|---|---------|-------|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| target_allocation_id | INTEGER | ○ | FK→target_allocations (CASCADE) | | 目標アロケーションID |
| plan_year | INTEGER | ○ | | | 計画年度: `1` / `2` / `3` |
| new_investment_jpy | NUMERIC(18,0) | ○ | | | 新規投資額（円） |
| sell_amount_jpy | NUMERIC(18,0) | ○ | | `0` | 売却額（円） |
| tax_cost_jpy | NUMERIC(18,0) | ○ | | `0` | 税コスト（円） |
| commission_jpy | NUMERIC(18,0) | ○ | | `0` | 手数料（円） |
| net_asset_increase_jpy | NUMERIC(18,0) | ○ | | | 純資産増加額（円） |
| target_achievement_rate | NUMERIC(5,2) | ○ | | | 目標達成率（%） |
| estimated_drawdown_jpy | NUMERIC(18,0) | ○ | | | 推定最大下落額（円） |
| estimated_volatility_pct | NUMERIC(5,2) | ○ | | | 推定ボラティリティ（%） |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |

**ユニーク制約:** `uq_investment_plans_alloc_year` (target_allocation_id, plan_year)
**リレーション（1対多）:** rebalance_orders

---

### 4.16 review_logs（レビューログ）

| カラム名 | 型 | NOT NULL | PK/FK | デフォルト | 説明 |
|---------|---|---------|-------|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| review_date | DATE | ○ | | | レビュー実施日 |
| review_type | VARCHAR(20) | ○ | | | 種別: `annual` / `quarterly` / `event` |
| event_trigger | VARCHAR(100) | | | | イベント起因の場合の内容 |
| profile_updated | BOOLEAN | ○ | | `false` | プロファイル更新フラグ |
| allocation_updated | BOOLEAN | ○ | | `false` | アロケーション更新フラグ |
| plan_updated | BOOLEAN | ○ | | `false` | 計画更新フラグ |
| new_profile_id | INTEGER | | FK→user_profiles (SET NULL) | | 更新後プロファイルID |
| notes | TEXT | | | | 備考 |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |

---

### ■ models/research.py

---

### 4.17 macro_indicators（マクロ指標マスター）

| カラム名 | 型 | NOT NULL | PK/UK | デフォルト | 説明 |
|---------|---|---------|-------|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| code | VARCHAR(50) | ○ | UK | | 指標コード（例: `US_10Y_YIELD`） |
| name | VARCHAR(100) | ○ | | | 指標名称 |
| unit | VARCHAR(20) | ○ | | | 単位: `%` / `index` / `JPY` |
| source | VARCHAR(100) | ○ | | | データ取得元 |
| fetch_frequency | VARCHAR(20) | ○ | | | 取得頻度: `daily` / `weekly` / `monthly` / `quarterly` |
| threshold_upper | NUMERIC(18,4) | | | | 上限閾値（超過でアラート） |
| threshold_lower | NUMERIC(18,4) | | | | 下限閾値（下回りでアラート） |
| threshold_change_rate | NUMERIC(5,2) | | | | 変化率閾値（%。前回比でアラート） |
| is_active | BOOLEAN | ○ | | `true` | 有効フラグ |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |
| updated_at | DATETIME | ○ | | now(UTC) | 更新日時（onupdate=now(UTC)） |

**リレーション（1対多）:** macro_snapshots

---

### 4.18 macro_snapshots（マクロスナップショット）

| カラム名 | 型 | NOT NULL | PK/FK | デフォルト | 説明 |
|---------|---|---------|-------|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| indicator_id | INTEGER | ○ | FK→macro_indicators (CASCADE) | | 指標ID（INDEX） |
| snapshot_date | DATE | ○ | | | スナップショット日付（INDEX） |
| value | NUMERIC(18,4) | ○ | | | 指標値 |
| change_from_previous | NUMERIC(18,4) | | | | 前回からの変化量 |
| is_alert | BOOLEAN | ○ | | `false` | 閾値超過アラートフラグ |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |

**ユニーク制約:** `uq_macro_snapshots_indicator_date` (indicator_id, snapshot_date)

---

### 4.19 themes（投資テーマ）

| カラム名 | 型 | NOT NULL | PK | デフォルト | 説明 |
|---------|---|---------|-----|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| name | VARCHAR(100) | ○ | | | テーマ名（例: `AI半導体`） |
| rationale | TEXT | ○ | | | 投資根拠 |
| sources | TEXT | | | | 情報源 |
| status | VARCHAR(20) | ○ | | | 状態: `watching` / `tracking` / `closed` |
| detected_at | DATE | ○ | | | テーマ検出日 |
| review_date | DATE | | | | 次回レビュー予定日 |
| closed_at | DATE | | | | クローズ日 |
| notes | TEXT | | | | 備考 |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |
| updated_at | DATETIME | ○ | | now(UTC) | 更新日時（onupdate=now(UTC)） |

**リレーション（1対多）:** theme_securities, investment_decisions

---

### 4.20 theme_securities（テーマ銘柄中間テーブル）

| カラム名 | 型 | NOT NULL | PK/FK | デフォルト | 説明 |
|---------|---|---------|-------|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| theme_id | INTEGER | ○ | FK→themes (CASCADE) | | テーマID |
| security_id | INTEGER | ○ | FK→securities (CASCADE) | | 銘柄ID |
| value_chain_layer | VARCHAR(20) | ○ | | | バリューチェーン層: `upstream` / `manufacturing` / `downstream` / `infrastructure` |
| is_bottleneck | BOOLEAN | ○ | | `false` | ボトルネック銘柄フラグ |
| incorporation_status | TEXT | | | | 組入状況の説明 |
| notes | TEXT | | | | 備考 |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |
| updated_at | DATETIME | ○ | | now(UTC) | 更新日時（onupdate=now(UTC)） |

**ユニーク制約:** `uq_theme_securities_theme_security` (theme_id, security_id)

---

### 4.21 financial_data（財務データ）

| カラム名 | 型 | NOT NULL | PK/FK | デフォルト | 説明 |
|---------|---|---------|-------|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| security_id | INTEGER | ○ | FK→securities (CASCADE) | | 銘柄ID |
| fiscal_year | INTEGER | ○ | | | 決算年度 |
| fiscal_period | VARCHAR(10) | ○ | | | 決算期: `annual` / `q1` / `q2` / `q3` |
| report_date | DATE | ○ | | | 決算発表日 |
| revenue | NUMERIC(18,0) | | | | 売上高（円） |
| operating_profit | NUMERIC(18,0) | | | | 営業利益（円） |
| net_profit | NUMERIC(18,0) | | | | 純利益（円） |
| roe | NUMERIC(7,4) | | | | ROE（小数。例: 0.1200） |
| equity_ratio | NUMERIC(7,4) | | | | 自己資本比率（小数） |
| operating_cf | NUMERIC(18,0) | | | | 営業キャッシュフロー（円） |
| free_cf | NUMERIC(18,0) | | | | フリーキャッシュフロー（円） |
| dividend_per_share | NUMERIC(10,4) | | | | 1株配当 |
| payout_ratio | NUMERIC(7,4) | | | | 配当性向（小数） |
| source | VARCHAR(20) | ○ | | `"yahoo"` | 取得元: `yahoo` / `edinet` |
| edinet_doc_id | VARCHAR(20) | | | | EDINET文書ID |
| data_type | VARCHAR(20) | ○ | | `"actual"` | 決算データ区分: `actual` (実績) / `forecast` (予想) |
| last_fetched_at | DATETIME | ○ | | now(UTC) | 最終取得日時 |
| eps | NUMERIC(18,4) | | | | EPS（1株当たり利益） |
| bps | NUMERIC(18,4) | | | | BPS（1株当たり純資産） |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |

**ユニーク制約:** `uq_financial_data_sec_yr_per_type` (security_id, fiscal_year, fiscal_period, data_type)

---

### 4.22 screening_templates（スクリーニングテンプレート）

| カラム名 | 型 | NOT NULL | PK | デフォルト | 説明 |
|---------|---|---------|-----|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| name | VARCHAR(100) | ○ | | | テンプレート名 |
| conditions_json | JSON | ○ | | | スクリーニング条件（JSON配列） |
| notes | TEXT | | | | 備考 |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |
| updated_at | DATETIME | ○ | | now(UTC) | 更新日時（onupdate=now(UTC)） |

---

### 4.23 investment_decisions（投資判断）

| カラム名 | 型 | NOT NULL | PK/FK | デフォルト | 説明 |
|---------|---|---------|-------|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| security_id | INTEGER | ○ | FK→securities (CASCADE) | | 対象銘柄ID |
| decision_date | DATE | ○ | | | 判断日 |
| decision_type | VARCHAR(20) | ○ | | | 種別: `buy` / `sell` / `watch` / `pass` |
| macro_regime | VARCHAR(50) | | | | 判断時のマクロ局面の説明 |
| theme_id | INTEGER | | FK→themes (SET NULL) | | 関連テーマID |
| rationale | TEXT | ○ | | | 投資根拠 |
| target_price | NUMERIC(18,4) | | | | 目標株価 |
| stop_loss_price | NUMERIC(18,4) | | | | ストップロス株価 |
| snapshot_json | JSON | | | | 判断時点の保有・財務スナップショット（自動生成） |
| status | VARCHAR(20) | ○ | | | 状態: `pending` / `executed` / `cancelled` / `watching` |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |

**リレーション（1対多）:** decision_transactions

---

### ■ models/bridge.py

---

### 4.24 decision_transactions（投資判断-取引連携）

| カラム名 | 型 | NOT NULL | PK/FK | デフォルト | 説明 |
|---------|---|---------|-------|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| decision_id | INTEGER | ○ | FK→investment_decisions (CASCADE) | | 投資判断ID |
| transaction_id | INTEGER | ○ | FK→transactions (CASCADE) | | 取引ID |
| linked_at | DATETIME | ○ | | now(UTC) | 連携日時 |

**ユニーク制約:** `uq_decision_transaction` (decision_id, transaction_id)

---

### 4.25 allocation_snapshots（アロケーションスナップショット）

| カラム名 | 型 | NOT NULL | PK/FK | デフォルト | 説明 |
|---------|---|---------|-------|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| snapshot_date | DATE | ○ | | | スナップショット日付 |
| total_value_jpy | NUMERIC(18,0) | ○ | | | 総資産評価額（円） |
| actual_stock_pct | NUMERIC(5,2) | ○ | | | 株式 実績比率（%） |
| actual_bond_pct | NUMERIC(5,2) | ○ | | | 債券 実績比率（%） |
| actual_reit_pct | NUMERIC(5,2) | ○ | | | REIT 実績比率（%） |
| actual_gold_pct | NUMERIC(5,2) | ○ | | | ゴールド 実績比率（%） |
| actual_fund_pct | NUMERIC(5,2) | ○ | | | ファンド 実績比率（%） |
| actual_jpy_pct | NUMERIC(5,2) | ○ | | | JPY 実績比率（%） |
| actual_usd_pct | NUMERIC(5,2) | ○ | | | USD 実績比率（%） |
| target_allocation_id | INTEGER | ○ | FK→target_allocations (CASCADE) | | 比較元の目標アロケーションID |
| gap_stock_pct | NUMERIC(5,2) | ○ | | | 株式 乖離率（実績 - 目標） |
| gap_bond_pct | NUMERIC(5,2) | ○ | | | 債券 乖離率 |
| gap_reit_pct | NUMERIC(5,2) | ○ | | | REIT 乖離率 |
| gap_gold_pct | NUMERIC(5,2) | ○ | | | ゴールド 乖離率 |
| gap_fund_pct | NUMERIC(5,2) | ○ | | | ファンド 乖離率 |
| gap_jpy_pct | NUMERIC(5,2) | ○ | | | JPY 乖離率 |
| gap_usd_pct | NUMERIC(5,2) | ○ | | | USD 乖離率 |
| alert_level | VARCHAR(10) | ○ | | | アラートレベル: `none` / `low` / `medium` / `high` |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |

**ユニーク制約:** `uq_snapshot_target_allocation` (snapshot_date, target_allocation_id)

---

### 4.26 rebalance_orders（リバランス指示）

| カラム名 | 型 | NOT NULL | PK/FK | デフォルト | 説明 |
|---------|---|---------|-------|-----------|------|
| id | INTEGER | ○ | PK | autoincrement | 主キー |
| plan_id | INTEGER | ○ | FK→investment_plans (CASCADE) | | 投資計画ID |
| security_id | INTEGER | | FK→securities (SET NULL) | | 対象銘柄ID（未確定の場合null） |
| order_type | VARCHAR(4) | ○ | | | 種別: `buy` / `sell` |
| asset_class | VARCHAR(20) | ○ | | | 対象資産クラス: `stock` / `bond` / `fund` |
| currency | VARCHAR(3) | ○ | | | 対象通貨: `JPY` / `USD` |
| recommended_amount_jpy | NUMERIC(18,0) | ○ | | | 推奨金額（円） |
| priority | VARCHAR(10) | ○ | | | 優先度: `high` / `medium` / `low` |
| reason | TEXT | ○ | | | 指示理由 |
| status | VARCHAR(20) | ○ | | | 状態: `pending` / `in_progress` / `completed` / `cancelled` |
| transaction_id | INTEGER | | FK→transactions (SET NULL) | | 実行済み取引ID |
| target_date | DATE | | | | 目標実行日 |
| created_at | DATETIME | ○ | | now(UTC) | 作成日時 |

---

## 5. ユニーク制約一覧

| テーブル | 制約名 | 対象カラム |
|---------|-------|----------|
| prices | uq_prices_security_price_date | security_id, price_date |
| exchange_rates | - | rate_date（カラム定義にunique） |
| market_indices | uq_market_indices_date_code | index_date, index_code |
| dividends | uq_dividends_sec_ex_acc | security_id, ex_date, account_id |
| investment_plans | uq_investment_plans_alloc_year | target_allocation_id, plan_year |
| macro_snapshots | uq_macro_snapshots_indicator_date | indicator_id, snapshot_date |
| theme_securities | uq_theme_securities_theme_security | theme_id, security_id |
| financial_data | uq_financial_data_sec_yr_per_type | security_id, fiscal_year, fiscal_period, data_type |
| decision_transactions | uq_decision_transaction | decision_id, transaction_id |
| allocation_snapshots | uq_snapshot_target_allocation | snapshot_date, target_allocation_id |

---

## 6. マイグレーション管理

### 6.1 実行順序・履歴

| # | Revision ID | 作成日 | ファイル名 | 変更概要 |
|---|------------|--------|-----------|---------|
| 1 | `89752da5c4f7` | 2026-06-13 | 001_common_tables | `securities`, `prices`, `exchange_rates`, `market_indices`, `app_settings` 作成。`app_settings` に初期設定3件を INSERT |
| 2 | `b8f80c737fc7` | 2026-06-13 | 002_portfolio_tables | `tags`, `transactions`（`account_type` 列あり）, `dividends`（`account_type` 列あり）, `transaction_tags`, `dividend_tags`, `corporate_actions` 作成 |
| 3 | `862bcd386f52` | 2026-06-13 | 003_advisory_tables | `user_profiles`, `target_allocations`, `investment_plans`, `review_logs` 作成 |
| 4 | `95a2770d772f` | 2026-06-13 | 004_research_tables | `macro_indicators`, `macro_snapshots`, `themes`, `theme_securities`, `financial_data`, `screening_templates`, `investment_decisions` 作成 |
| 5 | `0749efb0543b` | 2026-06-13 | 005_bridge_tables | `decision_transactions`, `allocation_snapshots`, `rebalance_orders` 作成 |
| 6 | `8ec03cbbb4f4` | 2026-06-16 | add_price_unit_to_securities | `securities.price_unit`（INTEGER, default=1）追加。既存 `asset_class='fund'` レコードを `price_unit=10000` に UPDATE。各テーブルに検索インデックス追加。`dividends.jp_tax_rate` を nullable 化。`investment_decisions.snapshot_json` を nullable 化 |
| 7 | `7a120cf1cfd9` | 2026-06-16 | change_market_us_to_foreign | `securities.market` の値 `'US'` を `'foreign'` に一括 UPDATE（市場区分の統一） |
| 8 | `4d82e880c625` | 2026-06-16 | fix_jpy_dividends_fx_error | JPY建て配当の `fx_rate` を `NULL`、`amount_after_tax_jpy` を `amount_after_tax_local` の値に補正（誤って為替適用されていたデータの修正） |
| 9 | `9089a869062c` | 2026-06-20 | add_account_master | `accounts` テーブル作成。デフォルト3口座を INSERT（ID1:特定口座 / ID2:NISA口座 / ID3:一般口座）。`transactions` と `dividends` の `account_type` 列を `account_id`（FK→accounts）に移行。`dividends` のUNIQUE制約を `account_type` から `account_id` に更新。`allocation_snapshots` のUNIQUE制約を `(snapshot_date)` から `(snapshot_date, target_allocation_id)` に変更。`decision_transactions` に `(decision_id, transaction_id)` の UNIQUE 制約追加 |
| 10 | `47360a2a87d0` | 2026-06-28 | add_forecast_fields_to_financial_data | `financial_data` テーブルに予想用/利便性向上のカラム `data_type`, `last_fetched_at`, `eps`, `bps` を追加。UNIQUE制約を `uq_financial_data_sec_yr_per_type` `(security_id, fiscal_year, fiscal_period, data_type)` に更新 |

### 6.2 マイグレーション適用コマンド

```bash
# 最新まで適用
cd backend
alembic upgrade head

# 特定リビジョンまで適用
alembic upgrade <revision_id>

# 1つ前に戻す
alembic downgrade -1

# 現在の適用状況確認
alembic current
```

### 6.3 初期シードデータ

マイグレーション実行時に自動 INSERT されるマスターデータ:

**`app_settings`（Revision 001）:**

| key | value | 説明 |
|-----|-------|------|
| jp_dividend_tax_rate | 0.20315 | 国内配当所得税率（所得税+復興+住民税） |
| us_withholding_tax_rate | 0.10 | 米国源泉徴収税率 |
| jp_capital_gains_tax_rate | 0.20315 | 国内譲渡益課税率 |

**`accounts`（Revision 009）:**

| id | name | is_nisa | 説明 |
|----|------|---------|------|
| 1 | 特定口座 | false | デフォルト特定口座 |
| 2 | NISA口座 | true | NISA（配当税率0%） |
| 3 | 一般口座 | false | 一般口座 |
