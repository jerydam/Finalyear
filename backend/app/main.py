"""
Application Entry Point
───────────────────────
Mounts all routers, configures CORS, and registers global exception handlers.
"""

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from jose import JWTError

from app.config import settings
from app.routers import admin, lecturer, public, student

# ── Application instance ──────────────────────────────────────────────────────

app = FastAPI(
    title="Student Result Management System",
    description=(
        "Zero-Trust, role-gated FastAPI backend for secure academic "
        "result management with audit logging and cryptographic anchoring."
    ),
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

# ── CORS ──────────────────────────────────────────────────────────────────────
# Origins come from CORS_ALLOW_ORIGINS in .env (comma-separated). A wildcard
# is not an option here: `allow_origins=["*"]` combined with
# `allow_credentials=True` is rejected outright by browsers, so the previous
# config would have failed in production anyway.

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Global exception handlers ─────────────────────────────────────────────────


@app.exception_handler(JWTError)
async def jwt_error_handler(request: Request, exc: JWTError) -> JSONResponse:
    return JSONResponse(
        status_code=401,
        content={"detail": f"Token validation failed: {exc}"},
    )


@app.exception_handler(Exception)
async def generic_error_handler(request: Request, exc: Exception) -> JSONResponse:
    """
    Catch-all handler — prevents raw stack traces from leaking to clients.
    Replace the body with your observability/logging integration.
    """
    print(f"[UNHANDLED ERROR] {request.method} {request.url} — {exc}")
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected internal error occurred."},
    )


# ── Router registration ───────────────────────────────────────────────────────

app.include_router(admin.router)
app.include_router(lecturer.router)
app.include_router(public.router)
app.include_router(student.router)


# ── Health check ──────────────────────────────────────────────────────────────

@app.get("/health", tags=["System"])
async def health_check() -> dict:
    return {"status": "ok"}
