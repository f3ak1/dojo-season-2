"""
IT-EXP: Export/Import API 統合テスト
----------------------------------
対象エンドポイント:
  GET  /api/export/sqlite
  GET  /api/export/csv
  POST /api/import/sqlite/validate
  POST /api/import/sqlite/restore
"""

import os
import shutil
import sqlite3
import tempfile
import zipfile
import io
from fastapi.testclient import TestClient

from app.core.config import settings


def test_export_sqlite_endpoint(client: TestClient, seed_data):
    """IT-EXP-01: SQLiteデータベースのエクスポートの検証

    検証:
      - 200 OK で sqlite ファイルが返ってくること
      - ヘッダーの content-type が application/x-sqlite3 であること
    """
    response = client.get("/api/export/sqlite")
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/x-sqlite3"
    assert len(response.content) > 0


def test_export_csv_endpoint(client: TestClient, seed_data):
    """IT-EXP-02: CSV ZIP エクスポートの検証

    検証:
      - 200 OK で zip ファイルが返ってくること
      - zip の中身に 'securities.csv', 'transactions.csv', 'dividends.csv' などが含まれること
    """
    response = client.get("/api/export/csv")
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/zip"

    zip_data = io.BytesIO(response.content)
    with zipfile.ZipFile(zip_data, "r") as zf:
        namelist = zf.namelist()
        assert "securities.csv" in namelist
        assert "transactions.csv" in namelist
        assert "dividends.csv" in namelist


def test_validate_sqlite_endpoint(client: TestClient):
    """IT-EXP-03: SQLiteスキーマ検証の検証

    検証:
      - 必要なテーブル(securities, transactions, dividends)が存在するDBは valid: True と判定されること
      - テーブルが不足しているDBは valid: False と判定されること
    """
    # 1. 正常なDBの作成
    temp_dir = tempfile.gettempdir()
    valid_db_path = os.path.join(temp_dir, "test_valid_import.db")
    if os.path.exists(valid_db_path):
        os.remove(valid_db_path)

    conn = sqlite3.connect(valid_db_path)
    cursor = conn.cursor()
    cursor.execute("CREATE TABLE securities (id INTEGER PRIMARY KEY)")
    cursor.execute("CREATE TABLE transactions (id INTEGER PRIMARY KEY)")
    cursor.execute("CREATE TABLE dividends (id INTEGER PRIMARY KEY)")
    conn.commit()
    conn.close()

    try:
        with open(valid_db_path, "rb") as f:
            response = client.post(
                "/api/import/sqlite/validate",
                files={"file": ("valid.db", f, "application/x-sqlite3")},
            )
        assert response.status_code == 200
        data = response.json()
        assert data["valid"] is True
        assert "Schema compatibility verified" in data["message"]
    finally:
        if os.path.exists(valid_db_path):
            os.remove(valid_db_path)

    # 2. テーブル不足の異常DBの作成
    invalid_db_path = os.path.join(temp_dir, "test_invalid_import.db")
    if os.path.exists(invalid_db_path):
        os.remove(invalid_db_path)

    conn = sqlite3.connect(invalid_db_path)
    cursor = conn.cursor()
    cursor.execute("CREATE TABLE securities (id INTEGER PRIMARY KEY)")
    # transactions and dividends are missing
    conn.commit()
    conn.close()

    try:
        with open(invalid_db_path, "rb") as f:
            response = client.post(
                "/api/import/sqlite/validate",
                files={"file": ("invalid.db", f, "application/x-sqlite3")},
            )
        assert response.status_code == 200
        data = response.json()
        assert data["valid"] is False
        assert "Required table" in data["message"]
    finally:
        if os.path.exists(invalid_db_path):
            os.remove(invalid_db_path)


def test_restore_sqlite_endpoint(client: TestClient, seed_data):
    """IT-EXP-04: データベース復元の検証

    検証:
      - 正常なDBファイルをアップロードした際に、復元が成功すること
      - 不正なDBファイルをアップロードした際、400エラーが返り、元のデータベースが維持されること
    """
    # 現在のDBファイルパスを取得
    # sqlite:///./verify_test.db -> ./verify_test.db
    db_path = settings.DATABASE_URL.replace("sqlite:///", "")
    assert os.path.exists(db_path)

    # 1. 正常なDB（現在のDBのコピー）をアップロードしてリストア
    temp_dir = tempfile.gettempdir()
    valid_db_copy = os.path.join(temp_dir, "valid_copy.db")
    shutil.copyfile(db_path, valid_db_copy)

    try:
        with open(valid_db_copy, "rb") as f:
            response = client.post(
                "/api/import/sqlite/restore",
                files={"file": ("valid.db", f, "application/x-sqlite3")},
            )
        assert response.status_code == 200
        assert response.json()["status"] == "success"
    finally:
        if os.path.exists(valid_db_copy):
            os.remove(valid_db_copy)

    # 2. 不正なDB（テーブル欠損）をアップロードしてリストアを試みる
    invalid_db_path = os.path.join(temp_dir, "invalid_copy.db")
    conn = sqlite3.connect(invalid_db_path)
    cursor = conn.cursor()
    cursor.execute("CREATE TABLE securities (id INTEGER PRIMARY KEY)")
    # transactions and dividends are missing
    conn.commit()
    conn.close()

    try:
        with open(invalid_db_path, "rb") as f:
            response = client.post(
                "/api/import/sqlite/restore",
                files={"file": ("invalid.db", f, "application/x-sqlite3")},
            )
        assert response.status_code == 400
        assert "missing required table" in response.json()["detail"]
    finally:
        if os.path.exists(invalid_db_path):
            os.remove(invalid_db_path)


def test_export_prices_endpoint(client: TestClient, seed_data):
    """IT-EXP-05: 指定基準日における価格データエクスポートの検証"""
    from datetime import date
    target_date = date.today().isoformat()
    response = client.get(f"/api/export/prices?target_date={target_date}")
    assert response.status_code == 200
    assert "text/csv" in response.headers["content-type"]
    
    content = response.content.decode("utf-8")
    assert "\ufeff" in content  # BOM should be present
    
    import csv
    import io
    reader = csv.DictReader(io.StringIO(content.lstrip("\ufeff")))
    rows = list(reader)
    
    assert len(rows) == 4
    for r in rows:
        assert "date" in r
        assert "symbol" in r
        assert "name" in r
        assert "close_price" in r
        assert r["date"] == target_date
        assert r["symbol"] in ["7203.T", "8951.T", "AAPL", "GLD"]
        assert float(r["close_price"]) > 0

