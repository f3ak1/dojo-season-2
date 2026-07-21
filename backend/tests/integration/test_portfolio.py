"""
IT-SEC / IT-TRX / IT-PRC / IT-PF / IT-DIV / IT-CA: Portfolio API 統合テスト
-------------------------------------------------------------------------------
対象エンドポイント:
  /api/securities, /api/transactions, /api/prices
  /api/portfolio/holdings, /api/portfolio/summary, /api/portfolio/pnl
  /api/dividends, /api/corporate-actions, /api/tags
"""

import io
from datetime import date, timedelta
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.common import Price
from app.models.portfolio import Transaction, Dividend


# ===========================================================================
# IT-SEC: 銘柄管理
# ===========================================================================


def test_security_create_and_list(client: TestClient):
    """IT-SEC-01: 銘柄登録・一覧取得・重複防止

    検証:
      - POST で登録後、GET 一覧に含まれる
      - 同シンボルの二重登録は 400 が返る
    """
    new_sec = {
        "symbol": "9984.T",
        "name": "ソフトバンクグループ",
        "asset_class": "stock",
        "sub_type": "individual",
        "exposure": "stock",
        "market": "JP",
        "currency": "JPY",
        "is_active": True,
    }
    response = client.post("/api/securities", json=new_sec)
    assert response.status_code == 201, response.text
    assert response.json()["symbol"] == "9984.T"

    response = client.post("/api/securities", json=new_sec)
    assert response.status_code == 400

    symbols = [s["symbol"] for s in client.get("/api/securities").json()["items"]]
    assert "9984.T" in symbols


def test_security_exposure_inference(client: TestClient):
    """IT-SEC-02: sub_type=reit の銘柄は exposure=reit が自動推定される"""
    response = client.post(
        "/api/securities",
        json={
            "symbol": "3281.T",
            "name": "GLP投資法人",
            "asset_class": "reit",
            "sub_type": "reit",
            "market": "JP",
            "currency": "JPY",
            "is_active": True,
        },
    )
    assert response.status_code == 201
    assert response.json()["exposure"] == "reit"


def test_security_logical_delete(client: TestClient, seed_data):
    """IT-SEC-03: 銘柄の論理削除（is_active=False）

    検証:
      - DELETE 後に is_active=True フィルタの一覧から除外される
    """
    sec_id = seed_data["securities"]["7203.T"].id

    response = client.delete(f"/api/securities/{sec_id}")
    assert response.status_code == 200
    assert response.json()["status"] == "success"

    actives = [
        s
        for s in client.get("/api/securities?is_active=true").json()["items"]
        if s["id"] == sec_id
    ]
    assert len(actives) == 0


def test_security_physical_delete_after_logical(client: TestClient, seed_data):
    """IT-SEC-03 (追加): 2 回連続 DELETE で物理削除 → 404 になる"""
    sec_id = seed_data["securities"]["7203.T"].id

    response = client.delete(f"/api/securities/{sec_id}")
    assert response.json()["message"] == "Security soft deleted"

    response = client.delete(f"/api/securities/{sec_id}")
    assert response.json()["message"] == "Security physically deleted"

    assert client.get(f"/api/securities/{sec_id}").status_code == 404


def test_security_initial_fetch(client: TestClient, seed_data):
    """IT-SEC-04: 銘柄の初期データ取得とフェッチステータス確認"""
    sec_id = seed_data["securities"]["7203.T"].id

    response = client.post(f"/api/securities/{sec_id}/fetch")
    assert response.status_code == 200
    assert response.json()["status"] == "success"

    response = client.get(f"/api/securities/{sec_id}/fetch-status")
    assert response.status_code == 200
    assert "status" in response.json()


# ===========================================================================
# IT-TRX: 取引管理
# ===========================================================================


def test_transaction_register_specific(client: TestClient, seed_data):
    """IT-TRX-01: 取引登録（特定口座）

    検証: POST 後に account_id・quantity が正しく保存される
    """
    sec_id = seed_data["securities"]["AAPL"].id
    response = client.post(
        "/api/transactions",
        json={
            "security_id": sec_id,
            "trade_date": str(date.today()),
            "trade_type": "buy",
            "quantity": "10",
            "price": "175.50",
            "commission": "1.50",
            "fx_rate": "150.00",
            "account_id": 1,
        },
    )
    assert response.status_code == 201, response.text
    data = response.json()
    assert data["account_id"] == 1
    assert Decimal(data["quantity"]) == Decimal("10")


