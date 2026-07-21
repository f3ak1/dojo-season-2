import json
import logging
from datetime import date
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, BackgroundTasks
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from sqlalchemy import select

from app.core.database import get_db, SessionLocal
from app.models.common import Security, Price, ExchangeRate, MarketIndex
from app.schemas.portfolio import (
    SecurityCreate,
    SecurityUpdate,
    SecurityOut,
    SecurityPageOut,
    PriceImportConfirmRow,
    ExchangeRateOut,
)
from app.services.portfolio_service import (
    get_security_overview_details,
    get_latest_exchange_rate_on_or_before,
)
from app.services.csv_import_service import parse_prices_csv
from app.tasks.price_fetcher import run_price_fetcher
from app.tasks.import_exchange_rates import run_exchange_rate_fetcher
from app.tasks.index_fetcher import run_index_fetcher
from app.tasks.initial_data_fetcher import run_financial_data_fetch
from app.utils.csv_export import generate_csv_response

router = APIRouter()
logger = logging.getLogger(__name__)


def background_fetch_security_prices(security_id: int, force: bool = False):
    db = SessionLocal()
    try:
        import app.api.portfolio as port_api

        port_api.run_price_fetcher(db, security_id=security_id, force=force)
    except Exception:
        logger.exception(
            f"Failed to fetch security prices in background task for security_id={security_id}"
        )
    finally:
        db.close()


def background_fetch_all_prices(force: bool = False):
    db = SessionLocal()
    try:
        import app.api.portfolio as port_api

        port_api.run_price_fetcher(db, force=force)
    except Exception:
        logger.exception("Failed to fetch all security prices in background task")
    finally:
        db.close()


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
        data = [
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
            for s in securities
        ]
        return generate_csv_response(data, "securities")

    total = query.count()
    securities = query.offset(skip).limit(limit).all()
    return {"total": total, "items": securities}


@router.post("/securities", response_model=SecurityOut, status_code=201)
def create_security(sec_in: SecurityCreate, db: Session = Depends(get_db)):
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
        db.delete(sec)
        db.commit()
        return {"status": "success", "message": "Security physically deleted"}
    else:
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
    return parse_prices_csv(file, db)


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
    rate = get_latest_exchange_rate_on_or_before(db, date_str)
    return {"rate": float(rate)}


@router.get("/indices")
def list_indices(db: Session = Depends(get_db)):
    indices = db.query(MarketIndex).order_by(MarketIndex.index_date.desc()).all()
    return indices


@router.post("/rates/fetch")
def fetch_rates(db: Session = Depends(get_db)):
    try:
        res = run_exchange_rate_fetcher(db=db)
        return {
            "status": "success",
            "message": "為替レートデータの取得が完了しました。",
            "details": res,
        }
    except Exception as e:
        logger.exception("Failed to fetch exchange rates")
        raise HTTPException(
            status_code=500, detail=f"為替レート取得に失敗しました: {str(e)}"
        )


@router.post("/indices/fetch")
def fetch_indices(db: Session = Depends(get_db)):
    try:
        res = run_index_fetcher(db=db)
        return {
            "status": "success",
            "message": "主要指標データの取得が完了しました。",
            "details": res,
        }
    except Exception as e:
        logger.exception("Failed to fetch market indices")
        raise HTTPException(
            status_code=500, detail=f"主要指標取得に失敗しました: {str(e)}"
        )


@router.post("/research/financials/fetch")
def fetch_financials(
    security_id: int = Query(..., ge=1), db: Session = Depends(get_db)
):
    try:
        res = run_financial_data_fetch(db, security_id)
        if res.get("status") == "error":
            raise HTTPException(status_code=404, detail=res.get("message"))
        return {
            "status": "success",
            "message": "財務データの取得が完了しました。",
            "details": res,
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.exception(f"Failed to fetch financials for security_id={security_id}")
        raise HTTPException(
            status_code=500, detail=f"財務データ取得に失敗しました: {str(e)}"
        )


