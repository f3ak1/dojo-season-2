"""
IT-SEC-V: 制約・セキュリティ統合テスト
-----------------------------------------
対象:
  Pydantic バリデーション（IT-SEC-V01）
  ページネーション（IT-SEC-V02）
  スクリーニングホワイトリスト制御（IT-SEC-V03）
  フェッチエラー時のセッションロールバック（IT-SEC-V04）
"""

from datetime import date
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.common import Security, Price
from app.tasks.price_fetcher import run_price_fetcher


def test_input_validation(client: TestClient, seed_data):
    """IT-SEC-V01: Pydantic バリデーションによる不正入力ブロック

    検証:
      - 無効な trade_type ("hold") → 422
      - 負の quantity → 422
      - 0 の price → 422
    """
    sec_id = seed_data["securities"]["7203.T"].id
    base = {
        "security_id": sec_id,
        "trade_date": date.today().isoformat(),
        "trade_type": "buy",
        "quantity": 10.0,
        "price": 2000.0,
        "commission": 0,
        "account_id": 1,
    }

    response = client.post("/api/transactions", json={**base, "trade_type": "hold"})
    assert response.status_code == 422

    response = client.post("/api/transactions", json={**base, "quantity": -5.0})
    assert response.status_code == 422

    response = client.post("/api/transactions", json={**base, "price": 0.0})
    assert response.status_code == 422


def test_pagination(client: TestClient, seed_data):
    """IT-SEC-V02: 一覧 API のページネーション（limit/skip）の正確性

    検証:
      - limit=2 で 2 件が返る
      - skip=1&limit=2 の結果が skip=0 の 2 件目から始まる
    """
    response = client.get("/api/securities?limit=2")
    assert response.status_code == 200
    items_page1 = response.json()["items"]
    assert len(items_page1) == 2

    response = client.get("/api/securities?skip=1&limit=2")
    assert response.status_code == 200
    items_page2 = response.json()["items"]
    assert len(items_page2) == 2
    assert items_page2[0]["symbol"] == items_page1[1]["symbol"]



def test_fetcher_error_rollback(db: Session):
    """IT-SEC-V04: バックグラウンドフェッチ一部失敗時のセッションロールバック

    検証:
      - BAD_SEC でエラーが発生してもフェッチ全体はクラッシュしない
      - GOOD_SEC の価格は正常に保存される
      - db.rollback() が呼ばれていること
    """
    sec1 = Security(
        symbol="GOOD_SEC",
        name="Good",
        asset_class="stock",
        exposure="stock",
        market="JP",
        currency="JPY",
        is_active=True,
    )
    sec2 = Security(
        symbol="BAD_SEC",
        name="Bad",
        asset_class="stock",
        exposure="stock",
        market="JP",
        currency="JPY",
        is_active=True,
    )
    db.add_all([sec1, sec2])
    db.commit()
    sec1_id = sec1.id

    import app.tasks.price_fetcher as pf

    original_fetch = pf.fetch_yfinance_history

    def mock_fetch(symbol, start_date, end_date):
        if symbol == "BAD_SEC":
            raise ValueError("API Error")
        return {
            "prices": [(date.today(), Decimal("100.0"))],
            "dividends": [],
            "splits": [],
        }

    pf.fetch_yfinance_history = mock_fetch

    rollback_calls = []
    original_rollback = db.rollback

    def mock_rollback():
        rollback_calls.append(True)

    db.rollback = mock_rollback  # type: ignore[method-assign]

    try:
        run_price_fetcher(db)
        price = db.query(Price).filter(Price.security_id == sec1_id).first()
        assert price is not None
        assert price.close_price == Decimal("100.0")
        assert len(rollback_calls) > 0
    finally:
        pf.fetch_yfinance_history = original_fetch
        db.rollback = original_rollback  # type: ignore[method-assign]
