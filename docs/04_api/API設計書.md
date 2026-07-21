# API設計書

| 項目 | 内容 |
|------|------|
| 文書バージョン | 1.4.0 |
| 作成日 | 2026-06-20 |
| 作成者 | （リバースエンジニアリング） |
| 最終更新日 | 2026-07-21 |

---

## 1. 概要

| 項目 | 内容 |
|------|------|
| ベースURL | `http://localhost:8000`（Docker / Cloud Run環境では Port 8080） |
| フレームワーク | FastAPI 0.136.3 |
| スキーマ定義 | Pydantic v2（`BaseModel` + `ConfigDict(from_attributes=True)`） |
| 認証方式 | 環境変数 `APP_API_KEY` 設定時に APIキー認証を有効化（`X-API-Key` ヘッダーによる認証）。フロントエンドからは `api/client.ts` が `X-API-Key` ヘッダーを自動付与。 |
| データ形式 | JSON（一部CSVストリーミング・ZIPダウンロードあり） |
| 文字コード | UTF-8 |
| OpenAPI UI | `http://localhost:8000/docs` |

---

## 2. 共通仕様

### 2.1 HTTPステータスコード

| コード | 意味 | 発生条件 |
|-------|------|--------|
| 200 | 成功 | GET / PUT / PATCH / DELETE / POST（データ取得・更新） |
| 201 | 作成成功 | POST /api/transactions, POST /api/accounts 等 |
| 400 | リクエスト不正 | DB制約違反・業務ルール違反 |
| 403 | 認証失敗 / 拒否 | APIキー未設定・不一致（`verify_api_key`） |
| 404 | リソース未発見 | 指定IDが存在しない |
| 422 | バリデーションエラー | Pydanticスキーマ違反 |
| 500 | サーバー内部エラー | 予期しない例外 |

### 2.2 ページネーション

| パラメータ | 型 | デフォルト | 制約 |
|-----------|---|----------|------|
| skip | int | 0 | ge=0 |
| limit | int | 100 | ge=1 |

レスポンス形式（`XxxPageOut`）:
```json
{ "total": 150, "items": [ ... ] }
```

### 2.3 Pydantic バリデーション共通規則

- `gt=0` — 0より大きい（quantity, price, close_price 等）
- `ge=0` — 0以上（commission, tax_rate 等）
- `le=1` — 1以下（税率。小数で指定）
- `max_length=N` — 文字列最大長
- `Literal[...]` — 列挙値のみ受け付け（下記参照）

### 2.4 CSVエクスポート

`format=csv` クエリパラメータを渡すとCSVファイルをダウンロードできるエンドポイントが存在する。実装: `app/utils/csv_export.generate_csv_response`

| 項目 | 仕様 |
|------|------|
| 文字コード | UTF-8（BOM付き `﻿`）— Excel での文字化け防止 |
| Content-Type | `text/csv` |
| ファイル名 | `{接頭辞}_{YYYY-MM-DD}.csv`（実行日付を末尾に付与） |
| 日付フィールド | ISO 8601 形式（`2024-06-01`） |
| null値 | 空文字列として出力 |

---

## 3. スキーマ定義（Pydantic）

### 3.1 Auth スキーマ

**`GET /api/auth/verify`**
- リクエスト: ヘッダー `X-API-Key`
- レスポンス: `{"status": "ok"}` （認証失敗時は 403 Forbidden）

---

### 3.2 Portfolio スキーマ（`schemas/portfolio.py`）

#### Security（銘柄）

| フィールド | 型 | 必須 | 制約・デフォルト | 説明 |
|-----------|---|------|--------------|------|
| symbol | str | ○ | | ティッカー記号 |
| name | str | ○ | | 銘柄名 |
| asset_class | Literal | ○ | `"stock"/"bond"/"reit"/"gold"/"fund"` | 資産クラス |
| sub_type | str\|None | | None | サブ区分 |
| exposure | str\|None | | None（未指定時はasset_classから自動設定） | エクスポージャー |
| market | Literal | ○ | `"JP"/"foreign"` | 市場 |
| currency | Literal | ○ | `"JPY"/"USD"` | 通貨 |
| is_active | bool | | True | 有効フラグ |
| price_unit | int | | 1 | 価格単位 |
| notes | str\|None | | None | 備考 |

