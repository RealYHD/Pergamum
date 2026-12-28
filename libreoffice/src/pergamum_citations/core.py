"""Pure logic for Pergamum citation markers and bibliography blocks."""

import json
import re

MARK_PREFIX = "PERGAMUM-CITE:"
MARK_SUFFIX = ":END"
MARK_RE = re.compile(r"PERGAMUM-CITE:(.*?):END")
BIB_MARKER = "PERGAMUM-BIBLIOGRAPHY"


def encode_mark(keys):
    payload = json.dumps(list(keys), separators=(",", ":"))
    return "[{}{}{}]".format(MARK_PREFIX, payload, MARK_SUFFIX)


def find_marks(text):
    out = []
    for m in MARK_RE.finditer(text or ""):
        try:
            val = json.loads(m.group(1))
        except (json.JSONDecodeError, ValueError):
            continue
        if isinstance(val, list):
            out.append([str(x) for x in val])
    return out


MARK_SPAN_RE = re.compile(r"\[" + MARK_PREFIX + r".*?" + MARK_SUFFIX + r"\]")
MARKER_SPAN_RE = re.compile(re.escape("<!-- {} -->".format(BIB_MARKER)))


def find_markup_spans(text):
    """(start, end) offsets of every visible markup span: marks and the
    bibliography marker. Used to apply hidden-text formatting."""
    spans = []
    text = text or ""
    for regex in (MARK_SPAN_RE, MARKER_SPAN_RE):
        for m in regex.finditer(text):
            spans.append((m.start(), m.end()))
    return spans


def encode_bibliography_marker():
    return "<!-- {} -->".format(BIB_MARKER)


def build_bibliography(entries, heading="References"):
    lines = [heading, ""]
    for e in entries:
        lines.append(e)
    lines.append("")
    lines.append(encode_bibliography_marker())
    return lines


def replace_bibliography(text, entries, heading="References"):
    """Replace the existing bibliography block (heading line .. marker line).

    Appends a new block at the end when the document has no marker yet.
    Returns the full new document text.
    """
    block = "\n".join(build_bibliography(entries, heading))
    marker = encode_bibliography_marker()
    marker_pos = (text or "").find(marker)
    if marker_pos == -1:
        return (text or "") + ("\n" if text else "") + block + "\n"
    start = (text or "").rfind(heading + "\n", 0, marker_pos)
    if start == -1:
        start = (text or "").rfind("\n", 0, marker_pos)
        start = start + 1 if start != -1 else 0
    end = marker_pos + len(marker)
    return text[:start] + block + "\n" + text[end:]
