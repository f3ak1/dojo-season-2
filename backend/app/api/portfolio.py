import csv
import io
import logging
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Optional, List, Dict
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    UploadFile,
    File,
    BackgroundTasks,
)
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import select

from app.core.database import get_db, SessionLocal
from app.models.common import Security, Price, ExchangeRate, AppSetting, MarketIndex
from app.models.portfolio import Transaction, Dividend, CorporateAction, Tag, Account
from app.models.bridge import RebalanceOrder, DecisionTransaction
from app.models.research import InvestmentDecision
from app.schemas.portfolio import (
    SecurityCreate,
    SecurityUpdate,
    SecurityOut,
    SecurityPageOut,
    TransactionCreate,
    TransactionUpdate,
    TransactionOut,
    TransactionPageOut,
    DividendCreate,
    DividendUpdate,
    DividendOut,
    DividendPageOut,
    CorporateActionCreate,
    CorporateActionOut,
    CorporateActionPageOut,
    TagCreate,
    TagOut,
    AppSettingOut,
    TransactionImportConfirmRow,
    PriceImportConfirmRow,
    DividendImportConfirmRow,
    ExchangeRateOut,
)

from app.services.portfolio_service import (
    get_holdings_estimation,
    calculate_dividend_tax,
    apply_corporate_action,
    calculate_portfolio_history_optimized,
    calculate_realized_pnl,
    get_security_overview_details,
)
from app.tasks.price_fetcher import run_price_fetcher
from app.utils.helpers import map_account_name_to_id
from app.utils.csv_export import generate_csv_response

MAX_CSV_SIZE = 10 * 1024 * 1024  # 10MB

router = APIRouter(prefix="/api")

logger = logging.getLogger(__name__)

TX_HEADER_MAP = {
    "取引日": "trade_date",
    "trade_date": "trade_date",
    "約定日": "trade_date",
    "国内約定日": "trade_date",
    "銘柄コード": "symbol",
    "symbol": "symbol",
    "銘柄（コード）": "symbol",
    "銘柄": "symbol_name",
    "銘柄名": "symbol_name",
    "取引種別": "trade_type",
    "trade_type": "trade_type",
    "取引区分": "trade_type",
    "取引": "trade_type",
    "口座種別": "account_type",
    "account_type": "account_type",
    "預り": "account_type",
    "預り区分": "account_type",
    "取引数量": "quantity",
    "quantity": "quantity",
    "数量": "quantity",
    "約定数量": "quantity",
    "単価": "price",
    "price": "price",
    "約定単価": "price",
    "手数料": "commission",
    "commission": "commission",
    "手数料/諸経費": "commission",
    "手数料/諸経費等": "commission",
    "為替レート": "fx_rate",
    "fx_rate": "fx_rate",
    "通貨": "currency",
    "currency": "currency",
    "決済通貨": "currency",
    "タグ": "tags",
    "tags": "tags",
    "備考": "notes",
    "notes": "notes",
}

DIV_HEADER_MAP = {
    "受領状態": "is_received",
    "is_received": "is_received",
    "権利確定日": "ex_date",
    "ex_date": "ex_date",
    "支払日": "payment_date",
    "payment_date": "payment_date",
    "銘柄コード": "symbol",
    "symbol": "symbol",
    "口座種別": "account_type",
    "account_type": "account_type",
    "1株配当": "amount_per_share",
    "amount_per_share": "amount_per_share",
    "保有数量": "quantity",
    "quantity": "quantity",
    "為替レート": "fx_rate",
    "fx_rate": "fx_rate",
    "通貨": "currency",
    "currency": "currency",
    "タグ": "tags",
    "tags": "tags",
    "備考": "notes",
    "notes": "notes",
    "税引後金額（現地）": "amount_after_tax_local",
    "税引後金額(現地)": "amount_after_tax_local",
    "税引後額（現地）": "amount_after_tax_local",
    "税引後額(現地)": "amount_after_tax_local",
    "amount_after_tax_local": "amount_after_tax_local",
    "税引後金額（円）": "amount_after_tax_jpy",
    "税引後金額(円)": "amount_after_tax_jpy",
    "税引後金額（JPY）": "amount_after_tax_jpy",
    "税引後金額(JPY)": "amount_after_tax_jpy",
    "税引後額（JPY）": "amount_after_tax_jpy",
    "税引後額(JPY)": "amount_after_tax_jpy",
    "amount_after_tax_jpy": "amount_after_tax_jpy",
    "所得税率": "jp_tax_rate",
    "jp_tax_rate": "jp_tax_rate",
    "外国源泉税率": "us_withholding_rate",
    "us_withholding_rate": "us_withholding_rate",
}


def background_fetch_security_prices(security_id: int, force: bool = False):
    db = SessionLocal()
    try:
        run_price_fetcher(db, security_id=security_id, force=force)
    except Exception:
        logger.exception(
            f"Failed to fetch security prices in background task for security_id={security_id}"
        )
    finally:
        db.close()


def background_fetch_all_prices(force: bool = False):
    db = SessionLocal()
    try:
        run_price_fetcher(db, force=force)
    except Exception:
        logger.exception("Failed to fetch all security prices in background task")
    finally:
        db.close()



# ----------------------------------------------------
# 1.1 Securities Endpoints
# ----------------------------------------------------
@router.get("/securities", response_model=SecurityPageOut)
def list_securities(
    is_active: Optional[bool] = None,
    asset_class: Optional[str] = None,
    market: Optional[str] = None,
    currency: Optional[str] = None,
    q: Optional[str] = None,
    format: Optional[str] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1),
    db: Session = Depends(get_db),
):
    query = db.query(Security)
    if is_active is not None:
        query = query.filter(Security.is_active == is_active)
    if asset_class is not None:
        query = query.filter(Security.asset_class == asset_class)
    if market is not None:
        query = query.filter(Security.market == market)
    if currency is not None:
        query = query.filter(Security.currency == currency)
    if q:
        query = query.filter(
            (Security.symbol.ilike(f"%{q}%")) | (Security.name.ilike(f"%{q}%"))
        )

    query = query.order_by(
        Security.asset_class.asc(), Security.currency.asc(), Security.symbol.asc()
    )

    if format == "csv":
        securities = query.all()
        data = []
        for s in securities:
            data.append(
                {
                    "id": s.id,
                    "symbol": s.symbol,
                    "name": s.name,
                    "asset_class": s.asset_class,
                    "sub_type": s.sub_type,
                    "exposure": s.exposure,
                    "market": s.market,
                    "currency": s.currency,
                    "is_active": s.is_active,
                    "notes": s.notes,
                }
            )
        return generate_csv_response(data, "securities")

    total = query.count()
    securities = query.offset(skip).limit(limit).all()
    return {"total": total, "items": securities}


