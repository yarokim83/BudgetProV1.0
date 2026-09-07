import copy
import json
import os
import re
import sys
import tempfile
import threading
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

MAX_AMOUNT = 999_999_999_999
DEFAULT_NAMES = [
    '\uc7a5\ube44 \uc790\uc7ac\ube44_QC \uc608\uc0b0',
    '\uc7a5\ube44 \uc790\uc7ac\ube44_ARMGC \uc608\uc0b0',
    '\uc7a5\ube44 \uc678\uc8fc\uc218\ub9ac_QC \uc608\uc0b0',
    '\uc7a5\ube44 \uc678\uc8fc\uc218\ub9ac_ARMGC \uc608\uc0b0',
    '\ub3d9\ub825\ube44_\uc724\ud65c\uc720 \uc608\uc0b0',
]
OLD_NAME = '\ub3d9\ub825\ube44_\uc724\ud65c\uc720'


def application_dir():
    if not getattr(sys, 'frozen', False):
        return Path(__file__).resolve().parent
    executable_dir = Path(sys.executable).resolve().parent
    project = executable_dir.parent.parent
    if executable_dir.parent.name == 'dist' and (project / 'BudgetPro.spec').is_file():
        return project
    return executable_dir


def amount(value):
    if isinstance(value, bool) or not re.fullmatch(r'[0-9]+', str(value)):
        raise ValueError('Amounts must be nonnegative whole won.')
    number = int(value)
    if number > MAX_AMOUNT:
        raise ValueError('Amount exceeds 999,999,999,999 won.')
    return number


def account_name(value):
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > 80:
        raise ValueError('Account names must contain 1-80 characters.')
    return value.strip()


def validate(data):
    if not isinstance(data, dict) or data.get('version') != 2:
        raise ValueError('Unsupported data format.')
    if not isinstance(data.get('accounts'), list) or len(data['accounts']) > 200:
        raise ValueError('Accounts must be a list of at most 200 items.')
    records, ids, names = [], set(), set()
    for row in data['accounts']:
        if not isinstance(row, dict):
            raise ValueError('Invalid account record.')
        key = row.get('id')
        name = account_name(row.get('name'))
        if not isinstance(key, str) or not re.fullmatch(r'[a-zA-Z0-9-]{1,80}', key):
            raise ValueError('Invalid account ID.')
        if key in ids or name in names:
            raise ValueError('Duplicate account ID or name.')
        ids.add(key)
        names.add(name)
        records.append(dict(id=key, name=name, budget=amount(row.get('budget')),
                            exec=amount(row.get('exec'))))
    return dict(version=2, accounts=records)


def migrate(raw):
    if not isinstance(raw, dict):
        raise ValueError('Configuration must be an object.')
    if 'version' in raw:
        return validate(raw)
    entries = raw.get('entries', raw)
    names = raw.get('accounts', DEFAULT_NAMES) if 'entries' in raw else DEFAULT_NAMES
    if not isinstance(entries, dict) or not isinstance(names, list):
        raise ValueError('Invalid legacy configuration.')
    normalized = {}
    for name, values in entries.items():
        name = account_name(name)
        if name == OLD_NAME and DEFAULT_NAMES[-1] in entries:
            continue
        normalized[DEFAULT_NAMES[-1] if name == OLD_NAME else name] = values
    all_names = []
    for name in [*names, *normalized]:
        name = account_name(name)
        name = DEFAULT_NAMES[-1] if name == OLD_NAME else name
        if name not in all_names:
            all_names.append(name)
    rows = []
    for name in all_names:
        values = normalized.get(name, dict(budget=0, exec=0))
        if not isinstance(values, dict):
            raise ValueError('Invalid amounts for account: ' + name)
        rows.append(dict(id=uuid.uuid4().hex, name=name,
                         budget=amount(values.get('budget', 0)),
                         exec=amount(values.get('exec', 0))))
    return validate(dict(version=2, accounts=rows))


