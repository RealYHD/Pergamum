"""Unit tests for pergamum_citations.uno_glue formatting helpers.

`uno` is stubbed; the cursor objects are fakes that record the ranges and
properties the glue applies, so pairing bugs (e.g. a superscript guard that
skips every mark) fail here instead of on-screen.
"""

import os
import sys
import types
import unittest

sys.modules.setdefault("uno", types.ModuleType("uno"))

BASE = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'src'))
if BASE not in sys.path:
    sys.path.insert(0, BASE)

from pergamum_citations import core, uno_glue  # noqa: E402


class FakeCursor:
    def __init__(self, recorder):
        self._rec = recorder
        self.pos = 0
        self.sel = None

    def gotoStart(self, absorb):
        self.pos = 0

    def goRight(self, n, select):
        if select:
            self.sel = (self.pos, self.pos + n)
        self.pos += n

    def setPropertyValue(self, name, value):
        self._rec.append((self.sel, name, value))


class FakeText:
    def __init__(self):
        self.recorder = []

    def createTextCursor(self):
        return FakeCursor(self.recorder)


class GlueFormattingTests(unittest.TestCase):
    def test_apply_superscript_raises_the_visible_citation_range(self):
        mark = core.encode_mark(['k1'])
        last = core.encode_last('(1)')
        new_text = 'A ' + mark + '(1)' + last + ' B'
        text = FakeText()
        uno_glue._apply_superscript(text, new_text, True)
        start = new_text.index('(1)')
        end = new_text.index(last)
        self.assertEqual(text.recorder, [((start, end), 'CharEscapement', 33)])

    def test_apply_superscript_resets_when_style_is_not_superscript(self):
        mark = core.encode_mark(['k1'])
        last = core.encode_last('(Vaswani, 2017)')
        new_text = 'A ' + mark + '(Vaswani, 2017)' + last + ' B'
        text = FakeText()
        uno_glue._apply_superscript(text, new_text, False)
        start = new_text.index('(Vaswani, 2017)')
        end = new_text.index(last)
        self.assertEqual(text.recorder, [((start, end), 'CharEscapement', 0)])

    def test_hide_spans_covers_marks_and_last_envelopes(self):
        mark = core.encode_mark(['k1'])
        last = core.encode_last('(1)')
        new_text = 'A ' + mark + '(1)' + last + ' B'
        text = FakeText()
        uno_glue._hide_spans(text, new_text)
        expected = [
            (new_text.index(mark), new_text.index(mark) + len(mark)),
            (new_text.index(last), new_text.index(last) + len(last)),
        ]
        self.assertEqual(
            [(sel, name) for sel, name, _ in text.recorder],
            [(rng, 'CharHidden') for rng in expected],
        )
        self.assertTrue(all(value for _, _, value in text.recorder))


class InsertBibText:
    """Minimal XText fake: string storage + cursor insert/delete."""

    def __init__(self, s):
        self.s = s
        self.recorder = []

    def getString(self):
        return self.s

    def createTextCursor(self):
        return InsertBibCursor(self)

    def insertString(self, cursor, s, replace):
        if replace:
            start, end = cursor.sel
            self.s = self.s[:start] + s + self.s[end:]
        else:
            self.s = self.s[:cursor.pos] + s + self.s[cursor.pos:]


class InsertBibCursor:
    def __init__(self, text, pos=0):
        self._t = text
        self.pos = pos
        self.sel = None

    def gotoStart(self, absorb):
        self.pos = 0

    def goRight(self, n, select):
        if select:
            self.sel = (self.pos, self.pos + n)
        self.pos += n

    def setPropertyValue(self, name, value):
        self._t.recorder.append((self.sel, name, value))


class InsertBibDoc:
    def __init__(self, text, cursor_pos):
        self._t = text
        self._vc = types.SimpleNamespace(pos=cursor_pos)

    def getText(self):
        return self._t

    def getCurrentController(self):
        return types.SimpleNamespace(getViewCursor=lambda: self._vc)


class BibliographyPlacementTests(unittest.TestCase):
    def test_insert_bibliography_moves_block_to_cursor(self):
        from unittest import mock

        from pergamum_citations import uno_glue

        mark = core.encode_mark(['k1'])
        block = "\n".join(core.build_bibliography(['E1']))
        old = 'A ' + mark + ' B\n' + block
        text = InsertBibText(old)
        doc = InsertBibDoc(text, cursor_pos=2)
        with mock.patch.object(uno_glue, 'get_document', return_value=doc), \
                mock.patch.object(uno_glue, 'get_style', return_value='apa'), \
                mock.patch.object(uno_glue, '_settings',
                                  return_value=('http://u', 't')), \
                mock.patch.object(uno_glue.server, 'render',
                                  return_value={'bibliography': ['E1']}):
            self.assertTrue(uno_glue.insert_bibliography())
        self.assertTrue(text.s.startswith('A ' + block + '\n'))
        self.assertNotIn(block + '\n', text.s[len('A ' + block) + 1:])
        # hidden markup re-applied over the new placement
        self.assertTrue(
            any(sel and name == 'CharHidden' and value
                for sel, name, value in text.recorder)
        )


if __name__ == '__main__':
    unittest.main()