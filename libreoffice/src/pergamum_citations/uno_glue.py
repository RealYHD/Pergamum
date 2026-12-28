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
    """Re-render every citation mark (inline notation + bibliography block)."""
    doc = get_document()
    text = doc.getText()
    style = style or get_style()
    old = text.getString()
    spans = core.find_mark_spans(old)
    rendered = None
    entries = []
    if spans:
        base_url, token = _settings()
        rendered = server.render(
            [key for _, _, keys in spans for key in keys],
            style, "text", base_url, token,
            marks=[keys for _, _, keys in spans],
        )
        entries = rendered.get("bibliography") or []
    new_text = core.replace_bibliography(old, entries)
    if spans and rendered:
        inline = core.replace_inline(
            new_text, rendered.get("citations") or []
        )
        if inline != new_text:
            new_text = inline
    if new_text != old:
        cursor = text.createTextCursor()
        cursor.gotoStart(False)
        cursor.goRight(len(old), True)
        text.insertString(cursor, new_text, True)
        _hide_spans(text, new_text)
        _apply_superscript(text, new_text, bool(rendered and rendered.get("superscript")))
    return style


def insert_bibliography(style=None, at=None):
    """Place (or move) the bibliography block at the view cursor.

    Zotero-style placement: render the entries from the document's marks,
    delete any existing block wherever it sits, insert the fresh block at
    the cursor, and hide the new markup. Refreshes keep this position
    because replace_bibliography re-anchors at the marker. `at` pins the
    insertion to a character offset (headless gate; the GUI passes None).
    """
    doc = get_document()
    text = doc.getText()
    style = style or get_style()
    old = text.getString()
    spans = core.find_mark_spans(old)
    base_url, token = _settings()
    rendered = server.render(
        [key for _, _, keys in spans for key in keys],
        style, "text", base_url, token,
        marks=[keys for _, _, keys in spans],
    )
    entries = rendered.get("bibliography") or []
    block = "\n".join(core.build_bibliography(entries))
    span = core.find_bibliography_span(old)
    if span is not None:
        cursor = text.createTextCursor()
        cursor.gotoStart(False)
        cursor.goRight(span[0], False)
        cursor.goRight(span[1] - span[0], True)
        text.insertString(cursor, "", True)
    try:
        if at is None:
            cursor = doc.getCurrentController().getViewCursor()
        else:
            cursor = text.createTextCursor()
            cursor.gotoStart(False)
            cursor.goRight(int(at), False)
    except Exception:
        cursor = _cursor_at_end(doc)[1]
    text.insertString(cursor, block + "\n", False)
    _hide_spans(text, text.getString())
    return True


def _apply_superscript(text, new_text, superscript):
    """Raise (or un-raise) the visible inline citation after each mark."""
    marks = list(core.MARK_SPAN_RE.finditer(new_text))
    lasts = list(core.LAST_SPAN_RE.finditer(new_text))
    li = 0
    for i, m in enumerate(marks):
        while li < len(lasts) and lasts[li].start() < m.end():
            li += 1
        if li >= len(lasts):
            continue
        start, end = m.end(), lasts[li].start()
        li += 1
        if end <= start:
            continue
        try:
            cursor = text.createTextCursor()
            cursor.gotoStart(False)
            cursor.goRight(start, False)
            cursor.goRight(end - start, True)
            cursor.setPropertyValue("CharEscapement", 33 if superscript else 0)
        except Exception:
            pass  # cosmetic only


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