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


if __name__ == '__main__':
    unittest.main()