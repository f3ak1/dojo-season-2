from datetime import date
from decimal import Decimal
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.models.common import Security
from app.models.portfolio import Dividend, Tag, Account
from app.schemas.portfolio import (
    DividendCreate,
    DividendUpdate,
    DividendOut,
    DividendPageOut,
    DividendImportConfirmRow,
)
from app.services.portfolio_service import calculate_dividend_tax
from app.services.csv_import_service import parse_dividends_csv
from app.utils.csv_export import generate_csv_response

router = APIRouter()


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
        data = [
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
            for d in divs
        ]
        return generate_csv_response(data, "dividends")

    total = query.count()
    divs = query.offset(skip).limit(limit).all()
    return {"total": total, "items": divs}


@router.post("/dividends", response_model=DividendOut, status_code=201)
def create_dividend(div_in: DividendCreate, db: Session = Depends(get_db)):
    acc = db.get(Account, div_in.account_id)
    if not acc:
        raise HTTPException(status_code=400, detail="Account not found")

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


@router.post("/dividends/import/preview")
def preview_dividends_import(
    file: UploadFile = File(...), db: Session = Depends(get_db)
):
    return parse_dividends_csv(file, db)


@router.post("/dividends/import/confirm")
def confirm_dividends_import(
    rows: List[DividendImportConfirmRow], db: Session = Depends(get_db)
):
    imported_count = 0
    errors = []

    all_tags = db.query(Tag).all()
    tag_map = {t.name: t for t in all_tags}

    for idx, r in enumerate(rows):
        db.begin_nested()
        try:
            sec = db.get(Security, r.security_id)
            if not sec:
                raise ValueError(f"Security ID '{r.security_id}' not found.")

            tax_res = calculate_dividend_tax(
                db,
                r.security_id,
                r.account_id,
                r.quantity,
                r.amount_per_share,
                r.fx_rate,
            )

            jp_tax_rate = (
                r.jp_tax_rate if r.jp_tax_rate is not None else tax_res["jp_tax_rate"]
            )
            us_withholding_rate = (
                r.us_withholding_rate
                if r.us_withholding_rate is not None
                else tax_res["us_withholding_rate"]
            )
            amount_after_tax_local = (
                r.amount_after_tax_local
                if r.amount_after_tax_local is not None
                else tax_res["amount_after_tax_local"]
            )
            amount_after_tax_jpy = (
                r.amount_after_tax_jpy
                if r.amount_after_tax_jpy is not None
                else tax_res["amount_after_tax_jpy"]
            )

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

            div = Dividend(
                security_id=r.security_id,
                ex_date=r.ex_date,
                payment_date=r.payment_date,
                amount_per_share=r.amount_per_share,
                quantity=r.quantity,
                fx_rate=r.fx_rate,
                account_id=r.account_id,
                jp_tax_rate=jp_tax_rate,
                us_withholding_rate=us_withholding_rate,
                is_received=r.is_received,
                amount_after_tax_local=amount_after_tax_local,
                amount_after_tax_jpy=amount_after_tax_jpy,
                source="csv",
                notes=r.notes,
            )
            div.tags = tag_objects
            db.add(div)
            imported_count += 1
        except Exception as e:
            errors.append({"row": idx + 1, "message": str(e)})
            db.rollback()

    db.commit()

    if errors:
        return {
            "status": "partial_success" if imported_count > 0 else "failure",
            "imported_count": imported_count,
            "errors": errors,
        }
    return {"status": "success", "imported_count": imported_count}
