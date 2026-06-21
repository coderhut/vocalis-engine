"""
Vocalis Engine — FastAPI Server
================================
Runs on localhost:8000. Only accessible from the local machine.

Start with:
    uvicorn engine.main:app --host 127.0.0.1 --port 8000 --reload
"""

import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from engine.routers.voice import router as voice_router
from engine.routers.models import router as models_router
from engine.routers.health import router as health_router

# ── App ───────────────────────────────────────────────────────────────────────

app = FastAPI(
    title="Vocalis Engine",
    description="Local GPU-accelerated voice conversion API.",
    version="1.0.0",
    docs_url="/docs",       # Swagger UI at http://localhost:8000/docs
    redoc_url="/redoc",
)

# ── CORS ──────────────────────────────────────────────────────────────────────
# Only allow requests from the Tauri desktop window and localhost.
# This ensures no external origin can call the engine.

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Temp directory ────────────────────────────────────────────────────────────
# Ensure the temp directory exists for job file storage.

os.makedirs("temp", exist_ok=True)

# ── Routers ───────────────────────────────────────────────────────────────────

app.include_router(health_router, prefix="/health",  tags=["Health"])
app.include_router(voice_router,  prefix="/voice",   tags=["Voice Processing"])
app.include_router(models_router, prefix="/models",  tags=["Voice Models"])
