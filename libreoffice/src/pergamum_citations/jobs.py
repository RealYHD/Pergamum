"""UNO job entry point so the extension's functions are callable from macros/APSO.

LibreOffice loads python extensions listed in META-INF/manifest.xml; a module
that registers an XJobExecutor implementation becomes addressable as a UNO
service. Users invoke it from a Basic/Python macro or APSO, e.g.:

    smgr.createInstanceWithContext("org.pergamum.citations.Job", ctx)
        .trigger([PropertyValue("Action", "refresh")])

Actions: insert (Keys: comma-separated citation keys), refresh, style
(Style: style id), status.
"""

from com.sun.star.task import XJobExecutor  # noqa: F401
from com.sun.star.beans import PropertyValue  # noqa: F401
import uno
import unohelper

from pergamum_citations import config, uno_glue


def warm():
    """No-op so the scripting provider imports this module (registering the
    job service) before Basic's CreateUnoService looks for it."""
    return True


class PergamumJob(unohelper.Base, XJobExecutor):
    def __init__(self, ctx):
        self.ctx = ctx

    def trigger(self, args):
        actions = {}
        for arg in args or ():
            actions[arg.Name] = arg.Value
        action = actions.get("Action", "status")
        if action == "insert":
            keys = [k.strip() for k in str(actions.get("Keys", "")).split(",") if k.strip()]
            return uno_glue.insert_citation(keys)
        if action == "refresh":
            return uno_glue.refresh_bibliography(actions.get("Style"))
        if action == "style":
            uno_glue.set_style(str(actions.get("Style", "apa")))
            return True
        if action == "configure":
            cfg = config.load()
            url = actions.get("Keys")
            token = actions.get("Extra2")
            if url:
                cfg["server_url"] = str(url)
            if token:
                cfg["token"] = str(token)
            config.save(cfg)
            return True
        return uno_glue.status()


g_ImplementationHelper = unohelper.ImplementationHelper()
g_ImplementationHelper.addImplementation(
    PergamumJob, "org.pergamum.citations.Job", ("com.sun.star.task.Job",)
)