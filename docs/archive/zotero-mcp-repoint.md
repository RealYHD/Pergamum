> **ARCHIVED 2026-12-24 — superseded.** Pergamum is its own software with no Zotero integration; repointing zotero-mcp at it is moot. The underlying finding (zotero-mcp supports `ZOTERO_API_URL`) remains true for the unrelated Hermes↔zotero.org setup.

# Pergamum — zotero-mcp repoint research (Task 2.2) — CORRECTED

Date: 2026-12-24. The original delegated report (casey profile) claimed the API base URL is hardcoded and a fork would be required. **That conclusion was wrong.** Verified against the installed source on the host: `/home/hermes-agent/miniconda3/lib/python3.14/site-packages/zotero_mcp/` (zotero-mcp-server v0.18.0, python 3.14).

## Finding: the base URL IS configurable — `ZOTERO_API_URL`

`client.py:350-361`:

```python
def _with_api_url(zot: zotero.Zotero) -> zotero.Zotero:
    """Point a web API client at ZOTERO_API_URL when it is set.

    For a self-hosted server that speaks the Zotero Web API (e.g. altero) in
    place of api.zotero.org — the counterpart of Zotero desktop's
    extensions.zotero.api.url. pyzotero hard-codes its endpoint but reads it
    from the instance on every request, so overriding the attribute is enough.
    """
    url = os.getenv("ZOTERO_API_URL", "").strip()
    if url:
        zot.endpoint = url.rstrip("/")
    return zot
```

Wiring (verified on host):

- `client.py:423` — web-mode client construction: `_apply_default_headers(zot) if local else _with_api_url(zot)`
- `client.py:474` — second client-build path
- `semantic_search.py:1648` — semantic search client
- `strict_sqlite.py:133` — also reads `ZOTERO_API_URL` (local-vs-web decision path)

The docstring explicitly names **altero** as the target use case.

## Mechanism for cutover (no fork needed)

Add to `~/.hermes/config.yaml` → `mcp_servers.zotero` env:

```yaml
ZOTERO_API_URL: 'https://zotero.realyhd.me' # or the spike URL during testing
```

Keep `ZOTERO_LIBRARY_ID` as a quoted string (`"10430075"` — `client.py:234` treats it as a string, default `"0"`; the unquoted-integer breakage of December 2026 was a Hermes/pydantic config issue, not this package).

## Caveats (unverified — must test at cutover)

1. **`SCHEMA_URL` is hardcoded**: `schema.py:42` `SCHEMA_URL = "https://api.zotero.org/schema"`, fetched at `schema.py:294` — NOT covered by `_with_api_url`. If altero does not serve `/schema`, item-type schema lookups may fail or keep depending on zotero.org. Test: `curl <altero-base>/schema`. Full independence from zotero.org remains unverified until this is resolved.
2. **Compatibility is unproven**: configurability ≠ altero compatibility. Test actual reads/writes through `ZOTERO_API_URL` against a live altero instance (spike or Task 1.2) before repointing Hermes.
3. Endpoints used are standard Zotero Web API v3 paths (`users/<id>/items`, collections, etc.) which altero implements; spot-check attachment-upload and fulltext paths at cutover.

## Decision

Keep the Hermes MCP on zotero.org until cutover completes (plan fallback). At cutover: set `ZOTERO_API_URL`, run the caveat tests above, then repoint. **No fork required** unless the tests fail.