def test_transaction_register_nisa(client: TestClient, seed_data):
    """IT-TRX-01 (NISA): NISA 口座での取引登録"""
    sec_id = seed_data["securities"]["AAPL"].id
    response = client.post(
        "/api/transactions",
        json={
            "security_id": sec_id,
            "trade_date": str(date.today()),
            "trade_type": "buy",
            "quantity": "5",
            "price": "175.50",
            "commission": "0",
            "fx_rate": "150.00",
            "account_id": 2,
        },
    )
    assert response.status_code == 201
    assert response.json()["account_id"] == 2


def test_transaction_filter_by_account(client: TestClient, seed_data):
    """IT-TRX-03: 口座別フィルタリング

    検証: account_id=2 で絞り込むと NISA 取引のみが返る
    """
    sec_id = seed_data["securities"]["AAPL"].id
    client.post(
        "/api/transactions",
        json={
            "security_id": sec_id,
            "trade_date": str(date.today()),
            "trade_type": "buy",
            "quantity": "10",
            "price": "175.00",
            "commission": "0",
            "fx_rate": "150.00",
            "account_id": 1,
        },
    )
    client.post(
        "/api/transactions",
        json={
            "security_id": sec_id,
            "trade_date": str(date.today()),
            "trade_type": "buy",
            "quantity": "5",
            "price": "175.00",
            "commission": "0",
            "fx_rate": "150.00",
            "account_id": 2,
        },
    )

    response = client.get("/api/transactions?account_id=2")
    assert response.status_code == 200
    res = response.json()
    assert res["total"] == 1
    assert res["items"][0]["account_id"] == 2


def test_transaction_csv_export(client: TestClient, seed_data):
    """IT-TRX-02: CSV エクスポート

    検証: ?format=csv で Content-Type: text/csv が返り銘柄シンボルが含まれる
    """
    sec_id = seed_data["securities"]["AAPL"].id
    client.post(
        "/api/transactions",
        json={
            "security_id": sec_id,
            "trade_date": str(date.today()),
            "trade_type": "buy",
            "quantity": "10",
            "price": "175.00",
            "commission": "0",
            "fx_rate": "150.00",
            "account_id": 1,
        },
    )

    response = client.get("/api/transactions?format=csv")
    assert response.status_code == 200
    assert response.headers["content-type"] == "text/csv; charset=utf-8"
    assert "AAPL" in response.text


def test_transaction_import_preview_and_confirm(client: TestClient, seed_data):
    """IT-TRX-03/04: CSV インポート プレビュー・確定・タグ自動作成

    検証:
      - 正常行と不正シンボル行が区別される
      - 確定後、取引が登録されタグが自動作成される
    """
    csv_content = (
        "trade_date,symbol,trade_type,quantity,price,commission,currency,fx_rate,account_type,tags,notes\n"
        f"{date.today()},AAPL,buy,10,180.00,0,USD,150.00,specific,US_Stock,Test\n"
        f"{date.today()},INVALID_SYM,buy,5,100.00,0,JPY,1.0,specific,,Invalid\n"
    )
    response = client.post(
        "/api/transactions/import/preview",
        files={"file": ("t.csv", io.BytesIO(csv_content.encode()), "text/csv")},
    )
    assert response.status_code == 200, response.text
    preview = response.json()
    assert len(preview["valid_rows"]) == 1
    assert len(preview["errors"]) == 1
    assert preview["valid_rows"][0]["symbol"] == "AAPL"
    assert "not found" in preview["errors"][0]["message"]

    response = client.post(
        "/api/transactions/import/confirm", json=preview["valid_rows"]
    )
    assert response.status_code == 200
    assert response.json()["status"] == "success"

    txs = client.get("/api/transactions").json()["items"]
    aapl_txs = [
        t for t in txs if t["security_id"] == seed_data["securities"]["AAPL"].id
    ]
    assert len(aapl_txs) > 0
    assert "US_Stock" in [tag["name"] for tag in aapl_txs[0]["tags"]]