@router.post("/securities", response_model=SecurityOut, status_code=201)
def create_security(sec_in: SecurityCreate, db: Session = Depends(get_db)):
    # Check if duplicate symbol
    existing = db.query(Security).filter(Security.symbol == sec_in.symbol).first()
    if existing:
        raise HTTPException(
            status_code=400, detail="Security with this symbol already exists"
        )

    sec_data = sec_in.model_dump()
    if not sec_data.get("exposure"):
        if sec_data.get("sub_type") == "reit":
            sec_data["exposure"] = "reit"
        else:
            sec_data["exposure"] = sec_data.get("asset_class")

    sec = Security(**sec_data)
    db.add(sec)
    db.commit()
    db.refresh(sec)

    return sec


@router.get("/securities/{id}", response_model=SecurityOut)
def get_security(id: int, db: Session = Depends(get_db)):
    sec = db.get(Security, id)
    if not sec:
        raise HTTPException(status_code=404, detail="Security not found")
    return sec


@router.put("/securities/{id}", response_model=SecurityOut)
def update_security(id: int, sec_in: SecurityUpdate, db: Session = Depends(get_db)):
    sec = db.get(Security, id)
    if not sec:
        raise HTTPException(status_code=404, detail="Security not found")

    update_data = sec_in.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(sec, field, value)

    db.commit()
    db.refresh(sec)
    return sec


@router.delete("/securities/{id}")
def delete_security(id: int, db: Session = Depends(get_db)):
    sec = db.get(Security, id)
    if not sec:
        raise HTTPException(status_code=404, detail="Security not found")
    if not sec.is_active:
        # Already inactive, perform physical delete
        db.delete(sec)
        db.commit()
        return {"status": "success", "message": "Security physically deleted"}
    else:
        # Soft delete
        sec.is_active = False
        db.commit()
        return {"status": "success", "message": "Security soft deleted"}


@router.get("/securities/{id}/overview")
def get_security_overview(id: int, db: Session = Depends(get_db)):
    overview = get_security_overview_details(db, id)
    if overview is None:
        raise HTTPException(status_code=404, detail="Security not found")
    return overview


@router.get("/securities/{id}/fetch-status")
def get_security_fetch_status(id: int, db: Session = Depends(get_db)):
    sec = db.get(Security, id)
    if not sec:
        raise HTTPException(status_code=404, detail="Security not found")

    # Get the latest price date for this security
    latest_price = (
        db.query(Price)
        .filter(Price.security_id == id)
        .order_by(Price.price_date.desc())
        .first()
    )

    if latest_price:
        return {"status": "completed", "latest_date": latest_price.price_date}
    else:
        return {"status": "pending", "latest_date": None}


# ----------------------------------------------------
# 1.2 Transactions Endpoints
# ----------------------------------------------------
@router.get("/transactions", response_model=TransactionPageOut)
def list_transactions(
    security_id: Optional[int] = None,
    trade_type: Optional[str] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    account_id: Optional[int] = None,
    tag_id: Optional[int] = None,
    q: Optional[str] = None,
    format: Optional[str] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1),
    db: Session = Depends(get_db),
):
    query = db.query(Transaction)
    if security_id is not None:
        query = query.filter(Transaction.security_id == security_id)
    if trade_type is not None:
        query = query.filter(Transaction.trade_type == trade_type)
    if start_date is not None:
        query = query.filter(Transaction.trade_date >= start_date)
    if end_date is not None:
        query = query.filter(Transaction.trade_date <= end_date)
    if account_id is not None:
        query = query.filter(Transaction.account_id == account_id)
    if tag_id is not None:
        if tag_id == -1:
            query = query.filter(~Transaction.tags.any())
        else:
            query = query.join(Transaction.tags).filter(Tag.id == tag_id)
    if q:
        query = query.join(Security).filter(
            (Security.symbol.ilike(f"%{q}%")) | (Security.name.ilike(f"%{q}%"))
        )

    query = query.options(
        joinedload(Transaction.security),
        joinedload(Transaction.tags),
        joinedload(Transaction.account),
    ).order_by(Transaction.trade_date.desc())

    if format == "csv":
        transactions = query.all()
        data = []
        for t in transactions:
            data.append(
                {
                    "id": t.id,
                    "symbol": t.security.symbol,
                    "trade_date": t.trade_date,
                    "trade_type": t.trade_type,
                    "quantity": t.quantity,
                    "price": t.price,
                    "commission": t.commission,
                    "fx_rate": t.fx_rate,
                    "account_type": t.account.name,
                    "tags": ",".join([tag.name for tag in t.tags]),
                    "notes": t.notes,
                }
            )
        return generate_csv_response(data, "transactions")

    total = query.count()
    transactions = query.offset(skip).limit(limit).all()
    return {"total": total, "items": transactions}


@router.post("/transactions", response_model=TransactionOut, status_code=201)
def create_transaction(tx_in: TransactionCreate, db: Session = Depends(get_db)):
    sec = db.get(Security, tx_in.security_id)
    if not sec:
        raise HTTPException(status_code=404, detail="Security not found")

    acc = db.get(Account, tx_in.account_id)
    if not acc:
        raise HTTPException(status_code=400, detail="Account not found")

    tx = Transaction(
        security_id=tx_in.security_id,
        trade_date=tx_in.trade_date,
        trade_type=tx_in.trade_type,
        quantity=tx_in.quantity,
        price=tx_in.price,
        commission=tx_in.commission,
        fx_rate=tx_in.fx_rate,
        account_id=tx_in.account_id,
        notes=tx_in.notes,
    )

    # Associate tags
    if tx_in.tag_ids:
        tags = db.query(Tag).filter(Tag.id.in_(tx_in.tag_ids)).all()
        tx.tags = tags

    db.add(tx)
    db.flush()

    # Handle optional decision linking
    if tx_in.decision_id:
        link = DecisionTransaction(
            decision_id=tx_in.decision_id,
            transaction_id=tx.id,
            linked_at=datetime.now(timezone.utc),
        )
        db.add(link)
        # update status
        dec = db.get(InvestmentDecision, tx_in.decision_id)
        if dec and dec.status == "pending":
            dec.status = "executed"

    # Handle optional rebalance order execution
    if tx_in.rebalance_order_id:
        ro = db.get(RebalanceOrder, tx_in.rebalance_order_id)
        if ro:
            ro.status = "completed"
            ro.transaction_id = tx.id

    db.commit()
    db.refresh(tx)
    return tx


@router.get("/transactions/{id}", response_model=TransactionOut)
def get_transaction(id: int, db: Session = Depends(get_db)):
    tx = db.get(Transaction, id)
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found")
    return tx


@router.put("/transactions/{id}", response_model=TransactionOut)
def update_transaction(
    id: int, tx_in: TransactionUpdate, db: Session = Depends(get_db)
):
    tx = db.get(Transaction, id)
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found")

    if tx_in.account_id is not None:
        acc = db.get(Account, tx_in.account_id)
        if not acc:
            raise HTTPException(status_code=400, detail="Account not found")

    update_data = tx_in.model_dump(exclude_unset=True)
    tag_ids = update_data.pop("tag_ids", None)

    for field, value in update_data.items():
        setattr(tx, field, value)

    if tag_ids is not None:
        tags = db.query(Tag).filter(Tag.id.in_(tag_ids)).all()
        tx.tags = tags

    db.commit()
    db.refresh(tx)
    return tx


