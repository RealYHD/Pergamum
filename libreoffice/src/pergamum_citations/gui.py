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