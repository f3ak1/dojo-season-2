from datetime import date, datetime, timezone
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.models.common import Security
from app.models.portfolio import Transaction, Tag, Account
from app.models.bridge import RebalanceOrder, DecisionTransaction
from app.models.research import InvestmentDecision
from app.schemas.portfolio import (
    TransactionCreate,
    TransactionUpdate,
    TransactionOut,
    TransactionPageOut,
    TransactionImportConfirmRow,
)
from app.services.csv_import_service import parse_transactions_csv
from app.utils.csv_export import generate_csv_response

router = APIRouter()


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
        data = [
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
            for t in transactions
        ]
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

    if tx_in.tag_ids:
        tags = db.query(Tag).filter(Tag.id.in_(tx_in.tag_ids)).all()
        tx.tags = tags

    db.add(tx)
    db.flush()

    if tx_in.decision_id:
        link = DecisionTransaction(
            decision_id=tx_in.decision_id,
            transaction_id=tx.id,
            linked_at=datetime.now(timezone.utc),
        )
        db.add(link)
        dec = db.get(InvestmentDecision, tx_in.decision_id)
        if dec and dec.status == "pending":
            dec.status = "executed"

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


@router.post("/transactions/import/preview")
def preview_transactions_import(
    file: UploadFile = File(...), db: Session = Depends(get_db)
):
    return parse_transactions_csv(file, db)


@router.post("/transactions/import/confirm")
def confirm_transactions_import(
    rows: List[TransactionImportConfirmRow], db: Session = Depends(get_db)
):
    imported_count = 0
    errors = []

    all_tags = db.query(Tag).all()
    tag_map = {t.name: t for t in all_tags}

    for idx, r in enumerate(rows):
        db.begin_nested()
        try:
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
            db.rollback()

    db.commit()

    if errors:
        return {
            "status": "partial_success" if imported_count > 0 else "failure",
            "imported_count": imported_count,
            "errors": errors,
        }
    return {"status": "success", "imported_count": imported_count}