@router.delete("/transactions/{id}")
def delete_transaction(id: int, db: Session = Depends(get_db)):
    tx = db.get(Transaction, id)
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found")
    db.delete(tx)
    db.commit()
    return {"status": "success", "message": "Transaction deleted"}


# CSV transaction import preview/confirm
@router.post("/transactions/import/preview")
def preview_transactions_import(
    file: UploadFile = File(...), db: Session = Depends(get_db)
):
    if file.size is not None:
        if file.size > MAX_CSV_SIZE:
            raise HTTPException(
                status_code=413, detail="Uploaded file exceeds 10MB limit."
            )
    else:
        file.file.seek(0, 2)
        size = file.file.tell()
        file.file.seek(0)
        if size > MAX_CSV_SIZE:
            raise HTTPException(
                status_code=413, detail="Uploaded file exceeds 10MB limit."
            )
    
    raw_bytes = file.file.read()
    try:
        content = raw_bytes.decode("cp932")
    except UnicodeDecodeError:
        content = raw_bytes.decode("utf-8-sig", errors="ignore")

    # Determine header line index by scanning rows for transaction-related headers
    # We check if date, symbol, and trade fields exist in the same row to avoid summary line mismatches.
    lines = content.splitlines()
    header_idx = -1
    for idx, line in enumerate(lines):
        parts = [p.strip().strip('"') for p in line.split(",")]
        has_date = any(any(kw in part for kw in ["約定日", "取引日", "trade_date"]) for part in parts)
        has_symbol = any(any(kw in part for kw in ["銘柄", "symbol"]) for part in parts)
        has_trade = any(any(kw in part for kw in ["取引", "trade_type"]) for part in parts)
        if has_date and has_symbol and has_trade:
            header_idx = idx
            break

    if header_idx == -1:
        non_empty_lines = [idx for idx, line in enumerate(lines) if line.strip()]
        if not non_empty_lines:
            raise HTTPException(status_code=400, detail="CSV file is empty.")
        header_idx = non_empty_lines[0]

    header_line = lines[header_idx]
    is_foreign = False
    is_jpy = False
    
    if "受渡金額（外貨）" in header_line or "受渡金額（邦貨）" in header_line or "国内決裁日" in header_line or "国内約定日" in header_line:
        is_foreign = True
        is_jpy = False
    else:
        is_jpy = True

    csv_body = "\n".join(lines[header_idx:])
    reader = csv.DictReader(io.StringIO(csv_body))

    valid_rows = []
    errors = []
    duplicates = []

    # Batch load all securities to avoid N+1 query loops
    securities = db.query(Security).all()
    sec_by_symbol = {s.symbol: s for s in securities}
    sec_by_symbol_no_t = {}
    for s in securities:
        if s.symbol.endswith(".T"):
            sec_by_symbol_no_t[s.symbol[:-2]] = s

    # Batch load all accounts for mapping
    accounts = db.query(Account).all()

    # Pre-load existing transactions to avoid N+1 check loops
    existing_txs = db.query(Transaction).all()
    existing_set = {
        (
            t.security_id,
            t.trade_date,
            t.trade_type,
            Decimal(str(t.quantity)),
            Decimal(str(t.price)),
        )
        for t in existing_txs
    }

    for idx, row in enumerate(reader):
        try:
            normalized_row = {}
            for k, v in row.items():
                if k is None:
                    continue
                k_clean = k.replace("\ufeff", "").strip().strip('"')
                mapped_key = TX_HEADER_MAP.get(k_clean)
                if mapped_key:
                    normalized_row[mapped_key] = v.strip().strip('"') if v else ""
                else:
                    normalized_row[k_clean] = v.strip().strip('"') if v else ""

            trade_date_val = normalized_row.get("trade_date")
            if not trade_date_val:
                raise KeyError("約定日が指定されていません。")
            
            # Normalize Japanese format date e.g. 2026年07月03日 -> 2026-07-03
            if "年" in trade_date_val and "月" in trade_date_val and "日" in trade_date_val:
                trade_date_val = trade_date_val.replace("年", "-").replace("月", "-").replace("日", "").strip()
            
            trade_date = datetime.strptime(
                trade_date_val.replace("/", "-"), "%Y-%m-%d"
            ).date()

            # Validate account type first to raise ValueError before security validation
            account_type_raw = normalized_row.get("account_type", "")
            if not account_type_raw:
                raise ValueError("口座名/口座種別が指定されていません。")

            symbol_raw = normalized_row.get("symbol") or normalized_row.get("symbol_name")
            if not symbol_raw:
                raise KeyError("銘柄（コード）が指定されていません。")
            
            if is_jpy:
                # JPY: "8058 三菱商事" -> symbol code is at start
                if " " in symbol_raw:
                    symbol_code = symbol_raw.split(" ")[0].strip()
                else:
                    symbol_code = symbol_raw.strip()
            else:
                # USD: "Salesforce CRM / NYSE" -> symbol code is last alphanumeric token before slash /
                name_part = symbol_raw.split("/")[0].strip()
                name_part = name_part.replace("\u3000", " ")
                import re
                match = re.search(r'([A-Za-z0-9\.\-]+)$', name_part)
                if match:
                    symbol_code = match.group(1)
                else:
                    parts = name_part.split()
                    symbol_code = parts[-1] if parts else symbol_raw

            sec = sec_by_symbol.get(symbol_code)
            if not sec:
                sec = sec_by_symbol_no_t.get(symbol_code)
                if not sec:
                    sec = sec_by_symbol.get(symbol_code + ".T")

            if not sec:
                errors.append(
                    {
                        "row": header_idx + idx + 2,
                        "message": f"Symbol '{symbol_code}' not found in database (銘柄コード '{symbol_code}' がデータベースに見つかりません。)",
                    }
                )
                continue

            trade_type_raw = normalized_row.get("trade_type", "")
            if "買" in trade_type_raw or "buy" in trade_type_raw.lower():
                trade_type = "buy"
            elif "売" in trade_type_raw or "sell" in trade_type_raw.lower():
                trade_type = "sell"
            else:
                raise ValueError(f"不明な取引区分: {trade_type_raw}")

            quantity_str = normalized_row.get("quantity", "").replace(",", "")
            if not quantity_str or quantity_str == "--":
                raise ValueError("数量が指定されていません。")
            quantity = Decimal(quantity_str)

            price_str = normalized_row.get("price", "").replace(",", "")
            if not price_str or price_str == "--":
                raise ValueError("単価が指定されていません。")
            price = Decimal(price_str)

            commission_str = normalized_row.get("commission", "0").replace(",", "") or "0"
            if commission_str == "--" or not commission_str:
                commission_str = "0"
            commission = Decimal(commission_str)

            fx_rate_raw = normalized_row.get("fx_rate", "").replace(",", "")
            fx_rate = Decimal(fx_rate_raw) if fx_rate_raw and fx_rate_raw != "--" else None

            currency = normalized_row.get("currency", "") or sec.currency

            # 既存の map_account_name_to_id を試す
            account_id = map_account_name_to_id(account_type_raw, accounts)
            
            if not account_id:
                # SBI口座判定など
                is_nisa_csv = "nisa" in account_type_raw.lower() or "nisa" in account_type_raw or "NISA" in account_type_raw
                sbi_accounts = [a for a in accounts if "sbi" in a.name.lower()]
                target_account = None
                if sbi_accounts:
                    for a in sbi_accounts:
                        if a.is_nisa == is_nisa_csv:
                            target_account = a
                            break
                    if not target_account:
                        target_account = sbi_accounts[0]
                
                if not target_account:
                    for a in accounts:
                        if a.is_nisa == is_nisa_csv:
                            target_account = a
                            break
                
                if not target_account and accounts:
                    target_account = accounts[0]
                
                account_id = target_account.id if target_account else 1

            account_obj = db.get(Account, account_id)
            account_name = account_obj.name if account_obj else "未設定"

            tx_key = (sec.id, trade_date, trade_type, quantity, price)
            is_dup = tx_key in existing_set

            parsed_row = {
                "row_num": header_idx + idx + 2,
                "security_id": sec.id,
                "symbol": sec.symbol,
                "name": sec.name,
                "trade_date": trade_date.isoformat(),
                "trade_type": trade_type,
                "quantity": float(quantity),
                "price": float(price),
                "commission": float(commission),
                "currency": currency,
                "fx_rate": float(fx_rate) if fx_rate else None,
                "account_id": account_id,
                "account_type": account_name,
                "tags": normalized_row.get("tags") or "",
                "notes": normalized_row.get("notes") or f"SBI証券 {account_type_raw}",
            }

            if is_dup:
                duplicates.append(parsed_row)
            else:
                valid_rows.append(parsed_row)
        except Exception as e:
            errors.append({"row": header_idx + idx + 2, "message": str(e)})

    return {"valid_rows": valid_rows, "errors": errors, "duplicates": duplicates}


