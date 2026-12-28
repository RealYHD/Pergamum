"""Thin UNO glue: document operations for the Pergamum citations extension.

All mark/bibliography logic lives in core.py; all network I/O in server.py.
This module only touches the UNO document API and the local settings file.
"""

import uno  # noqa: F401  (provided by LibreOffice's bundled python)

from pergamum_citations import config, core, server


class DocumentError(Exception):
    pass


def get_document():
    """Current Writer document, or raise DocumentError."""
    ctx = uno.getComponentContext()
    smgr = ctx.ServiceManager
    desktop = smgr.createInstanceWithContext("com.sun.star.frame.Desktop", ctx)
    doc = desktop.getCurrentComponent()
    if doc is None or not doc.supportsService("com.sun.star.text.TextDocument"):
        raise DocumentError("No Writer document is open")
    return doc


def get_style():
    return config.load().get("style", "apa")


def set_style(style):
    settings = config.load()
    settings["style"] = style
    config.save(settings)


def _settings():
    cfg = config.load()
    base_url = cfg.get("server_url") or "http://localhost:5173"
    token = cfg.get("token") or ""
    if not token:
        raise DocumentError("No Pergamum token configured (Settings JSON: token)")
    return base_url, token


def _cursor_at_end(doc):
    text = doc.getText()
    cursor = text.createTextCursorByRange(text.getEnd())
    return text, cursor


def _hide_range(text, cursor, length):
    """Make the `length` chars at the (collapsed) cursor invisible."""
    try:
        select = text.createTextCursorByRange(cursor.getStart())
        select.goRight(length, True)
        select.setPropertyValue("CharHidden", True)
    except Exception:
        pass  # hidden formatting is cosmetic; never fail the operation


def insert_citation(keys):
    """Insert an encoded citation mark at the view cursor (or end of doc)."""
    doc = get_document()
    text = doc.getText()
    mark = core.encode_mark(list(keys))
    try:
        cursor = doc.getCurrentController().getViewCursor()
        text.insertString(cursor, mark, False)
    except Exception:
        _text, cursor = _cursor_at_end(doc)
        text.insertString(cursor, mark, False)
    _hide_range(text, cursor, len(mark))
    return True


def document_marks():
    doc = get_document()
    return core.find_marks(doc.getText().getString())


def refresh_bibliography(style=None):
    """Re-render every citation mark and replace/insert the bibliography block."""
    doc = get_document()
    text = doc.getText()
    style = style or get_style()
    marks = core.find_marks(text.getString())
    keys = []
    for mark in marks:
        for key in mark:
            if key not in keys:
                keys.append(key)
    entries = []
    if keys:
        base_url, token = _settings()
        rendered = server.render(keys, style, "text", base_url, token)
        entries = rendered.get("bibliography") or []
    new_text = core.replace_bibliography(text.getString(), entries)
    if new_text != text.getString():
        cursor = text.createTextCursor()
        cursor.gotoStart(False)
        cursor.goRight(len(text.getString()), True)
        text.insertString(cursor, new_text, True)
        _hide_spans(text, new_text)
    return style


def _hide_spans(text, new_text):
    for start, end in core.find_markup_spans(new_text):
        cursor = text.createTextCursor()
        cursor.gotoStart(False)
        cursor.goRight(start, False)
        cursor.goRight(end - start, True)
        try:
            cursor.setPropertyValue("CharHidden", True)
        except Exception:
            pass  # cosmetic only


def status():
    cfg = config.load()
    return {
        "server_url": cfg.get("server_url"),
        "style": get_style(),
        "token_configured": bool(cfg.get("token")),
        "marks": len(document_marks()),
    }