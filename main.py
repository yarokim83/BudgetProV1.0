import sys
from pathlib import Path

from storage import BudgetStore


class BudgetApi:
    def __init__(self, store):
        self._store = store
        self._pending = False

    def set_pending_changes(self, pending):
        self._pending = bool(pending)

    def load_all_data(self):
        result = self._store.load()
        if result['ok']:
            self._pending = False
        return result

    def save_all_data(self, data, revision):
        result = self._store.save(data, revision)
        if result['ok']:
            self._pending = False
        return result

    def restore_backup(self):
        result = self._store.restore()
        if result['ok']:
            self._pending = False
        return result


def main():
    try:
        import webview
    except ImportError:
        sys.exit('Install dependencies first: python -m pip install -r requirements.txt')

    root = Path(__file__).resolve().parent
    legacy_paths = [root / 'budget_config.json']
    if getattr(sys, 'frozen', False):
        legacy_paths.insert(0, Path(sys.executable).parent / 'budget_config.json')
    store = BudgetStore(legacy_paths=legacy_paths)
    api = BudgetApi(store)
    window = webview.create_window(
        title='BudgetPro 1.1', url=str(root / 'ui' / 'index.html'),
        js_api=api, width=1080, height=800,
        min_size=(360, 500), background_color='#f5f6f8',
    )
    def on_closing():
        if api._pending:
            return window.create_confirmation_dialog('BudgetPro', '\uc800\uc7a5\ud558\uc9c0 \uc54a\uc740 \ubcc0\uacbd\uc774 \uc788\uc2b5\ub2c8\ub2e4. \uc885\ub8cc\ud560\uae4c\uc694?')
        return True

    window.events.closing += on_closing
    webview.start(debug=False)


if __name__ == '__main__':
    main()
