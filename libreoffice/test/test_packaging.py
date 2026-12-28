"""Structural tests for the add-on dispatch wiring.

Today's silent-dispatch failure (Python script URLs never executing) lived in
packaging metadata, invisible to unit tests of the functions themselves. These
tests tie the three wiring pieces together: Addons.xcu service URLs, the
job's action dispatch, and the manifest's UNO-component registration.
"""

import ast
import os
import unittest
import xml.etree.ElementTree as ET

HERE = os.path.abspath(os.path.dirname(__file__))
SRC = os.path.abspath(os.path.join(HERE, '..', 'src'))


def xcu_actions():
    tree = ET.parse(os.path.join(SRC, 'Addons.xcu'))
    actions = set()
    for node in tree.iter():
        value = node.text or ''
        if 'service:org.pergamum.citations.Job?' in value:
            actions.add(value.split('?', 1)[1].strip())
    return actions


def dispatched_actions():
    """String literals compared against in PergamumJob._gui_action."""
    source = open(os.path.join(SRC, 'pergamum_citations', 'jobs.py')).read()
    tree = ast.parse(source)
    actions = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.FunctionDef) and node.name == '_gui_action':
            for sub in ast.walk(node):
                if (
                    isinstance(sub, ast.Compare)
                    and isinstance(sub.left, ast.Name)
                    and sub.left.id == 'action'
                ):
                    actions.update(
                        c.value for c in sub.comparators
                        if isinstance(c, ast.Constant) and isinstance(c.value, str)
                    )
    return actions


class DispatchWiringTests(unittest.TestCase):
    def test_xcu_actions_are_all_dispatched_by_the_job(self):
        actions = xcu_actions()
        self.assertTrue(actions, 'no service URLs found in Addons.xcu')
        self.assertTrue(actions <= dispatched_actions(), actions - dispatched_actions())

    def test_manifest_registers_the_job_as_a_python_uno_component(self):
        manifest = open(os.path.join(SRC, 'META-INF', 'manifest.xml')).read()
        self.assertIn('application/vnd.sun.star.uno-component', manifest)
        self.assertIn('jobs.py', manifest)

    def test_every_service_action_resolves_in_the_job_source(self):
        # belt-and-braces: the literal must exist in jobs.py at all
        source = open(os.path.join(SRC, 'pergamum_citations', 'jobs.py')).read()
        for action in xcu_actions():
            self.assertIn('"%s"' % action, source)


if __name__ == '__main__':
    unittest.main()