**`SecurityOut`** — 上記 + `id`, `created_at`, `updated_at`

---

#### Account（口座）

| フィールド | 型 | 必須 | 制約 | 説明 |
|-----------|---|------|------|------|
| name | str | ○ | max_length=50 | 口座名 |
| is_nisa | bool | | False | NISA口座フラグ |
| brokerage | str\|None | | max_length=100 | 証券会社名 |
| account_number | str\|None | | max_length=50 | 口座番号 |
| notes | str\|None | | | 備考 |

**`AccountOut`** — 上記 + `id`, `created_at`

---

#### Transaction（取引）

**`TransactionCreate`（POST /api/transactions）**

| フィールド | 型 | 必須 | 制約 | 説明 |
|-----------|---|------|------|------|
| security_id | int | ○ | | 銘柄ID |
| trade_date | date | ○ | | 取引日 |
| trade_type | Literal | ○ | `"buy"/"sell"` | 種別 |
| quantity | Decimal | ○ | gt=0 | 数量 |
| price | Decimal | ○ | gt=0 | 単価（現地通貨） |
| commission | Decimal | | ge=0, default=0 | 手数料 |
| fx_rate | Decimal\|None | | gt=0 | 約定時為替レート |
| account_id | int | ○ | | 口座ID |
| notes | str\|None | | | 備考 |
| tag_ids | List[int]\|None | | | タグIDリスト |
| decision_id | int\|None | | | 連携投資判断ID |
| rebalance_order_id | int\|None | | | 連携リバランス指示ID |

**`TransactionOut`** — 上記（`tag_ids`/`decision_id`/`rebalance_order_id`除く）+ `id`, `created_at`, `tags: List[TagOut]`, `account: AccountOut`

---

#### Dividend（配当金）

**`DividendCreate`（POST /api/dividends）**

| フィールド | 型 | 必須 | 制約 | 説明 |
|-----------|---|------|------|------|
| security_id | int | ○ | | 銘柄ID |
| ex_date | date | ○ | | 権利確定日 |
| payment_date | date\|None | | | 支払日 |
| amount_per_share | Decimal | ○ | gt=0 | 1株配当額 |
| quantity | Decimal | ○ | gt=0 | 保有数量 |
| fx_rate | Decimal\|None | | gt=0 | 為替レート |
| account_id | int | ○ | | 口座ID |
| is_received | bool | | False | 受領済フラグ |
| source | str | | `"yahoo"` | 取得元 |
| notes | str\|None | | | 備考 |
| jp_tax_rate | Decimal\|None | | ge=0, le=1 | 国内税率（省略時は自動計算） |
| us_withholding_rate | Decimal\|None | | ge=0, le=1 | 外国源泉税率（省略時は自動計算） |
| amount_after_tax_local | Decimal\|None | | | 税引後金額・現地（省略時は自動計算） |
| amount_after_tax_jpy | Decimal\|None | | | 税引後金額・円（省略時は自動計算） |
| tag_ids | List[int]\|None | | | タグIDリスト |

**`DividendOut`** — 上記（`tag_ids`除く）+ `id`, `created_at`, `tags: List[TagOut]`, `account: AccountOut`

> 税率・税引後金額はすべて省略可。省略時はアプリ設定（`jp_dividend_tax_rate`, `us_withholding_tax_rate`）と口座の `is_nisa` フラグから自動計算。

---

#### CorporateAction（コーポレートアクション）

**`CorporateActionCreate`**

| フィールド | 型 | 必須 | 制約 | 説明 |
|-----------|---|------|------|------|
| security_id | int | ○ | | 対象銘柄ID |
| action_date | date | ○ | | 実施日 |
| action_type | Literal | ○ | `"split"/"reverse_split"/"transfer"/"delisting"` | 種別 |
| ratio | Decimal\|None | | gt=0 | 比率 |
| new_security_id | int\|None | | | 移管先銘柄ID（transfer時） |
| status | Literal | | `"pending"` | `"pending"/"applied"/"cancelled"` |
| source | str | | `"yahoo"` | 取得元 |
| notes | str\|None | | | 備考 |

---

#### CSV インポート確認スキーマ

**`TransactionImportConfirmRow`** — プレビューで返却されたデータをそのままPOSTする形式

