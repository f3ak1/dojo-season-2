"""
UT-RST: DB リストア堅牢化テスト
----------------------------------
対象: /api/import/sqlite/restore エンドポイント
前提: conftest.py の init_test_db_file により ./verify_test.db が存在する
"""

import os
import shutil
import sqlite3
import tempfile

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import settings


def test_restore_rejects_invalid_schema(client: TestClient, tmp_path):
    """UT-RST-01: 必須テーブル欠落の DB ファイルを拒否して本番 DB を保護

    検証:
      - 不正 DB（transactions/dividends テーブルなし）を upload すると 400 が返る
      - 一時ファイル temp_restore.db が残らない
    """
    invalid_db = tmp_path / "invalid.db"
    conn = sqlite3.connect(str(invalid_db))
    conn.execute("CREATE TABLE securities (id INTEGER PRIMARY KEY, symbol TEXT)")
    conn.commit()
    conn.close()

    with open(invalid_db, "rb") as f:
        response = client.post(
            "/api/import/sqlite/restore",
            files={"file": ("invalid.db", f, "application/x-sqlite3")},
        )

    assert response.status_code == 400
    assert "missing required table" in response.text
    assert not os.path.exists("temp_restore.db")


def test_restore_rollback_on_failure(client: TestClient, db: Session, mocker, tmp_path):
    """UT-RST-02: ファイルコピー失敗時に本番 DB が自動ロールバックされる

    検証:
      - 途中で IOError が発生した場合に 500 が返る
      - 本番 DB の内容が restore 前の状態に戻っている（NEW.T は存在しない）
    """
    db_path = settings.DATABASE_URL.replace("sqlite:///", "")
    assert os.path.exists(db_path)

    # restore 前のシンボル一覧を記録
    with sqlite3.connect(db_path) as conn:
        initial_symbols = [
            r[0] for r in conn.execute("SELECT symbol FROM securities").fetchall()
        ]

    # アップロード用の有効 DB を作成
    new_db = tmp_path / "new_valid.db"
    with sqlite3.connect(str(new_db)) as conn:
        conn.execute("CREATE TABLE securities (id INTEGER PRIMARY KEY, symbol TEXT)")
        conn.execute("CREATE TABLE transactions (id INTEGER PRIMARY KEY)")
        conn.execute("CREATE TABLE dividends (id INTEGER PRIMARY KEY)")
        conn.execute("INSERT INTO securities (symbol) VALUES ('NEW.T')")
        conn.commit()

    # 本番 DB へのコピー時だけ IOError を発生させる
    original_copyfile = shutil.copyfile
    temp_dir = tempfile.gettempdir()

    def mock_copyfile(src, dst, *args, **kwargs):
        if str(src).startswith(temp_dir) and str(dst) == str(db_path):
            raise IOError("Simulated disk failure")
        return original_copyfile(src, dst, *args, **kwargs)

    mocker.patch("shutil.copyfile", side_effect=mock_copyfile)

    with open(new_db, "rb") as f:
        response = client.post(
            "/api/import/sqlite/restore",
            files={"file": ("new_valid.db", f, "application/x-sqlite3")},
        )

    assert response.status_code == 500
    assert "Failed to restore database" in response.text
    assert "Database rolled back" in response.text

    # ロールバック検証
    with sqlite3.connect(db_path) as conn:
        symbols = [
            r[0] for r in conn.execute("SELECT symbol FROM securities").fetchall()
        ]
    assert symbols == initial_symbols
    assert "NEW.T" not in symbols
    assert not os.path.exists("temp_restore.db")
