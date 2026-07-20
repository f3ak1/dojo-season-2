from sqlalchemy import create_engine, MetaData, event
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from app.core.config import settings

# Determine if the database is SQLite
is_sqlite = settings.DATABASE_URL.startswith("sqlite")

# Set up connect_args for SQLite
connect_args = {"check_same_thread": False, "timeout": 30} if is_sqlite else {}

# Create engine
engine = create_engine(settings.DATABASE_URL, connect_args=connect_args)


# Enable foreign keys for SQLite
@event.listens_for(engine, "connect")
def set_sqlite_pragma(dbapi_connection, connection_record):
    if is_sqlite:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


# SQLite performance settings
# We avoid WAL mode because WSL/Windows filesystem mounts do not support shared-memory locks required by WAL.

# Naming convention for constraints to avoid issues with migrations
naming_convention = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}

metadata = MetaData(naming_convention=naming_convention)


# Base class for models
class Base(DeclarativeBase):
    metadata = metadata


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
