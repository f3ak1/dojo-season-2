import io
import os
import shutil
import zipfile
import sqlite3
import csv
import tempfile
from datetime import datetime, date
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy.orm import Session
from sqlalchemy import select, MetaData, func

from app.models.common import Security, Price
from app.core.database import get_db, engine
from app.core.config import settings
from app.core.auth import verify_api_key

router = APIRouter(prefix="/api", dependencies=[Depends(verify_api_key)])


# Determine if the current database is SQLite
def check_sqlite_enabled():
    if not settings.DATABASE_URL.startswith("sqlite"):
        raise HTTPException(
            status_code=400,
            detail="SQLite import/export tools are only supported in SQLite local database environments.",
        )


def get_sqlite_file_path() -> str:
    # sqlite:///./app.db -> ./app.db
    # sqlite:///C:\path\to\app.db -> C:\path\to\app.db
    # sqlite:///app.db -> app.db
    url = settings.DATABASE_URL
    if url.startswith("sqlite:///"):
        path = url.replace("sqlite:///", "")
        # Remove absolute path slash if it's on unix/WSL
        return path
    raise HTTPException(
        status_code=500, detail="Database URL is not a standard SQLite URL format."
    )


@router.get("/export/sqlite")
def export_sqlite():
    check_sqlite_enabled()
    db_path = get_sqlite_file_path()
    if not os.path.exists(db_path):
        raise HTTPException(status_code=404, detail="SQLite database file not found.")

    # Use SQLite .backup() to safely snapshot the running DB without lock issue (M-05)
    temp_dir = tempfile.gettempdir()
    filename = f"asset_navigator_{date.today().strftime('%Y-%m-%d')}.sqlite"
    backup_path = os.path.join(temp_dir, filename)

    try:
        src = sqlite3.connect(db_path)
        dst = sqlite3.connect(backup_path)
        with src, dst:
            src.backup(dst)
        src.close()
        dst.close()
    except Exception as e:
        raise HTTPException(
            status_code=500, detail=f"Failed to create database snapshot: {str(e)}"
        )

    return FileResponse(
        path=backup_path, filename=filename, media_type="application/x-sqlite3"
    )


@router.get("/export/csv")
def export_csv_zip(db: Session = Depends(get_db)):
    # Get all tables
    table_names = [
        "securities",
        "prices",
        "exchange_rates",
        "market_indices",
        "app_settings",
        "transactions",
        "dividends",
        "corporate_actions",
        "tags",
        "transaction_tags",
        "dividend_tags",
        "user_profiles",
        "target_allocations",
        "investment_plans",
        "review_logs",
        "macro_indicators",
        "macro_snapshots",
        "themes",
        "theme_securities",
        "financial_data",
        "screening_templates",
        "investment_decisions",
        "decision_transactions",
        "allocation_snapshots",
        "rebalance_orders",
    ]

    metadata = MetaData()
    metadata.reflect(bind=db.get_bind())

    zip_buffer = io.BytesIO()
    with zipfile.ZipFile(zip_buffer, "a", zipfile.ZIP_DEFLATED, False) as zip_file:
        for t_name in table_names:
            try:
                if t_name not in metadata.tables:
                    continue
                table = metadata.tables[t_name]
                # Query all data from this table
                result = db.execute(select(table))
                columns = result.keys()
                rows = result.fetchall()

                csv_buffer = io.StringIO()
                csv_buffer.write("\ufeff")  # BOM for UTF-8 in Excel
                writer = csv.writer(csv_buffer)
                writer.writerow(columns)
                for r in rows:
                    writer.writerow(list(r))

                zip_file.writestr(f"{t_name}.csv", csv_buffer.getvalue())
            except Exception:
                # Table might not exist or be empty
                continue

    zip_buffer.seek(0)
    filename = f"asset_navigator_{date.today().strftime('%Y-%m-%d')}.zip"
    headers = {"Content-Disposition": f'attachment; filename="{filename}"'}
    return StreamingResponse(zip_buffer, media_type="application/zip", headers=headers)


MAX_SQLITE_SIZE = 50 * 1024 * 1024  # 50MB


@router.post("/import/sqlite/validate")
def validate_sqlite(file: UploadFile = File(...)):
    check_sqlite_enabled()
    if file.size is not None:
        if file.size > MAX_SQLITE_SIZE:
            raise HTTPException(
                status_code=413, detail="Uploaded file exceeds 50MB limit."
            )
    else:
        file.file.seek(0, 2)
        size = file.file.tell()
        file.file.seek(0)
        if size > MAX_SQLITE_SIZE:
            raise HTTPException(
                status_code=413, detail="Uploaded file exceeds 50MB limit."
            )

    # Save uploaded file temporarily to a byte buffer and read it as a sqlite database
    temp_fd, temp_path = tempfile.mkstemp(suffix=".db")
    try:
        with os.fdopen(temp_fd, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        # Try to connect and verify key tables
        conn = sqlite3.connect(temp_path)
        cursor = conn.cursor()

        # Check tables exist
        required_tables = ["securities", "transactions", "dividends"]
        for table in required_tables:
            cursor.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name=?", (table,)
            )
            if not cursor.fetchone():
                conn.close()
                return {
                    "valid": False,
                    "message": f"Required table '{table}' is missing.",
                }

        conn.close()
        return {"valid": True, "message": "Schema compatibility verified successfully."}
    except Exception as e:
        return {
            "valid": False,
            "message": f"Failed to validate database schema: {str(e)}",
        }
    finally:
        if os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except Exception:
                pass