def test_transaction_import_japanese_csv(client: TestClient, seed_data):
    """IT-TRX-05: 日本語フォーマット CSV（BOM 付き・日本語ヘッダー）の取込

    検証: 日本語ヘッダーと値が正しくマッピングされ、trade_type・account_type が変換される
    """
    csv_content = (
        "﻿"
        "取引日,銘柄コード,銘柄名,取引種別,口座種別,取引数量,単価,手数料,為替レート,通貨,タグ,備考\n"
        f"{date.today()},AAPL,Apple Inc.,買付,特定,10,180.00,0,150.00,USD,US_Stock,JP Test\n"
        f"{date.today()},7203.T,Toyota,売却,NISA,5,2000.0,100,1.0,JPY,,JP Test 2\n"
    )
    response = client.post(
        "/api/transactions/import/preview",
        files={
            "file": (
                "t_jp.csv",
                io.BytesIO(csv_content.encode("utf-8-sig")),
                "text/csv",
            )
        },
    )
    assert response.status_code == 200, response.text
    preview = response.json()
    assert len(preview["errors"]) == 0
    assert len(preview["valid_rows"]) == 2

    aapl = next(r for r in preview["valid_rows"] if r["symbol"] == "AAPL")
    assert aapl["trade_type"] == "buy"
    assert aapl["account_type"] == "特定口座"

    toyota = next(r for r in preview["valid_rows"] if r["symbol"] == "7203.T")
    assert toyota["trade_type"] == "sell"
    assert toyota["account_type"] == "NISA口座"


# ===========================================================================
# IT-PRC: 価格インポート
# ===========================================================================


def test_price_import_preview_and_confirm(client: TestClient, seed_data):
    """IT-PRC-01/02: 価格 CSV プレビュー・確定

    検証:
      - 既存価格は上書き候補（overwrites）として返る
      - confirm 後、最新価格が更新される
    """
    sec = seed_data["securities"]["AAPL"]
    csv_content = f"date,symbol,close_price\n{date.today()},AAPL,190.50\n"

    response = client.post(
        "/api/prices/import/preview",
        files={"file": ("p.csv", io.BytesIO(csv_content.encode()), "text/csv")},
    )
    assert response.status_code == 200
    preview = response.json()
    assert len(preview["overwrites"]) == 1

    response = client.post("/api/prices/import/confirm", json=preview["overwrites"])
    assert response.status_code == 200
    assert response.json()["status"] == "success"

    response = client.get(f"/api/securities/{sec.id}/overview")
    assert response.status_code == 200
    assert float(response.json()["latest_price"]) == 190.50


# ===========================================================================
# IT-PF: 持ち高・損益
# ===========================================================================


def test_portfolio_holdings_and_pnl(client: TestClient, db: Session, seed_data):
    """IT-PF-01/02: 持ち高計算・加重平均取得単価・評価損益

    検証:
      - 複数 BUY 後の quantity・cost_price_local が正確
      - 一部売却後の残数量が正確
      - PnL エンドポイントが 200 で返る
    """
    sec_jp = seed_data["securities"]["7203.T"]
    sec_us = seed_data["securities"]["AAPL"]

    db.add(
        Transaction(
            security_id=sec_jp.id,
            trade_date=date.today() - timedelta(days=5),
            trade_type="buy",
            quantity=Decimal("100"),
            price=Decimal("2000"),
            commission=Decimal("0"),
            fx_rate=Decimal("1"),
            account_id=1,
        )
    )
    db.add(
        Transaction(
            security_id=sec_jp.id,
            trade_date=date.today() - timedelta(days=2),
            trade_type="buy",
            quantity=Decimal("100"),
            price=Decimal("2200"),
            commission=Decimal("0"),
            fx_rate=Decimal("1"),
            account_id=1,
        )
    )
    db.add(
        Transaction(
            security_id=sec_us.id,
            trade_date=date.today() - timedelta(days=5),
            trade_type="buy",
            quantity=Decimal("10"),
            price=Decimal("150"),
            commission=Decimal("0"),
            fx_rate=Decimal("150"),
            account_id=1,
        )
    )
    db.commit()

    holdings = {h["symbol"]: h for h in client.get("/api/portfolio/holdings").json()}
    assert float(holdings["7203.T"]["quantity"]) == 200.0
    assert float(holdings["7203.T"]["cost_price_local"]) == 2100.0  # (2000+2200)/2
    assert holdings["7203.T"]["sub_type"] == sec_jp.sub_type

    db.add(
        Transaction(
            security_id=sec_jp.id,
            trade_date=date.today() - timedelta(days=1),
            trade_type="sell",
            quantity=Decimal("50"),
            price=Decimal("2500"),
            commission=Decimal("0"),
            fx_rate=Decimal("1"),
            account_id=1,
        )
    )
    db.commit()

    holdings = {h["symbol"]: h for h in client.get("/api/portfolio/holdings").json()}
    assert float(holdings["7203.T"]["quantity"]) == 150.0

    assert client.get("/api/portfolio/summary").status_code == 200
    assert client.get("/api/portfolio/pnl").status_code == 200


