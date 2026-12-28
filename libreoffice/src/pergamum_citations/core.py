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


MARK_SPAN_RE = re.compile(r"\[" + MARK_PREFIX + r"(.*?)" + MARK_SUFFIX + r"\]")
MARKER_SPAN_RE = re.compile(re.escape("<!-- {} -->".format(BIB_MARKER)))
LAST_PREFIX = "PERGAMUM-LAST:"
LAST_SPAN_RE = re.compile(r"\[" + LAST_PREFIX + r"(.*?)" + MARK_SUFFIX + r"\]")


def find_markup_spans(text):
    """(start, end) offsets of every visible markup span: marks, LAST
    envelopes and the bibliography marker. Used to apply hidden-text
    formatting."""
    spans = []
    text = text or ""
    for regex in (MARK_SPAN_RE, LAST_SPAN_RE, MARKER_SPAN_RE):
        for m in regex.finditer(text):
            spans.append((m.start(), m.end()))
    return spans


def encode_last(citation):
    """Hidden envelope delimiting one rendered inline citation."""
    return "[{}{}{}]".format(
        LAST_PREFIX, json.dumps(str(citation), ensure_ascii=False), MARK_SUFFIX
    )


def replace_inline(text, citations):
    """Swap each mark's visible inline citation for citations[i].

    The visible text lives between a mark and its hidden LAST envelope; the
    envelope is rewritten every time, so repeated refreshes replace instead
    of duplicating. Marks without an envelope (hand-added) get one appended.
    """
    text = text or ""
    marks = list(MARK_SPAN_RE.finditer(text))
    if not marks:
        return text
    lasts = list(LAST_SPAN_RE.finditer(text))
    out = []
    pos = 0
    li = 0
    for i, m in enumerate(marks):
        next_start = marks[i + 1].start() if i + 1 < len(marks) else len(text)
        while li < len(lasts) and lasts[li].start() < m.end():
            li += 1
        last = None
        if li < len(lasts) and lasts[li].start() < next_start:
            last = lasts[li]
            li += 1
        citation = str(citations[i]) if i < len(citations) else ""
        out.append(text[pos:m.end()])
        out.append(citation)
        out.append(encode_last(citation))
        pos = last.end() if last is not None else m.end()
    out.append(text[pos:])
    return "".join(out)


def find_mark_spans(text):
    """(start, end, keys) for every citation mark, in document order."""
    out = []
    for m in MARK_SPAN_RE.finditer(text or ""):
        try:
            val = json.loads(m.group(1))
        except (json.JSONDecodeError, ValueError):
            continue
        if isinstance(val, list):
            out.append((m.start(), m.end(), [str(x) for x in val]))
    return out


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
