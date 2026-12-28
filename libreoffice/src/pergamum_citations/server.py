"""stdlib-only HTTP client for the Pergamum server API."""

import json
import urllib.request
import urllib.error

DEFAULT_TIMEOUT = 10.0


class ServerUnreachableError(Exception):
    pass


class AuthError(Exception):
    pass


def _request(method, url, token, data=None, timeout=DEFAULT_TIMEOUT):
    body = None
    headers = {"Authorization": "Bearer " + (token or "")}
    if data is not None:
        body = json.dumps(data).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        if e.code in (401, 403):
            raise AuthError("Authentication failed (HTTP {})".format(e.code))
        raise ServerUnreachableError("HTTP {} from {}".format(e.code, url))
    except Exception as e:
        raise ServerUnreachableError("Could not reach server: {}".format(e))


def render(keys, style, fmt, base_url, token, marks=None):
    payload = {"keys": list(keys), "style": style, "format": fmt}
    if marks is not None:
        payload["marks"] = [list(group) for group in marks]
    return _request("POST", base_url.rstrip("/") + "/api/csl/render", token, payload)


def search_refs(query, base_url, token):
    from urllib.parse import quote
    url = base_url.rstrip("/") + "/api/references?search=" + quote(str(query))
    return _request("GET", url, token)


def list_styles(base_url, token):
    return _request("GET", base_url.rstrip("/") + "/api/csl/styles", token)