def test_portfolio_holdings_tag_filter(client: TestClient, db: Session, seed_data):
    """IT-PF-03: ポートフォリオ絞り込み（タグ指定）

    検証:
      - 特定タグ付きの取引のみを反映した holdings が正確に計算される
      - タグなし（tag_id=-1）の取引のみを反映した holdings が正確に計算される
      - summary や history でもタグ絞り込みパラメータが機能する
    """
    sec = seed_data["securities"]["7203.T"]
    
    # Create tags
    tag_a_id = client.post("/api/tags", json={"name": "TagA"}).json()["id"]
    tag_b_id = client.post("/api/tags", json={"name": "TagB"}).json()["id"]
    
    # Create transaction with TagA
    response = client.post(
        "/api/transactions",
        json={
            "security_id": sec.id,
            "trade_date": (date.today() - timedelta(days=5)).isoformat(),
            "trade_type": "buy",
            "quantity": 100,
            "price": 2000,
            "commission": 0,
            "fx_rate": 1,
            "account_id": 1,
            "tag_ids": [tag_a_id],
        },
    )
    assert response.status_code == 201

    # Create transaction with TagB
    response = client.post(
        "/api/transactions",
        json={
            "security_id": sec.id,
            "trade_date": (date.today() - timedelta(days=3)).isoformat(),
            "trade_type": "buy",
            "quantity": 50,
            "price": 2200,
            "commission": 0,
            "fx_rate": 1,
            "account_id": 1,
            "tag_ids": [tag_b_id],
        },
    )
    assert response.status_code == 201

    # Create transaction without tags
    response = client.post(
        "/api/transactions",
        json={
            "security_id": sec.id,
            "trade_date": (date.today() - timedelta(days=2)).isoformat(),
            "trade_type": "buy",
            "quantity": 25,
            "price": 2400,
            "commission": 0,
            "fx_rate": 1,
            "account_id": 1,
            "tag_ids": [],
        },
    )
    assert response.status_code == 201

    # Get holdings without filter (all transactions)
    holdings_all = {h["symbol"]: h for h in client.get("/api/portfolio/holdings").json()}
    assert float(holdings_all["7203.T"]["quantity"]) == 175.0

    # Get holdings with TagA filter
    holdings_tag_a = {h["symbol"]: h for h in client.get(f"/api/portfolio/holdings?tag_id={tag_a_id}").json()}
    assert float(holdings_tag_a["7203.T"]["quantity"]) == 100.0

    # Get holdings with TagB filter
    holdings_tag_b = {h["symbol"]: h for h in client.get(f"/api/portfolio/holdings?tag_id={tag_b_id}").json()}
    assert float(holdings_tag_b["7203.T"]["quantity"]) == 50.0

    # Get holdings with Untagged filter
    holdings_untagged = {h["symbol"]: h for h in client.get("/api/portfolio/holdings?tag_id=-1").json()}
    assert float(holdings_untagged["7203.T"]["quantity"]) == 25.0

    # Verify summary with TagA
    summary_tag_a = client.get(f"/api/portfolio/summary?tag_id={tag_a_id}").json()
    assert float(summary_tag_a["total_value_jpy"]) > 0

    # Verify history with TagA
    history_tag_a = client.get(f"/api/portfolio/history?days=30&tag_id={tag_a_id}").json()
    assert len(history_tag_a) > 0


def test_portfolio_realized_pnl_endpoint(client: TestClient, db: Session, seed_data):
    """IT-PF-02 (詳細): 実現/未実現 PnL の数値検証

    検証:
      - realized_pnl = 5 * (2100 - 2000) = 500
      - unrealized_pnl = 0（終値 = WAC = 2000）
    """
    sec = seed_data["securities"]["7203.T"]
    db.query(Transaction).filter(Transaction.security_id == sec.id).delete()
    db.commit()

    db.add(
        Transaction(
            security_id=sec.id,
            trade_date=date.today() - timedelta(days=5),
            trade_type="buy",
            quantity=Decimal("10"),
            price=Decimal("2000"),
            commission=Decimal("0"),
            fx_rate=Decimal("1"),
            account_id=1,
        )
    )
    db.add(
        Transaction(
            security_id=sec.id,
            trade_date=date.today() - timedelta(days=2),
            trade_type="sell",
            quantity=Decimal("5"),
            price=Decimal("2100"),
            commission=Decimal("0"),
            fx_rate=Decimal("1"),
            account_id=1,
        )
    )
    db.commit()

    today_price = (
        db.query(Price)
        .filter(Price.security_id == sec.id, Price.price_date == date.today())
        .first()
    )
    if today_price:
        today_price.close_price = Decimal("2000.0")
    else:
        db.add(
            Price(
                security_id=sec.id,
                price_date=date.today(),
                close_price=Decimal("2000.0"),
                source="test",
            )
        )
    db.commit()

    response = client.get("/api/portfolio/pnl")
    assert response.status_code == 200
    res = response.json()
    assert float(res["realized_pnl_jpy"]) == 500.0
    assert float(res["unrealized_pnl_jpy"]) == 0.0
    assert float(res["total_pnl_jpy"]) == 500.0