| フィールド | 型 | 必須 | 説明 |
|-----------|---|------|------|
| security_id | int | ○ | |
| trade_date | date | ○ | |
| trade_type | Literal[`"buy"/"sell"`] | ○ | |
| quantity | Decimal | ○ | gt=0 |
| price | Decimal | ○ | gt=0 |
| commission | Decimal | | ge=0, default=0 |
| fx_rate | Decimal\|None | | gt=0 |
| account_id | int | ○ | |
| tags | str\|None | | カンマ区切りタグ名 |
| notes | str\|None | | |

**`PriceImportConfirmRow`**

| フィールド | 型 | 必須 | 説明 |
|-----------|---|------|------|
| security_id | int | ○ | |
| date | date | ○ | |
| close_price | Decimal | ○ | gt=0 |

---

### 3.3 Bridge スキーマ（`schemas/bridge.py`）

#### AllocationSnapshot

**`AllocationSnapshotOut`（GET /api/allocation/snapshot）**

| フィールド | 型 | 説明 |
|-----------|---|------|
| id | int | |
| snapshot_date | date | |
| total_value_jpy | Decimal | 総資産評価額（円） |
| actual_stock_pct | Decimal | 株式実績比率（%） |
| actual_bond_pct | Decimal | 債券実績比率（%） |
| actual_reit_pct | Decimal | REIT実績比率（%） |
| actual_gold_pct | Decimal | ゴールド実績比率（%） |
| actual_fund_pct | Decimal | ファンド実績比率（%） |
| actual_jpy_pct | Decimal | JPY実績比率（%） |
| actual_usd_pct | Decimal | USD実績比率（%） |
| target_allocation_id | int | 比較元目標アロケーションID |
| gap_stock_pct | Decimal | 株式乖離（実績 - 目標） |
| gap_bond_pct | Decimal | 債券乖離 |
| gap_reit_pct | Decimal | REIT乖離 |
| gap_gold_pct | Decimal | ゴールド乖離 |
| gap_fund_pct | Decimal | ファンド乖離 |
| gap_jpy_pct | Decimal | JPY乖離 |
| gap_usd_pct | Decimal | USD乖離 |
| alert_level | str | `"none"/"low"/"medium"/"high"` |
| created_at | datetime | |

---

#### RebalanceOrder

**`RebalanceOrderOut`（GET /api/rebalance/orders）**

| フィールド | 型 | 説明 |
|-----------|---|------|
| id | int | |
| plan_id | int | 投資計画ID |
| security_id | int\|None | 対象銘柄ID（未確定時null） |
| order_type | str | `"buy"/"sell"` |
| asset_class | str | `"stock"/"bond"/"fund"` |
| currency | str | `"JPY"/"USD"` |
| recommended_amount_jpy | Decimal | 推奨金額（円） |
| priority | str | `"high"/"medium"/"low"` |
| reason | str | 指示理由 |
| status | str | `"pending"/"in_progress"/"completed"/"cancelled"` |
| transaction_id | int\|None | 完了後に連携された取引ID |
| target_date | date\|None | 目標実行日 |
| created_at | datetime | |

---

## 4. エンドポイント一覧

### Auth（`/api/auth`）— `app/api/auth.py`

| # | メソッド | パス | リクエスト | レスポンス | 概要 |
|---|---------|------|-----------|-----------|------|
| A-01 | GET | /api/auth/verify | ヘッダー: `X-API-Key` | `{"status": "ok"}` | APIキーの有効性を検証（不正時403） |

---

### Portfolio（`/api`）— `app/api/portfolio/` (分割モジュール)

#### Securities & Prices (`portfolio/securities.py`)

