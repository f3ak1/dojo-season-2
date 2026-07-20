"""
IT-ACC: Accounts API 統合テスト
----------------------------------
対象エンドポイント:
  GET    /api/accounts
  POST   /api/accounts
  PUT    /api/accounts/{id}
  DELETE /api/accounts/{id}
"""

from datetime import date
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
from app.models.portfolio import Account, Transaction, Dividend


def test_list_accounts(client: TestClient, seed_data):
    """IT-ACC-01: 口座一覧取得の検証

    検証:
      - seed_dataで作成された特定口座、NISA口座、一般口座が取得できる
      - 名前順にソートされていること
    """
    response = client.get("/api/accounts")
    assert response.status_code == 200
    accounts = response.json()
    assert len(accounts) >= 3

    names = [a["name"] for a in accounts]
    assert "一般口座" in names
    assert "特定口座" in names
    assert "NISA口座" in names

    # Sort order by name
    sorted_names = sorted(names)
    assert names == sorted_names


def test_create_account(client: TestClient, db: Session):
    """IT-ACC-02: 新規口座登録と重複登録時のエラーハンドリング検証

    検証:
      - 正常に新規口座が追加でき、ステータス201が返る
      - 同名の口座を登録しようとすると400エラーが返る
    """
    new_acc = {
        "name": "テスト用口座A",
        "is_nisa": False,
        "brokerage": "SBI証券",
        "account_number": "123-456789",
        "notes": "テスト用メモ",
    }
    response = client.post("/api/accounts", json=new_acc)
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "テスト用口座A"
    assert data["is_nisa"] is False
    assert data["brokerage"] == "SBI証券"

    # Duplicate name check
    response = client.post("/api/accounts", json=new_acc)
    assert response.status_code == 400
    assert "既に存在します" in response.json()["detail"]


def test_update_account(client: TestClient, db: Session, seed_data):
    """IT-ACC-03: 口座情報更新、重複名の拒否、および対象口座不存在時の挙動の検証

    検証:
      - 正常な口座更新ができる
      - 他の既存口座名と重複する名前への変更要求時に400を返却する
      - 存在しない口座ID指定時に404を返却する
    """
    # 正常更新
    update_data = {
        "name": "特定口座(変更)",
        "is_nisa": False,
        "brokerage": "楽天証券",
        "notes": "更新メモ",
    }
    response = client.put("/api/accounts/1", json=update_data)
    assert response.status_code == 200
    data = response.json()
    assert data["name"] == "特定口座(変更)"
    assert data["brokerage"] == "楽天証券"
    assert data["notes"] == "更新メモ"

    # 重複名チェック (既に存在する "NISA口座" (ID=2) に名前を変更しようとする)
    response = client.put("/api/accounts/1", json={"name": "NISA口座"})
    assert response.status_code == 400
    assert "既に存在します" in response.json()["detail"]

    # 存在しないID
    response = client.put("/api/accounts/999", json={"name": "謎口座"})
    assert response.status_code == 404
    assert "見つかりません" in response.json()["detail"]


def test_delete_account(client: TestClient, db: Session, seed_data):
    """IT-ACC-04: 口座の削除、および取引/配当データに紐付いている場合の削除制限検証

    検証:
      - 紐付きがない口座は正常に削除できる
      - 取引と紐付いた口座の削除要求時に400エラーが返ること
      - 配当と紐付いた口座の削除要求時に400エラーが返ること
      - 存在しない口座ID指定時に404を返却する
    """
    # 1. 紐付きがない新規口座の作成と削除
    new_acc = Account(name="空口座", is_nisa=False)
    db.add(new_acc)
    db.commit()
    acc_id = new_acc.id

    response = client.delete(f"/api/accounts/{acc_id}")
    assert response.status_code == 200
    assert response.json()["status"] == "success"

    # 2. 存在しないIDの削除
    response = client.delete("/api/accounts/999")
    assert response.status_code == 404

    # 3. 取引と紐付いている口座の削除制限
    # 特定口座(id=1)に紐付く取引を登録
    sec_id = seed_data["securities"]["AAPL"].id
    tx = Transaction(
        security_id=sec_id,
        trade_date=date.today(),
        trade_type="buy",
        quantity=10,
        price=175.0,
        commission=0,
        fx_rate=150.0,
        account_id=1,
    )
    db.add(tx)
    db.commit()

    response = client.delete("/api/accounts/1")
    assert response.status_code == 400
    assert "紐付けられているため削除できません" in response.json()["detail"]

    # 取引を削除
    db.delete(tx)
    db.commit()

    # 4. 配当と紐付いている口座の削除制限
    # NISA口座(id=2)に紐付く配当を登録
    from decimal import Decimal

    div = Dividend(
        security_id=sec_id,
        ex_date=date.today(),
        payment_date=date.today(),
        amount_per_share=Decimal("1.5"),
        quantity=Decimal("10"),
        amount_after_tax_local=Decimal("15.0"),
        amount_after_tax_jpy=Decimal("15.0"),
        is_received=True,
        account_id=2,
    )
    db.add(div)
    db.commit()

    response = client.delete("/api/accounts/2")
    assert response.status_code == 400
    assert "紐付けられているため削除できません" in response.json()["detail"]
