"""GUI entry points for the Pergamum menu and toolbar.

Menu/toolbar items address these functions directly via Python script URLs
(``vnd.sun.star.script:pergamum_citations.gui.<func>?language=Python&location=application``).
Input dialogs use tkinter, which LibreOffice's system python provides on
Debian-based installs; all document work goes through uno_glue in-process,
so no Basic shim or UNO job service is involved in the GUI path.
"""

from pergamum_citations import config, uno_glue

STYLES = ("apa", "ieee", "mla", "nature")


def _tk_root():
    # Lazy import: headless LibreOffice has no X display, and module-level
    # tkinter imports would break every script-URL call in that mode.
    import tkinter as tk

    root = tk.Tk()
    root.withdraw()
    return root


def _fail(exc):
    """Surface errors: modal box when a display exists, else a log file."""
    import traceback

    msg = "".join(traceback.format_exception(exc))
    try:
        from tkinter import messagebox

        messagebox.showerror("Pergamum", msg)
    except Exception:
        with open("/tmp/pergamum-gui-last-error.txt", "w") as f:
            f.write(msg)


def pergamum_refresh():
    """Menu: rebuild the bibliography block from the document's marks."""
    try:
        return uno_glue.refresh_bibliography()
    except Exception as exc:
        _fail(exc)
        return False


def pergamum_style_cycle():
    """Menu: advance the citation style (apa -> ieee -> mla -> apa)."""
    current = uno_glue.get_style()
    try:
        index = STYLES.index(current)
    except ValueError:
        index = -1
    uno_glue.set_style(STYLES[(index + 1) % len(STYLES)])
    uno_glue.refresh_bibliography()


def pergamum_insert():
    """Menu: ask for citation keys and insert an encoded mark."""
    from tkinter import simpledialog

    root = _tk_root()
    try:
        raw = simpledialog.askstring(
            "Pergamum",
            "Citation keys (comma separated):",
            parent=root,
        )
    finally:
        root.destroy()
    if not raw:
        return False
    keys = [key.strip() for key in raw.split(",") if key.strip()]
    if not keys:
        return False
    return uno_glue.insert_citation(keys)


def pergamum_insert_bib():
    """Menu/toolbar: place (or move) the bibliography block at the cursor."""
    try:
        return uno_glue.insert_bibliography()
    except Exception as exc:
        _fail(exc)
        return False


def pergamum_settings():
    """Menu: edit server URL, API token and style; save to config."""
    from tkinter import messagebox, simpledialog

    settings = config.load()
    root = _tk_root()
    try:
        url = simpledialog.askstring(
            "Pergamum settings",
            "Server URL:",
            initialvalue=settings.get("server_url", ""),
            parent=root,
        )
        if url is None:
            return False
        token = simpledialog.askstring(
            "Pergamum settings",
            "API token (pgt_...):",
            initialvalue=settings.get("token", ""),
            parent=root,
        )
        if token is None:
            return False
        style = simpledialog.askstring(
            "Pergamum settings",
            "Style (apa, ieee, mla):",
            initialvalue=settings.get("style", "apa"),
            parent=root,
        )
        if style is None:
            return False
    finally:
        root.destroy()
    config.save(
        {
            "server_url": url.strip() or settings.get("server_url"),
            "token": token.strip(),
            "style": style.strip() or "apa",
        }
    )
    messagebox.showinfo("Pergamum", "Settings saved.")
    return True


def pergamum_search():
    """Menu/toolbar: reference search palette; inserts the selection at cursor.

    Runs a Tcl mainloop like the other dialogs (modal while open); the
    palette lists live /api/references hits and inserts on Enter or
    double-click.
    """
    try:
        import tkinter as tk

        from pergamum_citations import server

        cfg = config.load()
        root = _tk_root()
        win = tk.Toplevel(root)
        win.title("Pergamum search")
        win.geometry("440x320+240+160")
        entry = tk.Entry(win)
        entry.pack(fill="x", padx=6, pady=6)
        listbox = tk.Listbox(win)
        listbox.pack(fill="both", expand=True, padx=6)
        status = tk.Label(win, text="", anchor="w")
        status.pack(fill="x", padx=6, pady=(0, 6))
        state = {"refs": []}

        def refresh(_event=None):
            query = entry.get().strip()
            if not query:
                state["refs"] = []
                listbox.delete(0, "end")
                status.config(text="")
                return
            try:
                data = server.search_refs(query, cfg["server_url"], cfg["token"])
            except Exception as exc:
                state["refs"] = []
                status.config(text="search failed: {0}".format(exc))
                return
            refs = data if not isinstance(data, dict) else (
                data.get("rows") or data.get("references") or []
            )
            state["refs"] = refs
            listbox.delete(0, "end")
            for ref in refs:
                listbox.insert(
                    "end",
                    "{0} — {1}".format(ref.get("citationKey", "?"), ref.get("title", "")),
                )
            status.config(
                text="{0} result(s) — Enter inserts first, double-click inserts selection".format(
                    len(refs)
                )
            )

        def insert_selected(_event=None):
            if listbox.curselection():
                keys = [state["refs"][listbox.curselection()[0]]["citationKey"]]
            elif state["refs"]:
                keys = [state["refs"][0]["citationKey"]]
            else:
                return
            uno_glue.insert_citation(keys)
            _close()

        def _close():
            try:
                win.destroy()
            finally:
                root.destroy()

        entry.bind("<KeyRelease>", refresh)
        entry.bind("<Return>", insert_selected)
        listbox.bind("<Double-Button-1>", insert_selected)
        win.protocol("WM_DELETE_WINDOW", _close)
        win.mainloop()
        return True
    except Exception as exc:
        _fail(exc)
        return False


def pergamum_status():
    """Toolbar extra: show connection/config state in a message box."""
    from tkinter import messagebox

    info = uno_glue.status()
    messagebox.showinfo(
        "Pergamum",
        "Server: {server_url}\nStyle: {style}\nToken configured: {token_configured}\nCitation marks: {marks}".format(
            **info
        ),
    )