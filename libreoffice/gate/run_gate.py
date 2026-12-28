#!/usr/bin/env python3
"""Phase 6 LibreOffice add-on end-to-end gate.

Prereqs: Pergamum dev server on :5173 with DB up; /usr/bin/python3.13
(system python with python3-uno). Run:  /usr/bin/python3 libreoffice/gate/run_gate.py
"""

import json
import os
import subprocess
import sys
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.abspath(os.path.join(HERE, "..", "src"))
sys.path.insert(0, SRC)

try:
    import uno  # noqa: F401
except ImportError:
    print(
        "FAIL: this interpreter cannot import uno. Use /usr/bin/python3 (system python with python3-uno).",
        file=sys.stderr,
    )
    sys.exit(2)

from pergamum_citations import core  # noqa: E402
from pergamum_citations import server as srv  # noqa: E402

BASE_URL = "http://localhost:5173"
PROFILE = "file:///tmp/pergamum-gate-profile"
ODT = "/tmp/pergamum-gate.odt"
SOFFICE = "/usr/bin/soffice"
OXT = os.path.abspath(os.path.join(HERE, "..", "dist", "pergamum-citations.oxt"))


def fail(msg):
    print("FAIL:", msg, file=sys.stderr)
    sys.exit(1)


def http(method, path, data=None, cookie=None, token=None):
    url = BASE_URL + path
    headers = {"Content-Type": "application/json"}
    if cookie:
        headers["Cookie"] = cookie
    if token:
        headers["Authorization"] = "Bearer " + token
    body = json.dumps(data).encode() if data is not None else None
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    with urllib.request.urlopen(req) as r:
        raw = r.read()
        return (json.loads(raw) if raw else {}), r.headers.get("Set-Cookie")


def set_text(text, new):
    cursor = text.createTextCursor()
    cursor.gotoStart(False)
    cursor.goRight(len(text.getString()), True)
    text.insertString(cursor, new, True)