| # | メソッド | パス | リクエストスキーマ | レスポンススキーマ | CSV対応 |
|---|---------|------|--------------|--------------|--------|
| P-01 | GET | /api/securities | クエリパラメータ | `SecurityPageOut` | ○ |
| P-02 | POST | /api/securities | `SecurityCreate` | `SecurityOut` | |
| P-03 | GET | /api/securities/{id} | — | `SecurityOut` | |
| P-04 | PUT | /api/securities/{id} | `SecurityUpdate` | `SecurityOut` | |
| P-05 | DELETE | /api/securities/{id} | — | `{"status","message"}` | |
| P-06 | GET | /api/securities/{id}/overview | — | カスタムJSON | |
| P-07 | GET | /api/securities/{id}/fetch-status | — | `{"status","latest_date"}` | |
| P-08 | POST | /api/securities/{id}/fetch | クエリ: `force=bool` | `{"status","message"}` | |
| P-20 | GET | /api/prices/{security_id} | クエリ: skip/limit | `List[{date, close_price, source}]` | |
| P-21 | POST | /api/prices/fetch | クエリ: `force=bool` | NDJSONストリーミング | |
| P-22 | POST | /api/prices/import/preview | CSV file | `{valid_rows, errors, overwrites}` | |
| P-23 | POST | /api/prices/import/confirm | `List[PriceImportConfirmRow]` | `{status, imported_count}` | |
| P-24 | GET | /api/rates | — | `List[ExchangeRateOut]` | |
| P-25 | GET | /api/rates/usd_jpy | クエリ: `date` | `{"rate": float}` | |
| P-26 | POST | /api/rates/fetch | — | `{status, message}` | |
| P-27 | GET | /api/indices | — | `List[MarketIndex]` | |
| P-28 | POST | /api/indices/fetch | — | `{status, message}` | |

#### Transactions (`portfolio/transactions.py`)

| # | メソッド | パス | リクエストスキーマ | レスポンススキーマ | CSV対応 |
|---|---------|------|--------------|--------------|--------|
| P-09 | GET | /api/transactions | クエリパラメータ | `TransactionPageOut` | ○ |
| P-10 | POST | /api/transactions | `TransactionCreate` | `TransactionOut` | |
| P-11 | GET | /api/transactions/{id} | — | `TransactionOut` | |
| P-12 | PUT | /api/transactions/{id} | `TransactionUpdate` | `TransactionOut` | |
| P-13 | DELETE | /api/transactions/{id} | — | `{"status","message"}` | |
| P-14 | POST | /api/transactions/import/preview | CSV file | `{valid_rows, errors, duplicates}` | |
| P-15 | POST | /api/transactions/import/confirm | `List[TransactionImportConfirmRow]` | `{status, imported_count, errors}` | |

#### Holdings (`portfolio/holdings.py`)

| # | メソッド | パス | リクエストスキーマ | レスポンススキーマ | CSV対応 |
|---|---------|------|--------------|--------------|--------|
| P-16 | GET | /api/portfolio/holdings | クエリ: `date`, `format` | `List[HoldingItem]` | ○ |
| P-17 | GET | /api/portfolio/summary | — | `{total_value_jpy, asset_classes, currencies, markets}` | |
| P-18 | GET | /api/portfolio/pnl | — | `{unrealized_pnl_jpy, realized_pnl_jpy, total_pnl_jpy}` | |
| P-19 | GET | /api/portfolio/history | クエリ: `days=int` | カスタムJSON | |

#### Dividends (`portfolio/dividends.py`)

| # | メソッド | パス | リクエストスキーマ | レスポンススキーマ | CSV対応 |
|---|---------|------|--------------|--------------|--------|
| P-29 | GET | /api/dividends | クエリパラメータ | `DividendPageOut` | ○ |
| P-30 | POST | /api/dividends | `DividendCreate` | `DividendOut` | |
| P-31 | PUT | /api/dividends/{id} | `DividendUpdate` | `DividendOut` | |
| P-32 | DELETE | /api/dividends/{id} | — | `{status, message}` | |
| P-33 | PATCH | /api/dividends/{id}/received | クエリ: `is_received=bool` | `DividendOut` | |
| P-34 | GET | /api/dividends/summary | クエリ: `tag_id`, `is_received` | `{annual, monthly}` | |
| P-35 | POST | /api/dividends/import/preview | CSV file | `{valid_rows, errors, duplicates}` | |
| P-36 | POST | /api/dividends/import/confirm | `List[Dict]` | `{status, imported_count}` | |

#### Corporate Actions (`portfolio/corporate_actions.py`)

| # | メソッド | パス | リクエストスキーマ | レスポンススキーマ | CSV対応 |
|---|---------|------|--------------|--------------|--------|
| P-37 | GET | /api/corporate-actions | クエリ: `status`, `q`, `format` | `CorporateActionPageOut` | ○ |
| P-38 | POST | /api/corporate-actions | `CorporateActionCreate` | `CorporateActionOut` | |
| P-39 | PATCH | /api/corporate-actions/{id}/apply | — | `CorporateActionOut` | |
| P-40 | PATCH | /api/corporate-actions/{id}/cancel | — | `CorporateActionOut` | |

