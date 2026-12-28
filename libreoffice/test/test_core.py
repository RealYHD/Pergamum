import os, sys, unittest

BASE = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'src'))
if BASE not in sys.path:
    sys.path.insert(0, BASE)

from pergamum_citations import core  # type: ignore


class TestCore(unittest.TestCase):
    def test_encode_decode_roundtrip(self):
        keys = ['abc', 'def']
        mark = core.encode_mark(keys)
        self.assertIsInstance(mark, str)
        res = core.find_marks(mark)
        self.assertEqual(res, [keys])

    def test_unicode_and_separator_in_key(self):
        keys = ['a\u00e9b', 'x|y']
        mark = core.encode_mark(keys)
        self.assertEqual(core.find_marks(mark), [keys])

    def test_find_marks_mixed_text(self):
        keys1 = ['k1', 'k2']
        keys2 = ['k3']
        text = 'intro ' + core.encode_mark(keys1) + ' middle ' + core.encode_mark(keys2) + ' end'
        found = core.find_marks(text)
        self.assertIn(keys1, found)
        self.assertIn(keys2, found)

    def test_build_bibliography_shape(self):
        entries = ['Smith, J. (2020). Title.', 'Jones, A. (2021). Other.']
        lines = core.build_bibliography(entries)
        self.assertIsInstance(lines, list)
        self.assertTrue(any(core.encode_bibliography_marker() in l for l in lines))
        self.assertTrue(any('References' in l for l in lines))
        for e in entries:
            self.assertTrue(any(e in l for l in lines))

    def test_encode_bibliography_marker_single_line(self):
        m = core.encode_bibliography_marker()
        self.assertIsInstance(m, str)
        self.assertNotIn('\n', m)

    def test_replace_bibliography_appends_then_replaces(self):
        text = 'Body ' + core.encode_mark(['k1']) + ' text.'
        first = core.replace_bibliography(text, ['Entry A (2020).'])
        self.assertIn('Entry A (2020).', first)
        self.assertIn(core.encode_bibliography_marker(), first)
        second = core.replace_bibliography(first, ['Entry B [1] (2021).'])
        self.assertNotIn('Entry A', second)
        self.assertIn('Entry B [1] (2021).', second)
        self.assertEqual(second.count(core.encode_bibliography_marker()), 1)
        self.assertTrue(core.find_marks(second))

    def test_find_markup_spans_covers_marks_and_marker(self):
        mark = core.encode_mark(['k1', 'k2'])
        text = 'Body ' + mark + ' mid.\n' + core.encode_bibliography_marker() + '\n'
        spans = core.find_markup_spans(text)
        self.assertEqual(len(spans), 2)
        self.assertEqual(text[spans[0][0]:spans[0][1]], mark)
        self.assertEqual(
            text[spans[1][0]:spans[1][1]], core.encode_bibliography_marker()
        )

    def test_find_markup_spans_empty(self):
        self.assertEqual(core.find_markup_spans('plain text'), [])
        self.assertEqual(core.find_markup_spans(None), [])

    def test_replace_inline_idempotent(self):
        mark = core.encode_mark(['k1'])
        doc = 'A ' + mark + ' B'
        once = core.replace_inline(doc, ['(K1, 2020)'])
        self.assertEqual(
            once,
            'A ' + mark + '(K1, 2020)' + core.encode_last('(K1, 2020)') + ' B',
        )
        twice = core.replace_inline(once, ['[1]'])
        self.assertEqual(
            twice, 'A ' + mark + '[1]' + core.encode_last('[1]') + ' B'
        )
        # hand-added mark without envelope gets one appended
        fresh = core.replace_inline('A ' + mark, ['(X)'])
        self.assertIn('A ' + mark + '(X)' + core.encode_last('(X)'), fresh)

    def test_find_bibliography_span_structural_ignores_heading_edits(self):
        block = "\n".join(
            core.build_bibliography(['Entry A (2020).'], heading='Bibliography')
        )
        text = 'Body text.\n' + block
        span = core.find_bibliography_span(text, 'References')
        self.assertIsNotNone(span)
        self.assertEqual(text[span[0]:span[1]], block)

    def test_find_bibliography_span_legacy_and_renamed_heading(self):
        marker = core.encode_bibliography_marker()
        legacy = 'Body\nReferences\nEntry A\n\n' + marker
        span = core.find_bibliography_span(legacy)
        self.assertEqual(legacy[span[0]:span[0] + 10], 'References')
        self.assertEqual(span[1], len(legacy))
        # Renamed headings predate start markers: the legacy fallback can
        # only see the newline boundary (documented limitation; the
        # structural path above covers every block a refresh has written).
        renamed = 'Body\nWorks Cited\nEntry A\n\n' + marker
        span = core.find_bibliography_span(renamed)
        self.assertEqual(renamed[span[0]:span[1]], marker)

    def test_find_bibliography_span_none_without_marker(self):
        self.assertIsNone(core.find_bibliography_span('no block here'))


if __name__ == '__main__':
    unittest.main()
