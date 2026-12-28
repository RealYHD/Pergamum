"""Unit tests for pergamum_citations.gui (headless; no display needed).

`uno` is stubbed before import so uno_glue loads without LibreOffice, and
tkinter is stubbed via sys.modules, so the dialog paths are exercised
without a display.
"""

import sys
import types
import unittest
from unittest import mock

_uno = types.ModuleType("uno")
sys.modules.setdefault("uno", _uno)

from pergamum_citations import gui  # noqa: E402


class FakeRoot:
    def __init__(self):
        self.destroyed = False

    def withdraw(self):
        pass

    def destroy(self):
        self.destroyed = True


def fake_tkinter(answers):
    """answers: queue of return values for simpledialog.askstring."""
    tk = types.ModuleType("tkinter")
    tk.Tk = lambda: FakeRoot()

    class SimpleDialog:
        @staticmethod
        def askstring(*args, **kwargs):
            return answers.pop(0)

    class MessageBox:
        shown = []

        @staticmethod
        def showinfo(*args, **kwargs):
            MessageBox.shown.append(args)

        @staticmethod
        def showerror(*args, **kwargs):
            MessageBox.shown.append(args)

    tk.simpledialog = SimpleDialog
    tk.messagebox = MessageBox
    return tk


class GuiTests(unittest.TestCase):
    def test_style_cycle_advances_and_refreshes(self):
        with (
            mock.patch.object(gui.uno_glue, "get_style", return_value="apa"),
            mock.patch.object(gui.uno_glue, "set_style") as set_style,
            mock.patch.object(gui.uno_glue, "refresh_bibliography") as refresh,
        ):
            gui.pergamum_style_cycle()
        set_style.assert_called_once_with("ieee")
        refresh.assert_called_once_with()

    def test_style_cycle_wraps(self):
        with (
            mock.patch.object(gui.uno_glue, "get_style", return_value="nature"),
            mock.patch.object(gui.uno_glue, "set_style") as set_style,
            mock.patch.object(gui.uno_glue, "refresh_bibliography"),
        ):
            gui.pergamum_style_cycle()
        set_style.assert_called_once_with("apa")

    def test_refresh_delegates(self):
        with mock.patch.object(
            gui.uno_glue, "refresh_bibliography", return_value="ieee"
        ) as refresh:
            self.assertEqual(gui.pergamum_refresh(), "ieee")
        refresh.assert_called_once_with()

    def test_refresh_surfaces_error_without_raising(self):
        with (
            mock.patch.object(
                gui.uno_glue,
                "refresh_bibliography",
                side_effect=RuntimeError("boom"),
            ),
            mock.patch.object(gui, "_fail") as fail,
        ):
            self.assertFalse(gui.pergamum_refresh())
        fail.assert_called_once()

    def test_insert_parses_keys(self):
        sys.modules["tkinter"] = fake_tkinter([" key-1 , key-2,, "])
        with mock.patch.object(
            gui.uno_glue, "insert_citation", return_value=True
        ) as insert:
            self.assertTrue(gui.pergamum_insert())
        insert.assert_called_once_with(["key-1", "key-2"])

    def test_insert_cancelled_is_noop(self):
        sys.modules["tkinter"] = fake_tkinter([None])
        with mock.patch.object(gui.uno_glue, "insert_citation") as insert:
            self.assertFalse(gui.pergamum_insert())
        insert.assert_not_called()

    def test_settings_saves_trimmed_values(self):
        sys.modules["tkinter"] = fake_tkinter(
            [" https://pergamum.example ", " pgt_abc ", " ieee "]
        )
        with (
            mock.patch.object(
                gui.config,
                "load",
                return_value={"server_url": "http://localhost:5173"},
            ),
            mock.patch.object(gui.config, "save") as save,
        ):
            self.assertTrue(gui.pergamum_settings())
        save.assert_called_once_with(
            {
                "server_url": "https://pergamum.example",
                "token": "pgt_abc",
                "style": "ieee",
            }
        )

    def test_status_shows_info(self):
        sys.modules["tkinter"] = fake_tkinter([])
        with mock.patch.object(
            gui.uno_glue,
            "status",
            return_value={
                "server_url": "http://localhost:5173",
                "style": "apa",
                "token_configured": True,
                "marks": 3,
            },
        ):
            gui.pergamum_status()
        self.assertTrue(sys.modules["tkinter"].messagebox.shown)


if __name__ == "__main__":
    unittest.main()