@router.post("/transactions/import/confirm")
def confirm_transactions_import(
    rows: List[TransactionImportConfirmRow], db: Session = Depends(get_db)
):
    imported_count = 0
    errors = []

    # Preload all tags to avoid N+1 querying when checking tag existence
    all_tags = db.query(Tag).all()
    tag_map = {t.name: t for t in all_tags}

    for idx, r in enumerate(rows):
        # Use database savepoint for robust row-level transaction handling
        db.begin_nested()
        try:
            # Create tag list
            tag_objects = []
            tags_str = r.tags or ""
            if tags_str:
                tag_names = [t.strip() for t in tags_str.split(",") if t.strip()]
                for name in tag_names:
                    tag_rec = tag_map.get(name)
                    if not tag_rec:
                        tag_rec = Tag(name=name)
                        db.add(tag_rec)
                        db.flush()
                        tag_map[name] = tag_rec
                    tag_objects.append(tag_rec)

            tx = Transaction(
                security_id=r.security_id,
                trade_date=r.trade_date,
                trade_type=r.trade_type,
                quantity=r.quantity,
                price=r.price,
                commission=r.commission,
                fx_rate=r.fx_rate,
                account_id=r.account_id,
                notes=r.notes,
            )
            tx.tags = tag_objects
            db.add(tx)
            imported_count += 1
        except Exception as e:
            errors.append({"row": idx + 1, "message": str(e)})
            # Roll back to the nested transaction savepoint to prevent entire request from failing
            # so we only skip the failed row
            db.rollback()

    db.commit()

    if errors:
        return {
            "status": "partial_success" if imported_count > 0 else "failure",
            "imported_count": imported_count,
            "errors": errors,
        }
    return {"status": "success", "imported_count": imported_count}


# ----------------------------------------------------
# 1.3 Portfolio Analysis Endpoints
# ----------------------------------------------------
@router.get("/portfolio/holdings")
def list_holdings(
    date_str: Optional[date] = Query(None, alias="date"),
    tag_id: Optional[int] = Query(None),
    format: Optional[str] = None,
    db: Session = Depends(get_db),
):
    target_date = date_str or date.today()
    holdings = get_holdings_estimation(db, target_date, tag_id=tag_id)

    if format == "csv":
        # Prepare for CSV
        csv_data = []
        # Sort holdings by asset_class, currency, symbol
        sorted_holdings = sorted(
            holdings,
            key=lambda x: (
                x.get("asset_class") or "",
                x.get("currency") or "",
                x.get("symbol") or ""
            )
        )
        for h in sorted_holdings:
            csv_data.append(
                {
                    "symbol": h["symbol"],
                    "name": h["name"],
                    "asset_class": h["asset_class"],
                    "exposure": h["exposure"],
                    "currency": h["currency"],
                    "quantity": h["quantity"],
                    "cost_price_local": h["cost_price_local"],
                    "cost_price_jpy": h["cost_price_jpy"],
                    "market_price_local": h["market_price_local"],
                    "market_price_jpy": h["market_price_jpy"],
                    "market_value_jpy": h["market_value_jpy"],
                    "cost_value_jpy": h["cost_value_jpy"],
                    "unrealized_pnl_jpy": h["unrealized_pnl_jpy"],
                    "pnl_rate": h["pnl_rate"],
                }
            )
        return generate_csv_response(csv_data, "holdings")

    return holdings


@router.get("/portfolio/summary")
def get_portfolio_summary(
    date_str: Optional[date] = Query(None, alias="date"),
    tag_id: Optional[int] = Query(None),
    db: Session = Depends(get_db)
):
    target_date = date_str or date.today()
    holdings = get_holdings_estimation(db, target_date, tag_id=tag_id)

    asset_classes = {
        "stock": Decimal("0"),
        "bond": Decimal("0"),
        "reit": Decimal("0"),
        "gold": Decimal("0"),
        "fund": Decimal("0"),
    }
    currencies = {"JPY": Decimal("0"), "USD": Decimal("0")}
    markets = {"JP": Decimal("0"), "foreign": Decimal("0")}
    total_val = Decimal("0")

    for h in holdings:
        val = Decimal(str(h["market_value_jpy"]))
        exp = h["exposure"]
        curr = h["currency"]
        market = h.get("market", "JP")

        if exp in asset_classes:
            asset_classes[exp] += val
        if curr in currencies:
            currencies[curr] += val
        if market in markets:
            markets[market] += val
        else:
            markets[market] = val
        total_val += val

    return {
        "total_value_jpy": total_val,
        "asset_classes": asset_classes,
        "currencies": currencies,
        "markets": markets,
    }