@router.post("/import/sqlite/restore")
def restore_sqlite(file: UploadFile = File(...)):
    check_sqlite_enabled()
    if file.size is not None:
        if file.size > MAX_SQLITE_SIZE:
            raise HTTPException(
                status_code=413, detail="Uploaded file exceeds 50MB limit."
            )
    else:
        file.file.seek(0, 2)
        size = file.file.tell()
        file.file.seek(0)
        if size > MAX_SQLITE_SIZE:
            raise HTTPException(
                status_code=413, detail="Uploaded file exceeds 50MB limit."
            )
    db_path = get_sqlite_file_path()

    temp_fd, temp_path = tempfile.mkstemp(suffix=".db")
    try:
        with os.fdopen(temp_fd, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        conn = sqlite3.connect(temp_path)
        cursor = conn.cursor()

        # Validate critical tables
        required_tables = ["securities", "transactions", "dividends"]
        for table in required_tables:
            cursor.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name=?", (table,)
            )
            if not cursor.fetchone():
                conn.close()
                raise HTTPException(
                    status_code=400,
                    detail=f"Uploaded file is missing required table '{table}'.",
                )
        conn.close()
    except HTTPException:
        if os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except Exception:
                pass
        raise
    except Exception as e:
        if os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except Exception:
                pass
        raise HTTPException(status_code=400, detail=f"Validation failed: {str(e)}")

    # Backup existing
    backup_path = None
    if os.path.exists(db_path):
        backup_path = f"{db_path}.backup_{datetime.now().strftime('%Y%m%d_%H%M%S')}"
        try:
            shutil.copyfile(db_path, backup_path)
        except Exception as e:
            if os.path.exists(temp_path):
                try:
                    os.remove(temp_path)
                except Exception:
                    pass
            raise HTTPException(
                status_code=500, detail=f"Failed to create database backup: {str(e)}"
            )

    # Execute WAL checkpoint to safely flush changes and clean WAL file before copying (M-06)
    try:
        conn = sqlite3.connect(db_path)
        conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        conn.close()
    except Exception:
        # Ignore errors if checkpoint fails because db is locked or doesn't exist
        pass

    # Close engine connections to unlock the file
    engine.dispose()

    # Overwrite database file
    try:
        shutil.copyfile(temp_path, db_path)
        # Flush connection cache on new engine initialization
        engine.dispose()
        return {
            "status": "success",
            "message": "Database restored successfully. Connections reset.",
        }
    except Exception as e:
        rollback_msg = ""
        if backup_path and os.path.exists(backup_path):
            try:
                shutil.copyfile(backup_path, db_path)
                rollback_msg = "Database rolled back to previous backup successfully."
            except Exception as rollback_err:
                rollback_msg = (
                    f"Rollback failed: {str(rollback_err)}. DATABASE MAY BE CORRUPTED."
                )
        else:
            rollback_msg = "No backup found to rollback."

        raise HTTPException(
            status_code=500,
            detail=f"Failed to restore database: {str(e)}. {rollback_msg}",
        )
    finally:
        if os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except Exception:
                pass


@router.get("/export/prices")
def export_prices(target_date: date, db: Session = Depends(get_db)):
    # Fetch all securities
    securities = db.query(Security).all()
    if not securities:
        csv_buffer = io.StringIO()
        csv_buffer.write("\ufeff")
        writer = csv.writer(csv_buffer)
        writer.writerow(["date", "symbol", "name", "close_price"])
        
        csv_buffer.seek(0)
        filename = f"prices_{target_date.strftime('%Y-%m-%d')}.csv"
        headers = {"Content-Disposition": f'attachment; filename="{filename}"'}
        return StreamingResponse(
            io.BytesIO(csv_buffer.getvalue().encode("utf-8")),
            media_type="text/csv",
            headers=headers,
        )

    sec_ids = [s.id for s in securities]

    # Get latest prices on or before target_date
    subq = (
        select(Price.security_id, func.max(Price.price_date).label("max_date"))
        .filter(Price.security_id.in_(sec_ids), Price.price_date <= target_date)
        .group_by(Price.security_id)
        .subquery()
    )
    latest_prices = (
        db.query(Price)
        .join(
            subq,
            (Price.security_id == subq.c.security_id) &
            (Price.price_date == subq.c.max_date)
        )
        .all()
    )

    prices_map = {p.security_id: p for p in latest_prices}

    # Generate CSV content
    csv_buffer = io.StringIO()
    csv_buffer.write("\ufeff")  # BOM for UTF-8 in Excel
    writer = csv.writer(csv_buffer)
    writer.writerow(["date", "symbol", "name", "close_price"])

    for sec in securities:
        price_rec = prices_map.get(sec.id)
        close_price = price_rec.close_price if price_rec else ""
        writer.writerow([target_date.isoformat(), sec.symbol, sec.name, close_price])

    csv_buffer.seek(0)
    filename = f"prices_{target_date.strftime('%Y-%m-%d')}.csv"
    headers = {"Content-Disposition": f'attachment; filename="{filename}"'}
    return StreamingResponse(
        io.BytesIO(csv_buffer.getvalue().encode("utf-8")),
        media_type="text/csv",
        headers=headers,
    )

