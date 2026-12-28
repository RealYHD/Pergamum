"""Settings persistence for the extension."""

import json
import os
from urllib.parse import urlparse


def profile_dir():
    cand = os.path.expanduser("~/.config/libreoffice/4/user")
    if os.path.isdir(cand):
        return cand
    return os.path.expanduser("~/.config/libreoffice/4/user")


def settings_path():
    d = profile_dir()
    os.makedirs(d, exist_ok=True)
    return os.path.join(d, "pergamum-citations.json")


DEFAULTS = {"server_url": "http://localhost:5173", "token": ""}


def load():
    p = settings_path()
    try:
        with open(p) as f:
            data = json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        data = {}
    merged = dict(DEFAULTS)
    merged.update(data or {})
    return merged


def save(settings):
    p = settings_path()
    os.makedirs(os.path.dirname(p), exist_ok=True)
    # Audit 2026-12-28: the PAT lives here; keep it owner-only and refuse
    # plain http to a non-local server.
    url = settings.get("server_url", "")
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme == "http" and host not in {"localhost", "127.0.0.1", "::1"}:
        raise ValueError("server_url must use https outside localhost")
    with open(p, "w") as f:
        json.dump(settings, f, indent=2)
    os.chmod(p, 0o600)
    return p
