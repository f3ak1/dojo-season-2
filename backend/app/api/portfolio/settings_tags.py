from typing import Optional, List, Dict
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.common import AppSetting
from app.models.portfolio import Tag
from app.schemas.portfolio import AppSettingOut, TagCreate, TagOut
from app.utils.csv_export import generate_csv_response

router = APIRouter()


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
