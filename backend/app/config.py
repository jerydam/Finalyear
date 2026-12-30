from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    SUPABASE_URL: str

    # Publishable key. Request-scoped queries use this together with the
    # caller's JWT so PostgreSQL Row Level Security policies actually run —
    # see app/database.py.
    SUPABASE_ANON_KEY: str

    # Bypasses RLS entirely. Reserved for genuine system operations; never
    # use it to serve a user's own request.
    SUPABASE_SERVICE_ROLE_KEY: str

    # Legacy HS256 signing secret. Blank means HS256 tokens are refused and only
    # the project's asymmetric JWKS keys are trusted.
    SUPABASE_JWT_SECRET: str = ""
    SENDGRID_API_KEY: str = ""
    SENDGRID_FROM_EMAIL: str = ""

    # Comma-separated browser origins allowed to call this API. Defaults to
    # local dev only — a deployment that forgets to set this fails loudly in
    # the browser rather than silently accepting every origin.
    CORS_ALLOW_ORIGINS: str = "http://localhost:3000"

    # ── Blockchain anchoring (optional) ───────────────────────────────────
    # Leave blank to run without a chain: transcripts still verify against the
    # database, and every response says plainly that no chain record exists.
    # See app/utils/chain.py and contracts/ResultAnchor.sol.
    BLOCKCHAIN_RPC_URL: str = ""
    BLOCKCHAIN_CHAIN_ID: int | None = None
    BLOCKCHAIN_NETWORK_NAME: str = ""
    RESULT_ANCHOR_CONTRACT_ADDRESS: str = ""
    BLOCKCHAIN_EXPLORER_URL: str = ""

    # Signing key for the institution's publisher address. Funds on this key
    # pay gas, and it is the only key the contract accepts anchors from — treat
    # it exactly like SUPABASE_SERVICE_ROLE_KEY. Read-only verification works
    # without it; only publishing needs it.
    BLOCKCHAIN_PRIVATE_KEY: str = ""

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ALLOW_ORIGINS.split(",") if origin.strip()]

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        # Treat `KEY=` as unset, so blank optional values copied from
        # .env.example (e.g. BLOCKCHAIN_CHAIN_ID) don't fail validation.
        env_ignore_empty=True,
    )


settings = Settings()