#### Settings & Tags (`portfolio/settings_tags.py`)

| # | メソッド | パス | リクエストスキーマ | レスポンススキーマ | CSV対応 |
|---|---------|------|--------------|--------------|--------|
| P-41 | GET | /api/settings | — | `List[AppSettingOut]` | |
| P-42 | GET | /api/settings/{key} | — | `AppSettingOut` | |
| P-43 | PUT | /api/settings | `Dict[str, str]` | `{status, message}` | |
| P-44 | GET | /api/tags | クエリ: `format` | `List[TagOut]` | ○ |
| P-45 | POST | /api/tags | `TagCreate` | `TagOut` | |
| P-46 | PUT | /api/tags/{id} | `TagCreate` | `TagOut` | |
| P-47 | DELETE | /api/tags/{id} | — | `{status, message}` | |

---

### Bridge（`/api`）— `app/api/bridge.py`

| # | メソッド | パス | リクエストスキーマ | レスポンススキーマ |
|---|---------|------|--------------|--------------|
| B-01 | GET | /api/allocation/snapshot | — | `AllocationSnapshotOut`\|null |
| B-02 | POST | /api/allocation/snapshot | クエリ: `snapshot_date=date` | `AllocationSnapshotOut` |
| B-03 | GET | /api/allocation/gap | — | `{snapshot_date, total_value_jpy, alert_level, gaps}` |
| B-04 | GET | /api/rebalance/orders | クエリ: `status`, skip/limit | `List[RebalanceOrderOut]` |
| B-05 | POST | /api/rebalance/orders/generate | クエリ: `snapshot_date=date` | `List[RebalanceOrderOut]` |
| B-06 | PATCH | /api/rebalance/orders/{id}/execute | クエリ: `transaction_id=int` | `RebalanceOrderOut` |

---

### Accounts（`/api/accounts`）— `app/api/accounts.py`

| # | メソッド | パス | リクエストスキーマ | レスポンススキーマ |
|---|---------|------|--------------|--------------|
| AC-01 | GET | /api/accounts | — | `List[AccountOut]` |
| AC-02 | POST | /api/accounts | `AccountCreate` | `AccountOut` |
| AC-03 | PUT | /api/accounts/{id} | `AccountUpdate` | `AccountOut` |
| AC-04 | DELETE | /api/accounts/{id} | — | `{status, message}` |

---

### Export（`/api`）— `app/api/export.py`（OpenAPIタグ: **Data Sync**）

> [!NOTE]
> - Export/Importエンドポイントを含む全保護対象APIは、環境変数 `APP_API_KEY` 設定時に APIキー認証（ヘッダー `X-API-Key`）が必要になります。
> - `APP_API_KEY` 未設定時は認証スキップ（ローカル開発用）となります。

| # | メソッド | パス | 説明 | 制限事項 |
|---|---------|------|------|------|
| E-01 | GET | /api/export/sqlite | DBファイルをバックアップとしてダウンロード | 要APIキー認証 (設定時) |
| E-02 | GET | /api/export/csv | 全テーブルをCSV化したZIPダウンロード | 要APIキー認証 (設定時) |
| E-03 | POST | /api/import/sqlite/validate | SQLiteファイルのスキーマ検証 | 要APIキー認証 (設定時), 最大50MB制限 |
| E-04 | POST | /api/import/sqlite/restore | SQLiteファイルでDB復元 | 要APIキー認証 (設定時), 最大50MB制限 |

---

## 5. 主要レスポンス例

### GET /api/portfolio/holdings

```json
[
  {
    "security_id": 1, "symbol": "7203.T", "name": "トヨタ自動車",
    "asset_class": "stock", "exposure": "stock", "currency": "JPY", "market": "JP",
    "quantity": 100.0, "cost_price_local": 2400.0, "cost_price_jpy": 2400.0,
    "market_price_local": 2500.0, "market_price_jpy": 2500.0,
    "market_value_jpy": 250000.0, "cost_value_jpy": 240000.0,
    "unrealized_pnl_jpy": 10000.0, "pnl_rate": 4.17
  }
]
```