def test_security_overview_endpoint(client: TestClient, db: Session, seed_data):
    """IT-PF (追加): 銘柄概要エンドポイントに必要フィールドが揃っている"""
    sec = seed_data["securities"]["7203.T"]
    db.add(
        Transaction(
            security_id=sec.id,
            trade_date=date.today() - timedelta(days=2),
            trade_type="buy",
            quantity=Decimal("10"),
            price=Decimal("2000"),
            commission=Decimal("0"),
            fx_rate=Decimal("1"),
            account_id=1,
        )
    )
    db.commit()

    response = client.get(f"/api/securities/{sec.id}/overview")
    assert response.status_code == 200
    res = response.json()
    assert res["security"]["symbol"] == "7203.T"
    assert "latest_price" in res
    assert res["holding"]["quantity"] == 10
    assert len(res["transactions"]) >= 1
    assert "prices" in res
    assert "financials" in res


# ===========================================================================
# IT-DIV: 配当管理
# ===========================================================================


def test_dividend_register_domestic_specific(client: TestClient, seed_data):
    """IT-DIV-01: 国内株・特定口座の配当登録で JP 税率が自動設定される"""
    sec_id = seed_data["securities"]["7203.T"].id
    response = client.post(
        "/api/dividends",
        json={
            "security_id": sec_id,
            "ex_date": str(date.today()),
            "amount_per_share": "50.0",
            "quantity": "100.0",
            "account_id": 1,
            "is_received": False,
        },
    )
    assert response.status_code == 201, response.text
    data = response.json()
    assert float(data["jp_tax_rate"]) == 0.2031
    assert float(data["us_withholding_rate"]) == 0.0


def test_dividend_register_us_specific(client: TestClient, seed_data):
    """IT-DIV-02: 米国株・特定口座の配当登録で US 源泉税率が自動設定される"""
    sec_id = seed_data["securities"]["AAPL"].id
    response = client.post(
        "/api/dividends",
        json={
            "security_id": sec_id,
            "ex_date": str(date.today()),
            "amount_per_share": "0.50",
            "quantity": "10.0",
            "fx_rate": "150.00",
            "account_id": 1,
            "is_received": False,
        },
    )
    assert response.status_code == 201
    data = response.json()
    assert float(data["jp_tax_rate"]) == 0.2031
    assert float(data["us_withholding_rate"]) == 0.10


def test_dividend_register_nisa(client: TestClient, seed_data):
    """IT-DIV-03: NISA 口座の配当登録で全税率が 0 になる"""
    sec_id = seed_data["securities"]["7203.T"].id
    response = client.post(
        "/api/dividends",
        json={
            "security_id": sec_id,
            "ex_date": str(date.today()),
            "amount_per_share": "50.0",
            "quantity": "100.0",
            "account_id": 2,
            "is_received": False,
        },
    )
    assert response.status_code == 201
    data = response.json()
    assert float(data["jp_tax_rate"]) == 0.0
    assert float(data.get("us_withholding_rate") or 0) == 0.0


def test_dividend_received_toggle(client: TestClient, seed_data):
    """IT-DIV-04: 受取確認トグル（is_received の反転）"""
    sec_id = seed_data["securities"]["7203.T"].id
    response = client.post(
        "/api/dividends",
        json={
            "security_id": sec_id,
            "ex_date": str(date.today()),
            "amount_per_share": "50.0",
            "quantity": "100.0",
            "account_id": 1,
            "is_received": False,
        },
    )
    div_id = response.json()["id"]

    response = client.patch(f"/api/dividends/{div_id}/received?is_received=true")
    assert response.status_code == 200
    assert response.json()["is_received"] is True