@router.get("/portfolio/pnl")
def get_portfolio_pnl(db: Session = Depends(get_db)):
    # 1. Unrealized PnL from active holdings
    holdings = get_holdings_estimation(db, date.today())
    unrealized_pnl = sum(Decimal(str(h["unrealized_pnl_jpy"])) for h in holdings)

    # 2. Realized PnL (batch-loaded to avoid N+1 queries)
    realized_pnl = calculate_realized_pnl(db)

    return {
        "unrealized_pnl_jpy": unrealized_pnl,
        "realized_pnl_jpy": realized_pnl,
        "total_pnl_jpy": unrealized_pnl + realized_pnl,
    }


@router.get("/portfolio/history")
def get_portfolio_history(
    days: int = 30,
    tag_id: Optional[int] = Query(None),
    db: Session = Depends(get_db)
):
    return calculate_portfolio_history_optimized(db, days, tag_id=tag_id)


# ----------------------------------------------------
# 1.4 Prices, Rates & Indices
# ----------------------------------------------------
@router.get("/prices/{security_id}")
def get_prices(
    security_id: int,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1),
    db: Session = Depends(get_db),
):
    prices = (
        db.query(Price)
        .filter(Price.security_id == security_id)
        .order_by(Price.price_date.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
    return [
        {
            "date": p.price_date.isoformat(),
            "close_price": p.close_price,
            "source": p.source,
        }
        for p in prices
    ]


@router.post("/prices/fetch")
def fetch_prices(force: bool = False, db: Session = Depends(get_db)):
    import json

    def generator():
        securities = (
            db.execute(
                select(Security).filter(
                    Security.is_active, Security.asset_class == "stock"
                )
            )
            .scalars()
            .all()
        )
        total = len(securities)
        for idx, sec in enumerate(securities):
            try:
                run_price_fetcher(db, security_id=sec.id, force=force)
                yield (
                    json.dumps(
                        {
                            "current": idx + 1,
                            "total": total,
                            "symbol": sec.symbol,
                            "status": "success",
                        }
                    )
                    + "\n"
                )
            except Exception as e:
                yield (
                    json.dumps(
                        {
                            "current": idx + 1,
                            "total": total,
                            "symbol": sec.symbol,
                            "status": "failed",
                            "error": str(e),
                        }
                    )
                    + "\n"
                )

    return StreamingResponse(generator(), media_type="application/x-ndjson")


@router.post("/securities/{id}/fetch")
def fetch_security_prices(
    id: int,
    background_tasks: BackgroundTasks,
    force: bool = False,
    db: Session = Depends(get_db),
):
    sec = db.get(Security, id)
    if not sec:
        raise HTTPException(status_code=404, detail="Security not found")

    background_tasks.add_task(background_fetch_security_prices, id, force)
    return {
        "status": "success",
        "message": "Triggered Yahoo Finance fetch for security",
    }


@router.post("/prices/import/preview")
def preview_prices_import(file: UploadFile = File(...), db: Session = Depends(get_db)):
    if file.size is not None:
        if file.size > MAX_CSV_SIZE:
            raise HTTPException(
                status_code=413, detail="Uploaded file exceeds 10MB limit."
            )
    else:
        file.file.seek(0, 2)
        size = file.file.tell()
        file.file.seek(0)
        if size > MAX_CSV_SIZE:
            raise HTTPException(
                status_code=413, detail="Uploaded file exceeds 10MB limit."
            )
    content = file.file.read().decode("utf-8")
    reader = csv.DictReader(io.StringIO(content))

    valid_rows = []
    errors = []
    overwrites = []

    for idx, row in enumerate(reader):
        try:
            p_date = datetime.strptime(
                row["date"].strip().replace("/", "-"), "%Y-%m-%d"
            ).date()
            symbol = row["symbol"].strip()
            close_price = Decimal(row["close_price"].strip())

            # Check symbol
            sec = db.query(Security).filter(Security.symbol == symbol).first()
            if not sec:
                errors.append(
                    {"row": idx + 2, "message": f"Symbol '{symbol}' not found"}
                )
                continue

            existing = (
                db.query(Price)
                .filter(Price.security_id == sec.id, Price.price_date == p_date)
                .first()
            )

            parsed_row = {
                "row_num": idx + 2,
                "security_id": sec.id,
                "symbol": symbol,
                "name": sec.name,
                "date": p_date.isoformat(),
                "close_price": float(close_price),
            }

            if existing:
                overwrites.append(parsed_row)
            else:
                valid_rows.append(parsed_row)
        except Exception as e:
            errors.append({"row": idx + 2, "message": str(e)})

    return {"valid_rows": valid_rows, "errors": errors, "overwrites": overwrites}


@router.post("/prices/import/confirm")
def confirm_prices_import(
    rows: List[PriceImportConfirmRow], db: Session = Depends(get_db)
):
    count = 0
    for r in rows:
        existing = (
            db.query(Price)
            .filter(Price.security_id == r.security_id, Price.price_date == r.date)
            .first()
        )
        if existing:
            existing.close_price = r.close_price
            existing.source = "csv"
        else:
            p = Price(
                security_id=r.security_id,
                price_date=r.date,
                close_price=r.close_price,
                source="csv",
            )
            db.add(p)
        count += 1
    db.commit()
    return {"status": "success", "imported_count": count}


@router.get("/rates", response_model=List[ExchangeRateOut])
def list_rates(db: Session = Depends(get_db)):
    rates = db.query(ExchangeRate).order_by(ExchangeRate.rate_date.desc()).all()
    return rates


@router.get("/rates/usd_jpy")
def get_usd_jpy_rate(
    date_str: date = Query(..., alias="date"), db: Session = Depends(get_db)
):
    from app.services.portfolio_service import get_latest_exchange_rate_on_or_before

    rate = get_latest_exchange_rate_on_or_before(db, date_str)
    return {"rate": float(rate)}




@router.get("/indices")
def list_indices(db: Session = Depends(get_db)):
    indices = db.query(MarketIndex).order_by(MarketIndex.index_date.desc()).all()
    return indices





# ----------------------------------------------------
# 1.5 Dividends & Corporate Actions
# ----------------------------------------------------
@router.get("/dividends", response_model=DividendPageOut)
def list_dividends(
    security_id: Optional[int] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    account_id: Optional[int] = None,
    tag_id: Optional[int] = None,
    is_received: Optional[bool] = None,
    q: Optional[str] = None,
    format: Optional[str] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1),
    db: Session = Depends(get_db),
):
    query = db.query(Dividend)
    if security_id is not None:
        query = query.filter(Dividend.security_id == security_id)
    if start_date is not None:
        query = query.filter(Dividend.ex_date >= start_date)
    if end_date is not None:
        query = query.filter(Dividend.ex_date <= end_date)
    if account_id is not None:
        query = query.filter(Dividend.account_id == account_id)
    if is_received is not None:
        query = query.filter(Dividend.is_received == is_received)
    if tag_id is not None:
        if tag_id == -1:
            query = query.filter(~Dividend.tags.any())
        else:
            query = query.join(Dividend.tags).filter(Tag.id == tag_id)
    if q:
        query = query.join(Security).filter(
            (Security.symbol.ilike(f"%{q}%")) | (Security.name.ilike(f"%{q}%"))
        )

    query = query.options(
        joinedload(Dividend.security),
        joinedload(Dividend.tags),
        joinedload(Dividend.account),
    ).order_by(Dividend.ex_date.desc())

    if format == "csv":
        divs = query.all()
        data = []
        for d in divs:
            data.append(
                {
                    "id": d.id,
                    "symbol": d.security.symbol,
                    "ex_date": d.ex_date,
                    "payment_date": d.payment_date,
                    "amount_per_share": d.amount_per_share,
                    "quantity": d.quantity,
                    "fx_rate": d.fx_rate,
                    "account_type": d.account.name,
                    "is_received": d.is_received,
                    "amount_after_tax_local": d.amount_after_tax_local,
                    "amount_after_tax_jpy": d.amount_after_tax_jpy,
                    "notes": d.notes,
                }
            )
        return generate_csv_response(data, "dividends")

    total = query.count()
    divs = query.offset(skip).limit(limit).all()
    return {"total": total, "items": divs}


@router.post("/dividends", response_model=DividendOut, status_code=201)
def create_dividend(div_in: DividendCreate, db: Session = Depends(get_db)):
    acc = db.get(Account, div_in.account_id)
    if not acc:
        raise HTTPException(status_code=400, detail="Account not found")

    # Calculate tax details automatically
    tax_res = calculate_dividend_tax(
        db,
        div_in.security_id,
        div_in.account_id,
        div_in.quantity,
        div_in.amount_per_share,
        div_in.fx_rate,
    )

    amount_after_tax_local = (
        div_in.amount_after_tax_local
        if div_in.amount_after_tax_local is not None
        else tax_res["amount_after_tax_local"]
    )
    amount_after_tax_jpy = (
        div_in.amount_after_tax_jpy
        if div_in.amount_after_tax_jpy is not None
        else tax_res["amount_after_tax_jpy"]
    )

    div = Dividend(
        security_id=div_in.security_id,
        ex_date=div_in.ex_date,
        payment_date=div_in.payment_date,
        amount_per_share=div_in.amount_per_share,
        quantity=div_in.quantity,
        fx_rate=div_in.fx_rate,
        account_id=div_in.account_id,
        jp_tax_rate=tax_res["jp_tax_rate"],
        us_withholding_rate=tax_res["us_withholding_rate"],
        is_received=div_in.is_received,
        amount_after_tax_local=amount_after_tax_local,
        amount_after_tax_jpy=amount_after_tax_jpy,
        source="manual",
        notes=div_in.notes,
    )

    if div_in.tag_ids:
        tags = db.query(Tag).filter(Tag.id.in_(div_in.tag_ids)).all()
        div.tags = tags

    db.add(div)
    db.commit()
    db.refresh(div)
    return div


@router.patch("/dividends/{id}/received", response_model=DividendOut)
def update_dividend_received(id: int, is_received: bool, db: Session = Depends(get_db)):
    div = db.get(Dividend, id)
    if not div:
        raise HTTPException(status_code=404, detail="Dividend record not found")
    div.is_received = is_received
    db.commit()
    db.refresh(div)
    return div


@router.put("/dividends/{id}", response_model=DividendOut)
def update_dividend(id: int, div_in: DividendUpdate, db: Session = Depends(get_db)):
    div = db.get(Dividend, id)
    if not div:
        raise HTTPException(status_code=404, detail="Dividend not found")

    if div_in.account_id is not None:
        acc = db.get(Account, div_in.account_id)
        if not acc:
            raise HTTPException(status_code=400, detail="Account not found")

    update_data = div_in.model_dump(exclude_unset=True)

    for k, v in update_data.items():
        if k not in [
            "tag_ids",
            "jp_tax_rate",
            "us_withholding_rate",
            "amount_after_tax_local",
            "amount_after_tax_jpy",
        ]:
            setattr(div, k, v)

    tax_res = calculate_dividend_tax(
        db,
        div.security_id,
        div.account_id,
        div.quantity,
        div.amount_per_share,
        div.fx_rate,
    )

    div.jp_tax_rate = (
        div_in.jp_tax_rate if div_in.jp_tax_rate is not None else tax_res["jp_tax_rate"]
    )
    div.us_withholding_rate = (
        div_in.us_withholding_rate
        if div_in.us_withholding_rate is not None
        else tax_res["us_withholding_rate"]
    )
    div.amount_after_tax_local = (
        div_in.amount_after_tax_local
        if div_in.amount_after_tax_local is not None
        else tax_res["amount_after_tax_local"]
    )
    div.amount_after_tax_jpy = (
        div_in.amount_after_tax_jpy
        if div_in.amount_after_tax_jpy is not None
        else tax_res["amount_after_tax_jpy"]
    )

    if div_in.tag_ids is not None:
        tags = db.query(Tag).filter(Tag.id.in_(div_in.tag_ids)).all()
        div.tags = tags

    db.commit()
    db.refresh(div)
    return div


@router.delete("/dividends/{id}")
def delete_dividend(id: int, db: Session = Depends(get_db)):
    div = db.get(Dividend, id)
    if not div:
        raise HTTPException(status_code=404, detail="Dividend not found")
    db.delete(div)
    db.commit()
    return {"status": "success", "message": "Dividend deleted"}


@router.get("/dividends/summary")
def get_dividends_summary(
    tag_id: Optional[int] = None,
    is_received: Optional[bool] = None,
    db: Session = Depends(get_db),
):
    query = db.query(Dividend)
    if tag_id is not None:
        query = query.join(Dividend.tags).filter(Tag.id == tag_id)
    if is_received is not None:
        query = query.filter(Dividend.is_received == is_received)

    divs = query.all()

    # Aggregate monthly and annual
    annual: dict[str, Decimal] = {}
    monthly: dict[str, Decimal] = {}

    for d in divs:
        year_str = str(d.ex_date.year)
        month_str = f"{d.ex_date.year}-{d.ex_date.month:02d}"
        val = Decimal(str(d.amount_after_tax_jpy))

        annual[year_str] = annual.get(year_str, Decimal("0")) + val
        monthly[month_str] = monthly.get(month_str, Decimal("0")) + val

    return {
        "annual": {k: float(v) for k, v in annual.items()},
        "monthly": {k: float(v) for k, v in monthly.items()},
    }


@router.get("/corporate-actions", response_model=CorporateActionPageOut)
def list_corporate_actions(
    status: Optional[str] = None,
    q: Optional[str] = None,
    format: Optional[str] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1),
    db: Session = Depends(get_db),
):
    query = db.query(CorporateAction)
    if status is not None:
        query = query.filter(CorporateAction.status == status)
    if q:
        query = query.join(CorporateAction.security).filter(
            (Security.symbol.ilike(f"%{q}%")) | (Security.name.ilike(f"%{q}%"))
        )

    query = query.options(joinedload(CorporateAction.security)).order_by(
        CorporateAction.action_date.desc()
    )

    if format == "csv":
        actions = query.all()
        data = []
        for c in actions:
            data.append(
                {
                    "id": c.id,
                    "symbol": c.security.symbol,
                    "name": c.security.name,
                    "action_date": c.action_date,
                    "action_type": c.action_type,
                    "ratio": c.ratio,
                    "status": c.status,
                    "applied_at": c.applied_at.strftime("%Y-%m-%d %H:%M:%S")
                    if c.applied_at
                    else "",
                    "notes": c.notes,
                }
            )
        return generate_csv_response(data, "corporate_actions")

    total = query.count()
    actions = query.offset(skip).limit(limit).all()
    return {"total": total, "items": actions}