### GET /api/allocation/gap

```json
{
  "snapshot_date": "2026-06-20", "total_value_jpy": 5000000, "alert_level": "medium",
  "gaps": {
    "stock": {"actual": 62.5, "target": 60.0, "gap": 2.5},
    "bond":  {"actual": 18.0, "target": 20.0, "gap": -2.0},
    "reit":  {"actual": 10.0, "target": 10.0, "gap": 0.0},
    "gold":  {"actual": 5.5,  "target": 5.0,  "gap": 0.5},
    "fund":  {"actual": 4.0,  "target": 5.0,  "gap": -1.0},
    "jpy":   {"actual": 68.0, "target": 70.0, "gap": -2.0},
    "usd":   {"actual": 32.0, "target": 30.0, "gap": 2.0}
  }
}
```

---

## 6. CSVインポート仕様

### 6.1 取引CSV

| 列名（日本語） | 列名（英語） | 必須 | 形式・備考 |
|-------------|------------|------|---------|
| 取引日 | trade_date | ○ | `YYYY-MM-DD`, `YYYY/MM/DD`, `YYYY年MM月DD日` 等に対応 |
| 銘柄コード | symbol | ○ | DB登録済みシンボル。SBI証券形式の「コード＋名称」（例: `8058 三菱商事`）や米国株形式（例: `Salesforce CRM / NYSE`）からのシンボル部分抽出に対応 |
| 取引種別 | trade_type | ○ | 買付/売却, 買/売 または buy/sell |
| 口座種別 | account_type | | CSVインポート時のデフォルト口座判定に使用（部分一致またはSBI/NISA口座判定） |
| 取引数量 | quantity | ○ | 数値（gt=0、カンマ入り数値や `--` 空値のスキップに対応） |
| 単価 | price | ○ | 数値（gt=0、カンマ入り数値に対応） |
| 手数料 | commission | | 数値（ge=0、省略時や `--` 時は0） |
| 為替レート | fx_rate | | 数値（外貨のみ、`--` 時は空） |
| タグ | tags | | カンマ区切り（存在しない場合は自動作成） |
| 備考 | notes | | テキスト |

**重複判定キー:** `(security_id, trade_date, trade_type, quantity, price)`

**プレビュー・個別編集仕様:**
* フロントエンドでのプレビュー確認時に、取り込み対象となる明細行の一覧テーブルが表示されます。
* ユーザーは行ごとに「口座種別」および「付与するタグ」をドロップダウンおよびボタンで個別に編集・選択してから一括登録を行うことができます。

### 6.2 配当CSV

| 列名（日本語） | 列名（英語） | 必須 | 形式・備考 |
|-------------|------------|------|---------|
| 権利確定日 | ex_date | ○ | YYYY-MM-DD |
| 銘柄コード | symbol | ○ | |
| 1株配当 | amount_per_share | ○ | 数値（gt=0） |
| 保有数量 | quantity | ○ | 数値（gt=0） |
| 為替レート | fx_rate | | 数値 |
| 口座種別 | account_type | | 口座名 |
| 受領状態 | is_received | | 受領済/未受領 または true/false |
| 税引後金額（円） | amount_after_tax_jpy | | 指定すると自動税計算をスキップ |
| 税引後金額（現地） | amount_after_tax_local | | 指定すると自動税計算をスキップ |
| 所得税率 | jp_tax_rate | | 小数（例: 0.2042） |
| 外国源泉税率 | us_withholding_rate | | 小数（例: 0.10） |

**重複判定キー:** (security_id, ex_date, account_id) — 重複時はUPSERT

### 6.3 価格CSV

| 列名 | 必須 | 形式 |
|-----|------|------|
| date | ○ | YYYY-MM-DD |
| symbol | ○ | DB登録済みシンボル |
| close_price | ○ | 数値（gt=0） |

重複時はUPSERT（source="csv"で上書き）

---

## 7. 設定キー一覧（PUT /api/settings）

許可キーのみ更新可（それ以外は 400 エラー）:

| キー | 説明 | 値の形式 |
|-----|------|---------|
| jp_dividend_tax_rate | 国内配当税率 | 小数（例: `"0.2042"`） |
| us_withholding_tax_rate | 米国源泉税率 | 小数（例: `"0.10"`） |
