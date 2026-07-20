from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.portfolio import Account, Transaction, Dividend
from app.schemas.portfolio import AccountCreate, AccountUpdate, AccountOut

router = APIRouter(prefix="/api/accounts", tags=["accounts"])


@router.get("", response_model=List[AccountOut])
def list_accounts(db: Session = Depends(get_db)):
    return db.query(Account).order_by(Account.name).all()


@router.post("", response_model=AccountOut, status_code=status.HTTP_201_CREATED)
def create_account(account_in: AccountCreate, db: Session = Depends(get_db)):
    # Check duplicate name
    existing = db.query(Account).filter(Account.name == account_in.name).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="同名の口座が既に存在します。",
        )

    account = Account(
        name=account_in.name,
        is_nisa=account_in.is_nisa,
        brokerage=account_in.brokerage,
        account_number=account_in.account_number,
        notes=account_in.notes,
    )
    db.add(account)
    db.commit()
    db.refresh(account)
    return account


@router.put("/{id}", response_model=AccountOut)
def update_account(id: int, account_in: AccountUpdate, db: Session = Depends(get_db)):
    account = db.get(Account, id)
    if not account:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="口座が見つかりません。"
        )

    if account_in.name is not None and account_in.name != account.name:
        # Check duplicate
        existing = db.query(Account).filter(Account.name == account_in.name).first()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="同名の口座が既に存在します。",
            )
        account.name = account_in.name

    if account_in.is_nisa is not None:
        account.is_nisa = account_in.is_nisa
    if account_in.brokerage is not None:
        account.brokerage = account_in.brokerage
    if account_in.account_number is not None:
        account.account_number = account_in.account_number
    if account_in.notes is not None:
        account.notes = account_in.notes

    db.commit()
    db.refresh(account)
    return account


@router.delete("/{id}")
def delete_account(id: int, db: Session = Depends(get_db)):
    account = db.get(Account, id)
    if not account:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="口座が見つかりません。"
        )

    # Check if used in transactions or dividends
    has_tx = (
        db.query(Transaction).filter(Transaction.account_id == id).first() is not None
    )
    has_div = db.query(Dividend).filter(Dividend.account_id == id).first() is not None
    if has_tx or has_div:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="この口座は取引または配当金データに紐付けられているため削除できません。",
        )

    db.delete(account)
    db.commit()
    return {"status": "success", "message": "口座を削除しました。"}
