import os, sys, unittest
from unittest.mock import patch, MagicMock

BASE = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'src'))
if BASE not in sys.path:
    sys.path.insert(0, BASE)

from pergamum_citations import server  # type: ignore


class TestServer(unittest.TestCase):
    def _patch_transport(self):
        resp = MagicMock()
        resp.read.return_value = b'{"ok": true}'
        resp.__enter__ = lambda s: s
        resp.__exit__ = lambda s, *a: False
        return patch('urllib.request.urlopen', return_value=resp)

    def test_render_payload(self):
        with self._patch_transport():
            out = server.render(['k1'], 'apa', 'html', 'http://localhost:5173', 'tok')
        self.assertIsInstance(out, dict)

    def test_search_refs_payload(self):
        with self._patch_transport():
            out = server.search_refs('foo', 'http://localhost:5173', 'tok')
        self.assertIsInstance(out, dict)

    def test_list_styles_payload(self):
        with self._patch_transport():
            out = server.list_styles('http://localhost:5173', 'tok')
        self.assertIsInstance(out, dict)


if __name__ == '__main__':
    unittest.main()