def test_dividend_summary_received_filter(client: TestClient, seed_data):
    """IT-DIV-05: 受取確認済みのみで集計フィルタが効く"""
    sec_id = seed_data["securities"]["7203.T"].id
    response = client.post(
        "/api/dividends",
        json={
            "security_id": sec_id,
            "ex_date": str(date.today()),
            "amount_per_share": "50.0",
            "quantity": "100.0",
            "account_id": 1,
            "is_received": False,
        },
    )
    div_id = response.json()["id"]
    client.patch(f"/api/dividends/{div_id}/received?is_received=true")

    response = client.get("/api/dividends/summary?is_received=true")
    assert response.status_code == 200
    summary = response.json()
    current_year = str(date.today().year)
    assert summary["annual"][current_year] > 0


def test_dividend_import_japanese_csv(client: TestClient, seed_data):
    """IT-DIV (追加): 日本語フォーマット CSV による配当インポートプレビュー"""
    csv_content = (
        "﻿"
        "受領状態,権利確定日,支払日,銘柄コード,銘柄名,口座種別,1株配当,保有数量,受領額(現地/税後),受領額(JPY/税後),為替レート,通貨,タグ,備考\n"
        f"受領済,{date.today()},{date.today()},AAPL,Apple Inc.,特定,1.5,10,15.0,2250,150.0,USD,US_Stock,Div JP Test\n"
    )
    response = client.post(
        "/api/dividends/import/preview",
        files={
            "file": (
                "d_jp.csv",
                io.BytesIO(csv_content.encode("utf-8-sig")),
                "text/csv",
            )
        },
    )
    assert response.status_code == 200, response.text
    preview = response.json()
    assert len(preview["errors"]) == 0
    assert len(preview["valid_rows"]) == 1
    assert preview["valid_rows"][0]["is_received"] is True
    assert preview["valid_rows"][0]["account_type"] == "特定口座"


def test_dividend_import_override_tax(client: TestClient, seed_data):
    """IT-DIV (追加): 税額明示 CSV インポートで自動計算が上書きされる"""
    csv_content = (
        "﻿"
        "権利確定日,銘柄コード,口座種別,1株配当,保有数量,受領状態,税引後額（現地）,税引後額（JPY）,所得税率,外国源泉税率\n"
        f"{date.today()},AAPL,特定,1.00,10,受領済,8.50,1275.00,0.15,0.10\n"
    )
    response = client.post(
        "/api/dividends/import/preview",
        files={"file": ("test_divs.csv", csv_content, "text/csv")},
    )
    assert response.status_code == 200
    preview = response.json()
    assert len(preview["valid_rows"]) == 1
    assert preview["valid_rows"][0]["amount_after_tax_local"] == 8.50

    confirm_resp = client.post(
        "/api/dividends/import/confirm", json=preview["valid_rows"]
    )
    assert confirm_resp.status_code == 200
    assert confirm_resp.json()["imported_count"] == 1


# ===========================================================================
# IT-CA: コーポレートアクション
# ===========================================================================


def test_corporate_action_split(client: TestClient, db: Session, seed_data):
    """IT-CA-01: 株式分割（2:1）承認

    検証:
      - 承認後: quantity×2、price÷2、dividend.amount_per_share÷2
      - action_date 以前の Price も ÷2 調整される
    """
    sec = seed_data["securities"]["7203.T"]
    tx = Transaction(
        security_id=sec.id,
        trade_date=date.today() - timedelta(days=1),
        trade_type="buy",
        quantity=Decimal("100"),
        price=Decimal("2000"),
        commission=Decimal("0"),
        fx_rate=Decimal("1"),
        account_id=1,
    )
    div = Dividend(
        security_id=sec.id,
        ex_date=date.today() - timedelta(days=1),
        payment_date=date.today(),
        amount_per_share=Decimal("10.0"),
        quantity=Decimal("100"),
        jp_tax_rate=Decimal("0.2031"),
        amount_after_tax_local=Decimal("796.85"),
        amount_after_tax_jpy=Decimal("796.85"),
        is_received=False,
        account_id=1,
    )
    db.add_all([tx, div])
    db.commit()

    response = client.post(
        "/api/corporate-actions",
        json={
            "security_id": sec.id,
            "action_date": str(date.today()),
            "action_type": "split",
            "ratio": "2.0",
            "status": "pending",
        },
    )
    assert response.status_code == 201, response.text
    ca_id = response.json()["id"]

    response = client.patch(f"/api/corporate-actions/{ca_id}/apply")
    assert response.status_code == 200
    assert response.json()["status"] == "applied"

    db.refresh(tx)
    db.refresh(div)
    assert tx.quantity == Decimal("200")
    assert tx.price == Decimal("1000")
    assert div.amount_per_share == Decimal("5")
    assert div.quantity == Decimal("200")

    p_yesterday = (
        db.query(Price)
        .filter(
            Price.security_id == sec.id,
            Price.price_date == date.today() - timedelta(days=1),
        )
        .first()
    )
    assert p_yesterday is not None
    assert p_yesterday.close_price == Decimal("1000.5")  # 2001 / 2


