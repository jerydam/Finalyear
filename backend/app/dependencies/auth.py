from typing import Any
import httpx
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from supabase import Client

from app.config import settings
from app.database import get_user_client

_bearer_scheme = HTTPBearer(auto_error=True)

# In-process cache of the project's JWKS (asymmetric ES256/RS256 signing
# keys). Supabase projects created with the newer "JWT Signing Keys" feature
# sign tokens with a rotating asymmetric key rather than the legacy shared
# HS256 secret, so a fixed secret alone can't verify them.
_jwks_cache: dict[str, Any] = {}


def _fetch_jwks() -> dict[str, Any]:
    url = f"{settings.SUPABASE_URL}/auth/v1/.well-known/jwks.json"
    response = httpx.get(url, timeout=5.0)
    response.raise_for_status()
    return response.json()


def _get_jwk_for_kid(kid: str) -> dict[str, Any] | None:
    global _jwks_cache
    if not _jwks_cache or kid not in {k.get("kid") for k in _jwks_cache.get("keys", [])}:
        _jwks_cache = _fetch_jwks()
    return next((k for k in _jwks_cache.get("keys", []) if k.get("kid") == kid), None)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(_bearer_scheme),
) -> dict[str, Any]:
    """
    Validates the incoming Supabase JWT and returns the decoded payload.

    The payload contains standard claims (sub, exp, iat, email) plus the
    `role` this system expects under `app_metadata`.

    Supports both signing schemes Supabase projects may use: the legacy
    shared HS256 secret (`SUPABASE_JWT_SECRET`) and the newer per-project
    asymmetric JWKS (ES256/RS256), verified via the `kid` in the token header.
    """
    token = credentials.credentials

    try:
        header = jwt.get_unverified_header(token)
    except JWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid token header: {exc}",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        if header.get("alg") == "HS256":
            # An empty secret is a key anyone can sign with, so a project that
            # uses asymmetric keys (secret left blank) must refuse HS256.
            if not settings.SUPABASE_JWT_SECRET:
                raise JWTError("HS256 tokens are not accepted by this deployment")
            payload = jwt.decode(
                token,
                settings.SUPABASE_JWT_SECRET,
                algorithms=["HS256"],
                options={"verify_aud": False},  # Supabase tokens may omit `aud`
            )
        else:
            jwk = _get_jwk_for_kid(header.get("kid", ""))
            if jwk is None:
                raise JWTError(f"No matching JWKS key found for kid={header.get('kid')}")
            payload = jwt.decode(
                token,
                jwk,
                algorithms=[header.get("alg", "ES256")],
                options={"verify_aud": False},
            )
    except JWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid or expired token: {exc}",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # The role is read from `app_metadata` only. That field can be written solely
    # with the service-role key, whereas `user_metadata` is editable by the user
    # themselves through the Supabase client, so honouring a role found there
    # would let anyone promote themselves to admin.
    app_meta: dict = payload.get("app_metadata") or {}
    role: str | None = app_meta.get("role")

    return {
        "id": payload.get("sub"),
        "email": payload.get("email"),
        "role": role,
        # Kept so `get_db` can build a client that queries as this caller,
        # letting RLS evaluate the same token we just verified.
        "token": token,
        "raw": payload,
    }


async def get_db(user: dict[str, Any] = Depends(get_current_user)) -> Client:
    """
    A Supabase client scoped to the calling user, for RLS-enforced queries.

    Use this for everything that serves a user's own request. Reach for
    `supabase_admin` only in the narrow system-level cases enumerated in
    app/database.py.
    """
    return get_user_client(user["token"])


def verify_role(allowed_roles: list[str]):
    """
    Dependency factory that enforces role-based access control.

    Usage:
        @router.get("/route", dependencies=[Depends(verify_role(["lecturer"]))])
        async def protected_route(user = Depends(get_current_user)): ...
    """

    async def _check(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        if user.get("role") not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Access denied. Required role(s): {allowed_roles}. "
                    f"Your role: '{user.get('role')}'."
                ),
            )
        return user

    return _check
