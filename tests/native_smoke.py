"""Exercise the real WebView bridge using temporary data, then close the window."""
import json
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import webview
from main import BudgetApi
from storage import BudgetStore


def main():
    failures = []
    with tempfile.TemporaryDirectory() as directory:
        store = BudgetStore(Path(directory) / 'budget_config.json')
        window = webview.create_window(
            'BudgetPro integration test',
            str(Path(__file__).resolve().parents[1] / 'ui' / 'index.html'),
            js_api=BudgetApi(store), width=1080, height=800,
        )

        def check():
            try:
                deadline = time.monotonic() + 25
                while time.monotonic() < deadline:
                    try:
                        ready = window.evaluate_js("document.querySelectorAll('.card').length === 5")
                        if ready:
                            break
                    except Exception:
                        pass
                    time.sleep(0.2)
                else:
                    raise AssertionError('WebView bridge did not initialize')
                window.evaluate_js("""
                    document.querySelector('.amount').value = '2000';
                    document.querySelector('.amount').dispatchEvent(new Event('input'));
                    document.getElementById('save').click();
                """)
                deadline = time.monotonic() + 10
                while time.monotonic() < deadline:
                    data = store.load()
                    if data['ok'] and data['data']['accounts'][0]['budget'] == 2000:
                        break
                    time.sleep(0.2)
                else:
                    raise AssertionError('Bridge save did not reach disk')
                assert store.backup.exists()
                print(json.dumps({'native_bridge': 'passed', 'cards': 5, 'persisted_budget': 2000}))
            except Exception as error:
                failures.append(str(error))
            finally:
                window.destroy()

        webview.start(check)
    if failures:
        raise RuntimeError('; '.join(failures))


if __name__ == '__main__':
    main()