def test_corporate_action_reverse_split(client: TestClient, db: Session, seed_data):
    """IT-CA-02: 逆株式分割（10:1）承認

    検証:
      - quantity÷10、price×10、dividend.amount_per_share×10
      - action_date 以前の Price も ×10 調整される
    """
    sec = seed_data["securities"]["7203.T"]
    tx = Transaction(
        security_id=sec.id,
        trade_date=date.today() - timedelta(days=1),
        trade_type="buy",
        quantity=Decimal("100"),
        price=Decimal("2000"),
        commission=Decimal("0"),
        fx_rate=Decimal("1"),
        account_id=1,
    )
    div = Dividend(
        security_id=sec.id,
        ex_date=date.today() - timedelta(days=1),
        payment_date=date.today(),
        amount_per_share=Decimal("10.0"),
        quantity=Decimal("100"),
        jp_tax_rate=Decimal("0.2031"),
        amount_after_tax_local=Decimal("796.85"),
        amount_after_tax_jpy=Decimal("796.85"),
        is_received=False,
        account_id=1,
    )
    db.add_all([tx, div])
    db.commit()

    response = client.post(
        "/api/corporate-actions",
        json={
            "security_id": sec.id,
            "action_date": str(date.today()),
            "action_type": "reverse_split",
            "ratio": "10.0",
            "status": "pending",
        },
    )
    ca_id = response.json()["id"]

    response = client.patch(f"/api/corporate-actions/{ca_id}/apply")
    assert response.status_code == 200
    assert response.json()["status"] == "applied"

    db.refresh(tx)
    db.refresh(div)
    assert tx.quantity == Decimal("10")
    assert tx.price == Decimal("20000")
    assert div.quantity == Decimal("10")
    assert div.amount_per_share == Decimal("100")

    p_yesterday = (
        db.query(Price)
        .filter(
            Price.security_id == sec.id,
            Price.price_date == date.today() - timedelta(days=1),
        )
        .first()
    )
    assert p_yesterday is not None
    assert p_yesterday.close_price == Decimal("20010")  # 2001 * 10


def test_corporate_action_cancel_and_duplicate_prevention(
    client: TestClient, seed_data
):
    """IT-CA-03/04: 却下と重複登録防止

    検証:
      - 同銘柄・同日付の重複登録は 400
      - 未適用アクションは cancel で status=cancelled になる
    """
    sec = seed_data["securities"]["7203.T"]
    ca_data = {
        "security_id": sec.id,
        "action_date": str(date.today()),
        "action_type": "split",
        "ratio": "2.0",
        "status": "pending",
    }
    response = client.post("/api/corporate-actions", json=ca_data)
    assert response.status_code == 201, response.text

    # IT-CA-04: 重複防止
    response = client.post("/api/corporate-actions", json=ca_data)
    assert response.status_code == 400

    # IT-CA-03: 別日付で新規作成して却下
    ca_data["action_date"] = str(date.today() + timedelta(days=1))
    response = client.post("/api/corporate-actions", json=ca_data)
    new_ca_id = response.json()["id"]

    response = client.patch(f"/api/corporate-actions/{new_ca_id}/cancel")
    assert response.status_code == 200
    assert response.json()["status"] == "cancelled"


# ===========================================================================
# タグ・フィルタ（追加）
# ===========================================================================


def test_tag_filter_untagged(client: TestClient, seed_data):
    """タグなし取引・配当を tag_id=-1 で絞り込めることを確認"""
    tag_resp = client.post("/api/tags", json={"name": "test_tag_filter"})
    assert tag_resp.status_code == 201
    tag_id = tag_resp.json()["id"]
    sec_id = seed_data["securities"]["AAPL"].id

    client.post(
        "/api/transactions",
        json={
            "security_id": sec_id,
            "trade_date": str(date.today()),
            "trade_type": "buy",
            "quantity": "10",
            "price": "175.00",
            "commission": "0",
            "fx_rate": "150.00",
            "account_id": 1,
            "tag_ids": [tag_id],
        },
    )
    client.post(
        "/api/transactions",
        json={
            "security_id": sec_id,
            "trade_date": str(date.today()),
            "trade_type": "buy",
            "quantity": "5",
            "price": "175.00",
            "commission": "0",
            "fx_rate": "150.00",
            "account_id": 1,
            "tag_ids": [],
        },
    )

    resp = client.get("/api/transactions?tag_id=-1")
    assert resp.status_code == 200
    for tx in resp.json()["items"]:
        assert len(tx["tags"]) == 0