@router.post("/corporate-actions", response_model=CorporateActionOut, status_code=201)
def create_corporate_action(
    ca_in: CorporateActionCreate, db: Session = Depends(get_db)
):
    # Check duplicate
    existing = (
        db.query(CorporateAction)
        .filter(
            CorporateAction.security_id == ca_in.security_id,
            CorporateAction.action_date == ca_in.action_date,
            CorporateAction.action_type == ca_in.action_type,
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=400,
            detail="Corporate action for this security on this date already exists",
        )

    ca = CorporateAction(**ca_in.model_dump())
    db.add(ca)
    db.commit()
    db.refresh(ca)
    return ca


@router.patch("/corporate-actions/{id}/apply", response_model=CorporateActionOut)
def apply_ca_route(id: int, db: Session = Depends(get_db)):
    try:
        action = apply_corporate_action(db, id)
        return action
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.patch("/corporate-actions/{id}/cancel", response_model=CorporateActionOut)
def cancel_ca_route(id: int, db: Session = Depends(get_db)):
    action = db.get(CorporateAction, id)
    if not action:
        raise HTTPException(status_code=404, detail="Corporate Action not found")
    if action.status != "pending":
        raise HTTPException(
            status_code=400, detail=f"Corporate Action is already {action.status}"
        )

    action.status = "cancelled"
    db.commit()
    db.refresh(action)
    return action


# ----------------------------------------------------
# 1.7 App Settings
# ----------------------------------------------------
@router.get("/settings", response_model=List[AppSettingOut])
def get_settings(db: Session = Depends(get_db)):
    return db.query(AppSetting).all()


@router.put("/settings")
def update_settings(settings_dict: Dict[str, str], db: Session = Depends(get_db)):
    ALLOWED_SETTINGS_KEYS = {"jp_dividend_tax_rate", "us_withholding_tax_rate"}
    for k, v in settings_dict.items():
        if k not in ALLOWED_SETTINGS_KEYS:
            raise HTTPException(
                status_code=400, detail=f"Setting key '{k}' is not allowed."
            )
        setting = db.get(AppSetting, k)
        if setting:
            setting.value = v
        else:
            setting = AppSetting(key=k, value=v)
            db.add(setting)
    db.commit()
    return {"status": "success", "message": "Settings updated"}


@router.get("/settings/{key}", response_model=AppSettingOut)
def get_setting_by_key(key: str, db: Session = Depends(get_db)):
    setting = db.get(AppSetting, key)
    if not setting:
        raise HTTPException(status_code=404, detail="Setting key not found")
    return setting


# ----------------------------------------------------
# 1.8 Tags Management
# ----------------------------------------------------
@router.get("/tags", response_model=List[TagOut])
def list_tags(format: Optional[str] = None, db: Session = Depends(get_db)):
    tags = db.query(Tag).all()
    if format == "csv":
        data = [
            {"id": t.id, "name": t.name, "color": t.color, "created_at": t.created_at}
            for t in tags
        ]
        return generate_csv_response(data, "tags")
    return tags


@router.post("/tags", response_model=TagOut, status_code=201)
def create_tag(tag_in: TagCreate, db: Session = Depends(get_db)):
    existing = db.query(Tag).filter(Tag.name == tag_in.name).first()
    if existing:
        raise HTTPException(status_code=400, detail="Tag already exists")
    tag = Tag(**tag_in.model_dump())
    db.add(tag)
    db.commit()
    db.refresh(tag)
    return tag


@router.put("/tags/{id}", response_model=TagOut)
def update_tag(id: int, tag_in: TagCreate, db: Session = Depends(get_db)):
    tag = db.get(Tag, id)
    if not tag:
        raise HTTPException(status_code=404, detail="Tag not found")
    tag.name = tag_in.name
    tag.color = tag_in.color
    db.commit()
    db.refresh(tag)
    return tag


@router.delete("/tags/{id}")
def delete_tag(id: int, db: Session = Depends(get_db)):
    tag = db.get(Tag, id)
    if not tag:
        raise HTTPException(status_code=404, detail="Tag not found")
    db.delete(tag)
    db.commit()
    return {"status": "success", "message": "Tag deleted"}


@router.post("/dividends/import/preview")
def preview_dividends_import(
    file: UploadFile = File(...), db: Session = Depends(get_db)
):
    if file.size is not None:
        if file.size > MAX_CSV_SIZE:
            raise HTTPException(
                status_code=413, detail="Uploaded file exceeds 10MB limit."
            )
    else:
        file.file.seek(0, 2)
        size = file.file.tell()
        file.file.seek(0)
        if size > MAX_CSV_SIZE:
            raise HTTPException(
                status_code=413, detail="Uploaded file exceeds 10MB limit."
            )
    content = file.file.read().decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(content))

    valid_rows = []
    errors = []
    duplicates = []

    # Batch load all accounts for mapping
    accounts = db.query(Account).all()

    for idx, row in enumerate(reader):
        try:
            # Map keys of the row to English keys
            normalized_row = {}
            for k, v in row.items():
                if not k:
                    continue
                k_clean = k.replace("\ufeff", "").strip()
                mapped_key = DIV_HEADER_MAP.get(k_clean)
                if mapped_key:
                    normalized_row[mapped_key] = v
                else:
                    normalized_row[k_clean] = v

            ex_date_val = normalized_row.get("ex_date")
            if not ex_date_val:
                raise KeyError("ex_date")
            ex_date = datetime.strptime(
                ex_date_val.strip().replace("/", "-"), "%Y-%m-%d"
            ).date()

            payment_date_str = normalized_row.get("payment_date", "").strip()
            payment_date = (
                datetime.strptime(payment_date_str.replace("/", "-"), "%Y-%m-%d").date()
                if payment_date_str
                else None
            )

            symbol = normalized_row.get("symbol", "").strip()
            if not symbol:
                raise KeyError("symbol")

            amount_per_share = Decimal(
                normalized_row.get("amount_per_share", "").strip()
            )
            quantity = Decimal(normalized_row.get("quantity", "").strip())

            fx_rate_raw = normalized_row.get("fx_rate", "").strip()
            fx_rate = Decimal(fx_rate_raw) if fx_rate_raw else None

            account_type_raw = normalized_row.get("account_type", "").strip()
            if not account_type_raw:
                raise ValueError("口座名/口座種別が指定されていません。")

            account_id = map_account_name_to_id(account_type_raw, accounts)
            if not account_id:
                raise ValueError(f"口座 '{account_type_raw}' が見つかりません。")

            account_obj = db.get(Account, account_id)
            account_name = account_obj.name if account_obj else "特定口座"

            is_received_raw = normalized_row.get("is_received", "").strip()
            if is_received_raw == "受領済":
                is_received = True
            elif is_received_raw == "未受領":
                is_received = False
            else:
                is_received = is_received_raw.lower() in ("true", "1", "yes")

            notes = normalized_row.get("notes", "").strip()
            tags_str = normalized_row.get("tags", "").strip()

            # Extract optional tax amounts/rates to skip automatic tax calculation if they are filled in the CSV
            amt_local_raw = normalized_row.get("amount_after_tax_local", "").strip()
            amt_local = Decimal(amt_local_raw) if amt_local_raw else None

            amt_jpy_raw = normalized_row.get("amount_after_tax_jpy", "").strip()
            amt_jpy = Decimal(amt_jpy_raw) if amt_jpy_raw else None

            jp_tax_rate_raw = normalized_row.get("jp_tax_rate", "").strip()
            jp_tax_rate = Decimal(jp_tax_rate_raw) if jp_tax_rate_raw else None

            us_withholding_rate_raw = normalized_row.get(
                "us_withholding_rate", ""
            ).strip()
            us_withholding_rate = (
                Decimal(us_withholding_rate_raw) if us_withholding_rate_raw else None
            )

            # 1. Symbol validation
            sec = db.query(Security).filter(Security.symbol == symbol).first()
            if not sec:
                errors.append(
                    {
                        "row": idx + 2,
                        "message": f"Symbol '{symbol}' not found in database",
                    }
                )
                continue

            # 2. Duplicate check (security_id, ex_date, account_id)
            existing = (
                db.query(Dividend)
                .filter(
                    Dividend.security_id == sec.id,
                    Dividend.ex_date == ex_date,
                    Dividend.account_id == account_id,
                )
                .first()
            )

            parsed_row = {
                "row_num": idx + 2,
                "security_id": sec.id,
                "symbol": symbol,
                "name": sec.name,
                "ex_date": ex_date.isoformat(),
                "payment_date": payment_date.isoformat() if payment_date else None,
                "amount_per_share": float(amount_per_share),
                "quantity": float(quantity),
                "fx_rate": float(fx_rate) if fx_rate else None,
                "account_id": account_id,
                "account_type": account_name,
                "is_received": is_received,
                "tags": tags_str,
                "notes": notes,
                "amount_after_tax_local": float(amt_local)
                if amt_local is not None
                else None,
                "amount_after_tax_jpy": float(amt_jpy) if amt_jpy is not None else None,
                "jp_tax_rate": float(jp_tax_rate) if jp_tax_rate is not None else None,
                "us_withholding_rate": float(us_withholding_rate)
                if us_withholding_rate is not None
                else None,
            }

            if existing:
                duplicates.append(parsed_row)
            else:
                valid_rows.append(parsed_row)
        except Exception as e:
            errors.append({"row": idx + 2, "message": str(e)})

    return {"valid_rows": valid_rows, "errors": errors, "duplicates": duplicates}


