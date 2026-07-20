from contextlib import asynccontextmanager
import os
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse, FileResponse

from app.api import portfolio, bridge, export, accounts, auth
from app.core.auth import verify_api_key
from app.core.database import Base, engine
from app.core.scheduler import init_scheduler, shutdown_scheduler
from sqlalchemy.exc import IntegrityError
import logging

# Configure global logger (M-20)
log_level_str = os.getenv("LOG_LEVEL", "INFO").upper()
log_level = getattr(logging, log_level_str, logging.INFO)

logging.basicConfig(
    level=log_level, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Create tables automatically on startup
    Base.metadata.create_all(bind=engine)
    # Start the background tasks scheduler
    init_scheduler()
    yield
    # Stop the scheduler on shutdown
    shutdown_scheduler()


app_version = "1.4.0"
app = FastAPI(
    title="Personal Investment Management Integration System API",
    description="Backend services for Portfolio, Bridge, Research, and Advisory modules.",
    version=app_version,
    lifespan=lifespan,
)

# CORS Middleware Configuration
cors_origins_str = os.getenv(
    "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
)
origins = [origin.strip() for origin in cors_origins_str.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register API Routers
app.include_router(
    portfolio.router, tags=["Portfolio"], dependencies=[Depends(verify_api_key)]
)
app.include_router(
    bridge.router, tags=["Bridge"], dependencies=[Depends(verify_api_key)]
)
app.include_router(export.router, tags=["Data Sync"])
app.include_router(
    accounts.router, tags=["Accounts"], dependencies=[Depends(verify_api_key)]
)
app.include_router(auth.router)


# Dynamic static files directory resolution
current_dir = os.path.dirname(os.path.abspath(__file__))
static_dir = os.path.join(os.path.dirname(current_dir), "static")

if os.path.exists(static_dir):
    assets_dir = os.path.join(static_dir, "assets")
    if os.path.exists(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")


# SPA fallback router to serve compiled React client
@app.get("/{catchall:path}")
def serve_frontend(catchall: str):
    if catchall.startswith("api"):
        raise HTTPException(status_code=404, detail="API route not found")
    
    index_path = os.path.join(static_dir, "index.html")
    if os.path.exists(index_path):
        return FileResponse(index_path)
    
    return {
        "message": "Welcome to Personal Investment Management Integration API",
        "version": app_version
    }


# Custom exception handler for database integrity constraints (M-18)
@app.exception_handler(IntegrityError)
async def integrity_error_handler(request: Request, exc: IntegrityError):
    logger.error(f"Database IntegrityError: {str(exc)}")
    return JSONResponse(
        status_code=400,
        content={
            "status": "error",
            "message": "Database constraint violation occurred. Please check input parameters.",
        },
    )