# ===========================================================================
# 新規バリデーション・ロギング（追加分）
# ===========================================================================


def test_import_empty_account_type(client: TestClient):
    """④: 口座名/口座種別が指定されていない CSV 行のインポート時にエラーになることを検証"""
    csv_content = (
        "trade_date,symbol,trade_type,quantity,price,commission,currency,fx_rate,account_type,tags,notes\n"
        f"{date.today()},AAPL,buy,10,180.00,0,USD,150.00,,US_Stock,Test\n"
    )
    response = client.post(
        "/api/transactions/import/preview",
        files={"file": ("t.csv", io.BytesIO(csv_content.encode()), "text/csv")},
    )
    assert response.status_code == 200
    preview = response.json()
    assert len(preview["errors"]) == 1
    assert "口座名/口座種別が指定されていません" in preview["errors"][0]["message"]

    div_csv_content = (
        "﻿"
        "受領状態,権利確定日,支払日,銘柄コード,銘柄名,口座種別,1株配当,保有数量,受領額(現地/税後),受領額(JPY/税後),為替レート,通貨,タグ,備考\n"
        f"受領済,{date.today()},{date.today()},AAPL,Apple Inc.,,1.5,10,15.0,2250,150.0,USD,US_Stock,Div JP Test\n"
    )
    response = client.post(
        "/api/dividends/import/preview",
        files={
            "file": (
                "d.csv",
                io.BytesIO(div_csv_content.encode("utf-8-sig")),
                "text/csv",
            )
        },
    )
    assert response.status_code == 200
    preview = response.json()
    assert len(preview["errors"]) == 1
    assert "口座名/口座種別が指定されていません" in preview["errors"][0]["message"]


def test_background_fetch_prices_logging(caplog):
    """⑤: バックグラウンドの価格取得処理での例外発生時に、エラーログが正しく記録されることを検証"""
    import logging
    from unittest.mock import patch
    import app.api.portfolio as port_api

    with patch(
        "app.api.portfolio.run_price_fetcher",
        side_effect=Exception("Simulated Fetch Failure"),
    ):
        with caplog.at_level(logging.ERROR):
            port_api.background_fetch_security_prices(999, force=True)
            assert any(
                "Failed to fetch security prices" in record.message
                for record in caplog.records
            )
            assert any(
                "Simulated Fetch Failure" in record.message
                or (
                    record.exc_info
                    and "Simulated Fetch Failure" in str(record.exc_info[1])
                )
                for record in caplog.records
            )

        caplog.clear()
        with caplog.at_level(logging.ERROR):
            port_api.background_fetch_all_prices(force=True)
            assert any(
                "Failed to fetch all security prices" in record.message
                for record in caplog.records
            )


def test_fetch_rates_endpoint(client: TestClient):
    """POST /api/rates/fetch が正常に 200 を返すことを検証"""
    from unittest.mock import patch

    with patch(
        "app.api.portfolio.securities.run_exchange_rate_fetcher",
        return_value={"status": "success", "added": 1, "updated": 0},
    ):
        res = client.post("/api/rates/fetch")
        assert res.status_code == 200
        data = res.json()
        assert data["status"] == "success"
        assert "為替レート" in data["message"]


def test_fetch_indices_endpoint(client: TestClient):
    """POST /api/indices/fetch が正常に 200 を返すことを検証"""
    from unittest.mock import patch

    with patch(
        "app.api.portfolio.securities.run_index_fetcher",
        return_value={"status": "success", "added": 4, "updated": 0},
    ):
        res = client.post("/api/indices/fetch")
        assert res.status_code == 200
        data = res.json()
        assert data["status"] == "success"
        assert "主要指標" in data["message"]


def test_fetch_financials_endpoint(client: TestClient):
    """POST /api/research/financials/fetch が正常に 200 を返すことを検証"""
    from unittest.mock import patch

    with patch(
        "app.api.portfolio.securities.run_financial_data_fetch",
        return_value={"status": "success", "message": "Updated", "count": 2},
    ):
        res = client.post("/api/research/financials/fetch?security_id=1")
        assert res.status_code == 200
        data = res.json()
        assert data["status"] == "success"
        assert "財務データ" in data["message"]


