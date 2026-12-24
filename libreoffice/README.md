# Pergamum Citations — LibreOffice add-on (Phase 6)

In-LO UNO extension (Zotero-style, per the Phase 6 design decision): citation
marks and the bibliography live **inside the .odt document**; the extension
talks to your Pergamum server over HTTPS when inserting or refreshing.

## Install

1. `./build-oxt.sh` → `dist/pergamum-citations.oxt`
2. LibreOffice → Tools → Extension Manager → Add → pick the .oxt → restart LO.

## Settings

The extension reads `pergamum-citations.json` from your LO user profile
(`~/.config/libreoffice/4/user/pergamum-citations.json`):

```json
{
  "server_url": "http://localhost:5173",
  "token": "pgt_…",
  "style": "apa"
}
```

Create the token in Pergamum → Settings → Personal access tokens.

## Using it

The extension registers the UNO job service `org.pergamum.citations.Job`.
From any Basic or Python macro (Tools → Macros), or from APSO:

```python
from com.sun.star.beans import PropertyValue
job = uno.getComponentContext().ServiceManager.createInstanceWithContext(
    "org.pergamum.citations.Job", uno.getComponentContext())

def pv(name, value):
    p = PropertyValue(); p.Name = name; p.Value = value; return p

job.trigger([pv("Action", "insert"), pv("Keys", "key1,key2")])  # mark at cursor
job.trigger([pv("Action", "refresh")])                          # re-render bibliography
job.trigger([pv("Action", "style"), pv("Style", "ieee")])       # switch style
job.trigger([pv("Action", "status")])                           # diagnostics dict
```

`insert` puts an encoded mark at the view cursor; `refresh` re-renders every
mark in the document via `POST /api/csl/render` and replaces the bibliography
block (heading line … marker) or appends one at the end; `style` persists the
style id for subsequent refreshes.

## Gate

`/usr/bin/python3 libreoffice/gate/run_gate.py` (needs the dev server on
:5173 and the system python with python3-uno): builds a fixture .odt with two
marks, renders APA, saves, reopens, switches to IEEE, refreshes in-document,
reopens and asserts the bibliography changed and marks survived. Exits 0 with
`GATE OK`.

Unit tests: `/usr/bin/python3 -m unittest discover -s libreoffice/test -t libreoffice`.

Compile check: `python3 -m compileall src`.

## v1 limitations

- No toolbar/menu item yet (polish for v1.1): functionality is reachable via
  the job service above. The Phase 6 gate does not require a toolbar.
- Citation marks are visible encoded placeholders (`[PERGAMUM-CITE:[…]:END]`)
  in the document text; prettier visible-citation rendering is a later polish.