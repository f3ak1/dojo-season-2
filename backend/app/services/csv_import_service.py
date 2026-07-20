import csv
import io
import re
from datetime import datetime
from decimal import Decimal
from typing import Dict, List, Any
from fastapi import HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.models.common import Security, Price
from app.models.portfolio import Transaction, Dividend, Account
from app.utils.helpers import map_account_name_to_id

MAX_CSV_SIZE = 10 * 1024 * 1024  # 10MB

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


def validate_file_size(file: UploadFile, max_size: int = MAX_CSV_SIZE):
    if file.size is not None:
        if file.size > max_size:
            raise HTTPException(
                status_code=413, detail=f"Uploaded file exceeds {max_size // (1024*1024)}MB limit."
            )
    else:
        file.file.seek(0, 2)
        size = file.file.tell()
        file.file.seek(0)
        if size > max_size:
            raise HTTPException(
                status_code=413, detail=f"Uploaded file exceeds {max_size // (1024*1024)}MB limit."
            )


def parse_transactions_csv(file: UploadFile, db: Session) -> Dict[str, Any]:
    validate_file_size(file)

    raw_bytes = file.file.read()
    try:
        content = raw_bytes.decode("cp932")
    except UnicodeDecodeError:
        content = raw_bytes.decode("utf-8-sig", errors="ignore")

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
    if "受渡金額（外貨）" in header_line or "受渡金額（邦貨）" in header_line or "国内決裁日" in header_line or "国内約定日" in header_line:
        is_jpy = False
    else:
        is_jpy = True

    csv_body = "\n".join(lines[header_idx:])
    reader = csv.DictReader(io.StringIO(csv_body))

    valid_rows = []
    errors = []
    duplicates = []

    securities = db.query(Security).all()
    sec_by_symbol = {s.symbol: s for s in securities}
    sec_by_symbol_no_t = {}
    for s in securities:
        if s.symbol.endswith(".T"):
            sec_by_symbol_no_t[s.symbol[:-2]] = s

    accounts = db.query(Account).all()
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

            if "年" in trade_date_val and "月" in trade_date_val and "日" in trade_date_val:
                trade_date_val = trade_date_val.replace("年", "-").replace("月", "-").replace("日", "").strip()

            trade_date = datetime.strptime(
                trade_date_val.replace("/", "-"), "%Y-%m-%d"
            ).date()

            account_type_raw = normalized_row.get("account_type", "")
            if not account_type_raw:
                raise ValueError("口座名/口座種別が指定されていません。")

            symbol_raw = normalized_row.get("symbol") or normalized_row.get("symbol_name")
            if not symbol_raw:
                raise KeyError("銘柄（コード）が指定されていません。")

            if is_jpy:
                if " " in symbol_raw:
                    symbol_code = symbol_raw.split(" ")[0].strip()
                else:
                    symbol_code = symbol_raw.strip()
            else:
                name_part = symbol_raw.split("/")[0].strip()
                name_part = name_part.replace("\u3000", " ")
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

            account_id = map_account_name_to_id(account_type_raw, accounts)
            if not account_id:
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


def parse_dividends_csv(file: UploadFile, db: Session) -> Dict[str, Any]:
    validate_file_size(file)

    content = file.file.read().decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(content))

    valid_rows = []
    errors = []
    duplicates = []

    accounts = db.query(Account).all()

    for idx, row in enumerate(reader):
        try:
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

            sec = db.query(Security).filter(Security.symbol == symbol).first()
            if not sec:
                errors.append(
                    {
                        "row": idx + 2,
                        "message": f"Symbol '{symbol}' not found in database",
                    }
                )
                continue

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


def parse_prices_csv(file: UploadFile, db: Session) -> Dict[str, Any]:
    validate_file_size(file)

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