@router.post("/dividends/import/confirm")
def confirm_dividends_import(
    rows: List[DividendImportConfirmRow], db: Session = Depends(get_db)
):
    imported_count = 0
    for r in rows:
        # Create tag list
        tag_objects = []
        tags_str = r.tags or ""
        if tags_str:
            tag_names = [t.strip() for t in tags_str.split(",") if t.strip()]
            for name in tag_names:
                tag_rec = db.query(Tag).filter(Tag.name == name).first()
                if not tag_rec:
                    tag_rec = Tag(name=name)
                    db.add(tag_rec)
                    db.flush()
                tag_objects.append(tag_rec)

        # Calculate tax details automatically
        sec_id = r.security_id
        qty = r.quantity
        amount = r.amount_per_share
        fx = r.fx_rate
        account_id = r.account_id
        ex_date = r.ex_date
        pay_date = r.payment_date

        tax_res = calculate_dividend_tax(db, sec_id, account_id, qty, amount, fx)

        # Override with values from CSV row if present (do not automatically calculate)
        if r.amount_after_tax_local is not None and r.amount_after_tax_jpy is not None:
            tax_res["amount_after_tax_local"] = r.amount_after_tax_local
            tax_res["amount_after_tax_jpy"] = r.amount_after_tax_jpy
            if r.jp_tax_rate is not None:
                tax_res["jp_tax_rate"] = r.jp_tax_rate
            if r.us_withholding_rate is not None:
                tax_res["us_withholding_rate"] = r.us_withholding_rate

        # Check if already exists for upsert behavior
        existing = (
            db.query(Dividend)
            .filter(
                Dividend.security_id == sec_id,
                Dividend.ex_date == ex_date,
                Dividend.account_id == account_id,
            )
            .first()
        )

        if existing:
            # Overwrite
            existing.payment_date = pay_date
            existing.amount_per_share = amount
            existing.quantity = qty
            existing.fx_rate = fx
            existing.is_received = r.is_received
            existing.jp_tax_rate = tax_res["jp_tax_rate"]
            existing.us_withholding_rate = tax_res["us_withholding_rate"]
            existing.amount_after_tax_local = tax_res["amount_after_tax_local"]
            existing.amount_after_tax_jpy = tax_res["amount_after_tax_jpy"]
            existing.notes = r.notes
            existing.tags = tag_objects
        else:
            div = Dividend(
                security_id=sec_id,
                ex_date=ex_date,
                payment_date=pay_date,
                amount_per_share=amount,
                quantity=qty,
                fx_rate=fx,
                account_id=account_id,
                jp_tax_rate=tax_res["jp_tax_rate"],
                us_withholding_rate=tax_res["us_withholding_rate"],
                is_received=r.is_received,
                amount_after_tax_local=tax_res["amount_after_tax_local"],
                amount_after_tax_jpy=tax_res["amount_after_tax_jpy"],
                source="csv",
                notes=r.notes,
            )
            div.tags = tag_objects
            db.add(div)

        imported_count += 1

    db.commit()
    return {"status": "success", "imported_count": imported_count}


@router.get("/version")
def get_version():
    from app.main import app_version
    return {"version": app_version}
