"""Settings persistence for the extension."""

import json
import os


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
    with open(p, "w") as f:
        json.dump(settings, f, indent=2)
    return p
