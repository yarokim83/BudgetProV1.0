import copy
import json
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from storage import BudgetStore, DEFAULT_NAMES, application_dir, migrate, validate


class StorageTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / 'budget_config.json'
        self.store = BudgetStore(self.path)

    def test_legacy_migration_preserves_original(self):
        legacy = self.path.with_name('legacy.json')
        raw = {'accounts': DEFAULT_NAMES, 'entries': {DEFAULT_NAMES[0]: {'budget': '2000', 'exec': '1001'}}}
        legacy.write_text(json.dumps(raw), encoding='utf-8')
        result = BudgetStore(self.path, [legacy]).load()
        self.assertTrue(result['ok'])
        self.assertEqual(result['data']['accounts'][0]['budget'], 2000)
        self.assertEqual(json.loads(legacy.read_text()), raw)
        self.assertTrue(self.path.with_suffix('.migration.json').exists())

    def test_load_does_not_rewrite(self):
        self.store.load()
        before = self.path.read_bytes()
        self.store.load()
        self.assertEqual(self.path.read_bytes(), before)

    def test_default_data_directory(self):
        with patch('storage.application_dir', return_value=Path(self.temp.name)):
            store = BudgetStore(legacy_paths=[])
            self.assertEqual(store.path, Path(self.temp.name) / 'Data' / 'budget_config.json')
            self.assertTrue(store.load()['ok'])

    def test_packaged_path_in_project_and_standalone(self):
        project = Path(self.temp.name)
        (project / 'BudgetPro.spec').touch()
        executable = project / 'dist' / 'BudgetPro' / 'BudgetPro.exe'
        with patch('storage.sys.frozen', True, create=True), patch('storage.sys.executable', str(executable)):
            self.assertEqual(application_dir(), project)
        standalone = project / 'portable' / 'BudgetPro.exe'
        with patch('storage.sys.frozen', True, create=True), patch('storage.sys.executable', str(standalone)):
            self.assertEqual(application_dir(), standalone.parent)

    def test_delete_rename_reorder_and_empty_survive_reload(self):
        data = self.store.load()['data']
        row = data['accounts'][2]
        row.update(name='Renamed', budget=123)
        data['accounts'] = [row]
        saved = self.store.save(data, data['revision'])
        self.assertTrue(saved['ok'])
        self.assertEqual(self.store.load()['data']['accounts'], [row])
        saved['data']['accounts'] = []
        self.assertTrue(self.store.save(saved['data'], saved['data']['revision'])['ok'])
        self.assertEqual(self.store.load()['data']['accounts'], [])

    def test_stale_revision_rejected(self):
        data = self.store.load()['data']
        self.assertTrue(self.store.save(data, data['revision'])['ok'])
        self.assertFalse(self.store.save(data, data['revision'])['ok'])

    def test_parallel_saves_have_one_winner(self):
        data = self.store.load()['data']
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: BudgetStore(self.path).save(data, data['revision']), range(2)))
        self.assertEqual(sum(result['ok'] for result in results), 1)

    def test_failed_replace_preserves_main_file(self):
        data = self.store.load()['data']
        before = self.path.read_bytes()
        with patch('storage.os.replace', side_effect=PermissionError('denied')):
            self.assertFalse(self.store.save(data, data['revision'])['ok'])
        self.assertEqual(self.path.read_bytes(), before)
        self.assertEqual(list(self.path.parent.glob('*.tmp')), [])

    def test_corruption_blocks_save_and_can_restore(self):
        data = self.store.load()['data']
        self.store.save(data, data['revision'])
        self.path.write_text('{bad', encoding='utf-8')
        self.assertFalse(self.store.load()['ok'])
        self.assertFalse(self.store.save(data, data['revision'])['ok'])
        self.assertEqual(self.path.read_text(), '{bad')
        self.assertTrue(self.store.restore()['ok'])
        self.assertEqual(next(self.path.parent.glob('*.damaged')).read_text(), '{bad')

    def test_malformed_legacy_does_not_create_new_file(self):
        legacy = self.path.with_name('legacy.json')
        legacy.write_text('{"entries": {"bad": null}}', encoding='utf-8')
        self.assertFalse(BudgetStore(self.path, [legacy]).load()['ok'])
        self.assertFalse(self.path.exists())

    def test_validation(self):
        data = self.store.load()['data']
        for value in [-1, 'abc', '1e6', 1.5, True, None, 1000000000000]:
            bad = copy.deepcopy(data)
            bad['accounts'][0]['budget'] = value
            with self.subTest(value=value), self.assertRaises(ValueError):
                validate(bad)
        for raw in [[], {'entries': []}, {'entries': {'bad': None}}, {'version': 3}]:
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                migrate(raw)


if __name__ == '__main__':
    unittest.main()