def atomic_write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=path.name + '.', suffix='.tmp', dir=path.parent)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as stream:
            json.dump(data, stream, ensure_ascii=False, indent=2)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


class BudgetStore:
    def __init__(self, path=None, legacy_paths=None):
        base = application_dir()
        self.path = Path(path) if path else base / 'Data' / 'budget_config.json'
        self.backup = self.path.with_suffix('.json.bak')
        if legacy_paths is None and path is None:
            old_data = Path(os.environ.get('APPDATA', Path.home() / '.config')) / 'BudgetPro'
            legacy_paths = [old_data / 'budget_config.json', base / 'budget_config.json']
        self.legacy_paths = list(legacy_paths or ())
        self._lock = threading.RLock()

    @contextmanager
    def _transaction(self):
        # Serialize revisions and file replacement across app processes as well as threads.
        with self._lock:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            with self.path.with_suffix('.lock').open('a+b') as lock:
                lock.seek(0, 2)
                if lock.tell() == 0:
                    lock.write(b'0')
                    lock.flush()
                lock.seek(0)
                if os.name == 'nt':
                    import msvcrt
                    msvcrt.locking(lock.fileno(), msvcrt.LK_LOCK, 1)
                else:
                    import fcntl
                    fcntl.flock(lock, fcntl.LOCK_EX)
                try:
                    yield
                finally:
                    lock.seek(0)
                    if os.name == 'nt':
                        msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)
                    else:
                        fcntl.flock(lock, fcntl.LOCK_UN)

    def _read(self, path):
        with path.open(encoding='utf-8-sig') as stream:
            return json.load(stream)

    def _document(self, data):
        return dict(**validate(data), revision=uuid.uuid4().hex,
                    updated_at=datetime.now(timezone.utc).isoformat())

    def _ensure(self):
        if not self.path.exists():
            if self.backup.exists():
                raise ValueError('Main file is missing. Restore the backup.')
            legacy = next((Path(p) for p in self.legacy_paths if Path(p).exists()), None)
            raw = self._read(legacy) if legacy else {}
            data = self._document(migrate(raw))
            if legacy:
                atomic_write(self.path.with_suffix('.migration.json'), raw)
            atomic_write(self.path, data)
        raw = self._read(self.path)
        validated = migrate(raw)
        if raw.get('version') != 2 or not isinstance(raw.get('revision'), str):
            atomic_write(self.path.with_suffix('.migration.json'), raw)
            raw = self._document(validated)
            atomic_write(self.path, raw)
        return dict(**validated, revision=raw['revision'], updated_at=raw.get('updated_at'))

    def _failure(self, error):
        return dict(ok=False, error=str(error), can_restore=self.backup.exists(),
                    path=str(self.path))

    def load(self):
        try:
            with self._transaction():
                return dict(ok=True, data=copy.deepcopy(self._ensure()), path=str(self.path))
        except (OSError, ValueError, TypeError) as error:
            return self._failure(error)

    def save(self, data, revision):
        try:
            with self._transaction():
                current = self._ensure()
                if revision != current['revision']:
                    raise ValueError('Data changed. Reload before saving.')
                updated = self._document(data)
                atomic_write(self.backup, current)
                atomic_write(self.path, updated)
                return dict(ok=True, data=copy.deepcopy(updated))
        except (OSError, ValueError, TypeError) as error:
            return self._failure(error)

    def restore(self):
        try:
            with self._transaction():
                data = self._document(migrate(self._read(self.backup)))
                if self.path.exists():
                    # Preserve the exact damaged file before recovery.
                    target = self.path.with_name('budget_config.' + uuid.uuid4().hex + '.damaged')
                    target.write_bytes(self.path.read_bytes())
                atomic_write(self.path, data)
                return dict(ok=True, data=data, path=str(self.path))
        except (OSError, ValueError, TypeError) as error:
            return self._failure(error)