def main():
    subprocess.run(["rm", "-rf", "/tmp/pergamum-gate-profile"], check=False)
    if os.path.exists(ODT):
        os.remove(ODT)
    if not os.path.exists(OXT):
        fail("missing packaged extension: " + OXT)
    subprocess.run(
        ["unopkg", "add", "-env:UserInstallation=" + PROFILE, OXT],
        check=False,
    )
    proc = subprocess.Popen(
        [
            SOFFICE,
            "--headless",
            "--nologo",
            "--nodefault",
            "-env:UserInstallation=" + PROFILE,
            "--accept=socket,host=localhost,port=2002;urp;",
        ]
    )

    ctx = None
    for _ in range(15):
        time.sleep(2)
        try:
            local = uno.getComponentContext()
            resolver = local.ServiceManager.createInstanceWithContext(
                "com.sun.star.bridge.UnoUrlResolver", local
            )
            ctx = resolver.resolve(
                "uno:socket,host=localhost,port=2002;urp;StarOffice.ComponentContext"
            )
            break
        except Exception:
            continue
    if ctx is None:
        proc.terminate()
        fail("could not connect to soffice UNO socket")

    desktop = ctx.ServiceManager.createInstanceWithContext(
        "com.sun.star.frame.Desktop", ctx
    )

    # throwaway user + PAT (Better Auth session cookie -> /api/tokens)
    email = "p6gate-{}@pergamum.test".format(int(time.time()))
    out, ck = http(
        "POST",
        "/api/auth/sign-up/email",
        {"email": email, "password": "P6-Gate-2026!", "name": "P6Gate"},
    )
    cookie = ck.split(";")[0] if ck else None
    tok, _ = http("POST", "/api/tokens", {"name": "gate"}, cookie=cookie)
    token = tok.get("plaintext")
    if not token:
        proc.terminate()
        fail("no plaintext token from POST /api/tokens")

    r1, _ = http(
        "POST",
        "/api/references",
        {
            "citationKey": "p6-gate-1",
            "title": "Gate Title One",
            "authors": ["Smith, J."],
            "year": 2020,
        },
        cookie=cookie,
        token=token,
    )
    r2, _ = http(
        "POST",
        "/api/references",
        {
            "citationKey": "p6-gate-2",
            "title": "Gate Title Two",
            "authors": ["Jones, A."],
            "year": 2021,
        },
        cookie=cookie,
        token=token,
    )
    id1 = r1.get("id") or r1.get("reference", {}).get("id")
    id2 = r2.get("id") or r2.get("reference", {}).get("id")
    if not id1 or not id2:
        proc.terminate()
        fail("reference creation failed: {} / {}".format(r1, r2))

    try:
        doc = desktop.loadComponentFromURL("private:factory/swriter", "_blank", 0, ())
        text = doc.getText()
        body = "Intro paragraph. " + core.encode_mark(["p6-gate-1"]) + " and " + core.encode_mark(["p6-gate-2"]) + "."
        set_text(text, body)

        apa = srv.render(["p6-gate-1", "p6-gate-2"], "apa", "text", BASE_URL, token)
        apa_entries = apa.get("bibliography") or []
        if len(apa_entries) < 2:
            fail("APA render returned {} entries".format(len(apa_entries)))
        set_text(text, core.replace_bibliography(text.getString(), apa_entries))
        doc.storeAsURL("file://" + ODT, ())
        doc.close(True)

        doc2 = desktop.loadComponentFromURL("file://" + ODT, "_blank", 0, ())
        t2 = doc2.getText().getString()
        marks = core.find_marks(t2)
        if len(marks) < 2:
            fail("marks did not round-trip through .odt save/reopen")
        if "Gate Title One" not in t2 or "Gate Title Two" not in t2:
            fail("APA bibliography entries missing after reopen")

        ieee = srv.render(["p6-gate-1", "p6-gate-2"], "ieee", "text", BASE_URL, token)
        ieee_entries = ieee.get("bibliography") or []
        if ieee_entries == apa_entries:
            fail("IEEE bibliography identical to APA")
        set_text(doc2.getText(), core.replace_bibliography(t2, ieee_entries))
        doc2.store()
        doc2.close(True)

        doc3 = desktop.loadComponentFromURL("file://" + ODT, "_blank", 0, ())
        t3 = doc3.getText().getString()
        if len(core.find_marks(t3)) < 2:
            fail("marks lost after style-switch refresh")
        if "[1]" not in t3 and "J. Smith" not in t3:
            fail("IEEE formatting not present in refreshed document")
        if "Smith, J. (2020)" in t3:
            fail("APA bibliography still present after switch to IEEE")
        doc3.close(True)

        # Inline notation through the real refresh path (idempotent across
        # style switches): visible citation sits between mark and LAST envelope.
        from pergamum_citations import config as cfgmod
        from pergamum_citations import uno_glue

        class RemoteUno:
            """External process: point the glue at the remote office context."""

            @staticmethod
            def getComponentContext():
                return ctx

        uno_glue.uno = RemoteUno()
        cfgmod.load = lambda: {"server_url": BASE_URL, "token": token, "style": "apa"}
        doc4 = desktop.loadComponentFromURL("file://" + ODT, "_blank", 0, ())
        uno_glue.refresh_bibliography()
        t4 = doc4.getText().getString()
        visible4 = t4.replace(core.encode_last("(Smith, 2020)"), "")
        if visible4.count("(Smith, 2020)") != 1:
            fail("inline APA citation missing/duplicated after refresh")
        cfgmod.load = lambda: {"server_url": BASE_URL, "token": token, "style": "nature"}
        uno_glue.refresh_bibliography()
        t5 = doc4.getText().getString()
        if "(Smith, 2020)" in t5:
            fail("old inline citation survived style switch")
        nat = srv.render(
            ["p6-gate-1", "p6-gate-2"], "nature", "text", BASE_URL, token,
            marks=[["p6-gate-1"], ["p6-gate-2"]],
        )
        if not nat.get("superscript"):
            fail("nature style not flagged superscript")

        # Bibliography placement: move the block mid-document, then confirm
        # a refresh re-anchors at the marker instead of appending at end.
        uno_glue.insert_bibliography("apa", at=5)
        t6 = doc4.getText().getString()
        span6 = core.find_bibliography_span(t6)
        if span6 is None or span6[0] != 5:
            fail(
                "bibliography block not placed at offset 5 (span=%s)" % (span6,)
            )
        uno_glue.refresh_bibliography()
        t7 = doc4.getText().getString()
        span7 = core.find_bibliography_span(t7)
        if span7 is None or span7[0] != 5:
            fail("refresh moved the bibliography block (span=%s)" % (span7,))
        if "Gate Title One" not in t7:
            fail("bibliography entries missing after placed refresh")

        # Packaged-extension dispatch: the .oxt installed into the gate
        # profile must answer service URLs through the real job service,
        # exactly like the menu/toolbar items do.
        job = ctx.ServiceManager.createInstanceWithContext(
            "org.pergamum.citations.Job", ctx
        )
        job.trigger("pergamumInsertBib")
        t8 = doc4.getText().getString()
        span8 = core.find_bibliography_span(t8)
        if span8 is None or span8[0] == 5:
            fail(
                "packaged pergamumInsertBib dispatch did not move the block"
            )
        if "Gate Title One" not in t8 and "Vaswani" not in t8:
            fail(
                "packaged dispatch produced no bibliography entries; "
                "span8=%s; head=%r" % (span8, t8[:300])
            )
        job.trigger("pergamumRefresh")
        t9 = doc4.getText().getString()
        if core.find_bibliography_span(t9) is None:
            fail("packaged refresh lost the bibliography block")
        doc4.close(True)
    finally:
        http("DELETE", "/api/references/" + str(id1), None, cookie=cookie, token=token)
        http("DELETE", "/api/references/" + str(id2), None, cookie=cookie, token=token)
        proc.terminate()

    print("GATE OK")


if __name__ == "__main__":
    main()