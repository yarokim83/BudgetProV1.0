'use strict';
const { format, parseAmount, calculate } = BudgetModel;
const $ = id => document.getElementById(id);
let state = null;
let dirty = false;
let saving = false;
let loading = false;
let editId = null;
let toastTimer;
let bridgeTimer;
let pendingSync = Promise.resolve();
const invalid = new Set();

function icons() { lucide.createIcons({ attrs: { 'aria-hidden': 'true' } }); }
function node(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
}
function button(icon, label, action, className = '') {
    const element = node('button', className);
    element.type = 'button'; element.title = label; element.setAttribute('aria-label', label);
    const symbol = node('i'); symbol.dataset.lucide = icon;
    element.append(symbol); element.addEventListener('click', action);
    return element;
}
function toast(message) {
    clearTimeout(toastTimer);
    $('toast').textContent = message; $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3000);
}
function updateStatus(message) {
    $('save-status').textContent = message || (saving ? '저장 중' : invalid.size ? '입력 확인 필요' : dirty ? '저장하지 않은 변경' : '저장됨');
    $('save').disabled = !state || saving || loading || !dirty || invalid.size > 0;
    $('add').disabled = !state || saving || loading || state.accounts.length >= 200;
    $('reload').disabled = saving || loading;
}
function markDirty() {
    dirty = true; updateStatus();
    pendingSync = pendingSync.then(() => window.pywebview.api.set_pending_changes(true)).catch(() => {
        showError('종료 확인 상태를 전달하지 못했습니다. 변경 내용을 저장해 주세요.');
    });
}
function showError(message, response = {}) {
    $('error-panel').hidden = false;
    $('error-title').textContent = message;
    $('error-detail').textContent = response.error || '';
    $('restore').hidden = !response.can_restore;
}
async function copy(text) {
    try {
        if (navigator.clipboard) {
            try { await navigator.clipboard.writeText(text); toast('복사했습니다.'); return; } catch (_) { /* Use the local WebView fallback. */ }
        }
        const focused = document.activeElement;
        const area = node('textarea', 'clipboard-fallback'); area.value = text;
        document.body.append(area); area.select();
        const ok = document.execCommand('copy'); area.remove(); focused?.focus();
        if (!ok) throw new Error('Clipboard unavailable');
        toast('복사했습니다.');
    } catch (_) { toast('복사하지 못했습니다. 결과를 선택해 복사하세요.'); }
}
function refreshResult(row) {
    const result = calculate(row);
    const hasError = ['budget', 'exec'].some(field => invalid.has(`${row.id}-${field}`));
    $(`sentence-${row.id}`).textContent = hasError ? '입력 금액을 확인하세요.' : result.sentence;
    $(`remaining-${row.id}`).textContent = hasError ? '-' : format(result.remaining) + '원';
    $(`budget-result-${row.id}`).textContent = hasError ? '-' : format(row.budget) + '원';
    $(`item-result-${row.id}`).textContent = result.item;
    const warning = $(`warning-${row.id}`);
    warning.textContent = hasError ? '잘못된 입력은 저장되지 않습니다.' : row.budget === 0 && row.exec > 0 ? '예산이 0원입니다. 집행률을 산정할 수 없습니다.' : result.remaining < 0 ? `예산 초과 ${format(-result.remaining)}원` : '';
    warning.hidden = !warning.textContent;
    document.querySelectorAll(`[data-copy-account="${row.id}"]`).forEach(el => { el.disabled = hasError; });
}
function amountInput(row, field, labelText) {
    const group = node('div', 'input-group');
    const id = `${row.id}-${field}`;
    const label = node('label', '', labelText); label.htmlFor = id;
    const input = node('input', 'amount');
    input.id = id; input.type = 'text'; input.inputMode = 'numeric'; input.autocomplete = 'off';
    input.value = format(row[field]); input.setAttribute('aria-describedby', `${id}-error`);
    const error = node('span', 'field-error'); error.id = `${id}-error`;
    input.addEventListener('input', () => {
        try {
            row[field] = parseAmount(input.value); invalid.delete(id);
            error.textContent = ''; input.removeAttribute('aria-invalid');
        } catch (failure) {
            invalid.add(id); error.textContent = failure.message; input.setAttribute('aria-invalid', 'true');
        }
        markDirty(); refreshResult(row);
    });
    input.addEventListener('blur', () => { if (!invalid.has(id)) input.value = format(row[field]); });
    group.append(label, input, error); return group;
}
function openAccount(row = null) {
    editId = row?.id || null;
    $('dialog-title').textContent = row ? '계정 이름 변경' : '계정 추가';
    $('account-name').value = row?.name || ''; $('name-error').textContent = '';
    $('account-dialog').showModal(); $('account-name').focus();
}
function allowLayoutChange() {
    if (!invalid.size) return true;
    toast('잘못된 금액을 먼저 수정하세요.'); return false;
}
function move(row, delta) {
    if (!allowLayoutChange()) return;
    const index = state.accounts.indexOf(row), target = index + delta;
    if (target < 0 || target >= state.accounts.length) return;
    [state.accounts[index], state.accounts[target]] = [state.accounts[target], state.accounts[index]];
    markDirty(); render();
    $(`card-${row.id}`).querySelector('button:not(:disabled)').focus();
}
function render() {
    $('cards-wrapper').replaceChildren(); $('empty').hidden = state.accounts.length !== 0;
    state.accounts.forEach((row, index) => {
        const card = node('article', 'card'); card.id = `card-${row.id}`;
        const heading = node('div', 'card-heading'), title = node('h3', '', row.name);
        const actions = node('div', 'account-actions');
        const up = button('arrow-up', '위로 이동', () => move(row, -1));
        const down = button('arrow-down', '아래로 이동', () => move(row, 1));
        up.disabled = index === 0; down.disabled = index === state.accounts.length - 1;
        actions.append(up, down, button('pencil', '계정 이름 변경', () => { if (allowLayoutChange()) openAccount(row); }), button('trash-2', '계정 삭제', () => {
            if (!allowLayoutChange() || !confirm(`“${row.name}” 계정과 금액을 삭제할까요? 저장 전에는 다시 불러오기로 취소할 수 있습니다.`)) return;
            state.accounts = state.accounts.filter(item => item.id !== row.id); markDirty(); render();
        }, 'danger'));
        heading.append(title, actions);
        const inputs = node('div', 'input-row');
        inputs.append(amountInput(row, 'budget', '예산 (원)'), amountInput(row, 'exec', '집행 (원)'));
        const warning = node('p', 'warning'); warning.id = `warning-${row.id}`; warning.setAttribute('role', 'status');
        const sentenceRow = node('div', 'sentence-row');
        const sentence = node('p', 'sentence'); sentence.id = `sentence-${row.id}`;
        const copySentence = button('copy', '결과 문장 복사', () => copy(calculate(row).sentence)); copySentence.dataset.copyAccount = row.id;
        sentenceRow.append(sentence, copySentence);
        const results = node('dl', 'results');
        for (const [key, label, value] of [
            ['item', '계정', () => calculate(row).item], ['budget', '예산', () => format(row.budget) + '원'],
            ['remaining', '미집행', () => format(calculate(row).remaining) + '원'],
        ]) {
            const cell = node('div', 'result'), term = node('dt', '', label), detail = node('dd');
            detail.id = key === 'remaining' ? `remaining-${row.id}` : `${key}-result-${row.id}`;
            const copyValue = button('copy', `${label} 복사`, () => copy(value())); copyValue.dataset.copyAccount = row.id;
            cell.append(term, detail, copyValue); results.append(cell);
        }
        card.append(heading, inputs, warning, sentenceRow, results); $('cards-wrapper').append(card); refreshResult(row);
    });
    icons(); updateStatus();
}
async function load() {
    if (loading || saving) return;
    if (dirty && !confirm('저장하지 않은 변경을 버리고 다시 불러올까요?')) return;
    loading = true;
    $('cards-wrapper').inert = true;
    updateStatus('불러오는 중');
    try {
        await pendingSync;
        const response = await window.pywebview.api.load_all_data();
        if (!response.ok) { showError('데이터를 불러오지 못했습니다. 원본 파일은 보존됩니다.', response); updateStatus('불러오기 실패'); return; }
        state = response.data; dirty = false; invalid.clear(); $('error-panel').hidden = true;
        $('storage-location').textContent = '로컬 파일 저장'; $('storage-location').title = response.path;
        render();
    } catch (error) { showError('앱 연결을 확인한 뒤 다시 불러오세요.', { error: error.message }); }
    finally {
        loading = false; $('cards-wrapper').inert = false;
        updateStatus($('error-panel').hidden ? undefined : '불러오기 실패');
    }
}
async function save() {
    if (!state || saving || loading || invalid.size || !dirty || $('account-dialog').open) return;
    saving = true; updateStatus();
    // Freeze editing until the saved revision has been acknowledged.
    document.querySelectorAll('main input, main button').forEach(el => { el.disabled = true; });
    try {
        await pendingSync;
        const response = await window.pywebview.api.save_all_data(state, state.revision);
        if (!response.ok) { showError('저장하지 못했습니다. 입력값은 화면에 유지됩니다.', response); return; }
        state = response.data; dirty = false; $('error-panel').hidden = true; toast('저장했습니다.');
    } catch (error) { showError('저장 연결이 끊겼습니다. 다시 불러와 저장 결과를 확인하세요.', { error: error.message }); }
    finally { saving = false; $('restore').disabled = false; render(); }
}
$('account-form').addEventListener('submit', event => {
    event.preventDefault(); const name = $('account-name').value.trim();
    if (!name || state.accounts.some(row => row.name === name && row.id !== editId)) {
        $('name-error').textContent = '비어 있지 않은, 중복되지 않는 이름을 입력하세요.'; return;
    }
    if (editId) state.accounts.find(row => row.id === editId).name = name;
    else state.accounts.push({ id: crypto.randomUUID(), name, budget: 0, exec: 0 });
    $('account-dialog').close(); markDirty(); render();
});
$('cancel-dialog').addEventListener('click', () => $('account-dialog').close());
$('add').addEventListener('click', () => { if (allowLayoutChange()) openAccount(); });
$('save').addEventListener('click', save);
$('reload').addEventListener('click', () => { if (window.pywebview?.api) load(); else toast('BudgetPro 앱으로 실행해 주세요.'); });
$('restore').addEventListener('click', async () => {
    if (loading || saving) return;
    if (!confirm('직전 저장 백업으로 복구할까요? 현재 파일은 별도로 보존됩니다.')) return;
    loading = true; updateStatus('복구 중'); $('cards-wrapper').inert = true;
    $('restore').disabled = true;
    try {
        await pendingSync;
        const response = await window.pywebview.api.restore_backup();
        if (!response.ok) { showError('백업을 복구하지 못했습니다.', response); return; }
        state = response.data; dirty = false; invalid.clear(); $('error-panel').hidden = true; render(); toast('이전 백업을 복구했습니다.');
    } catch (error) { showError('복구 연결에 실패했습니다.', { error: error.message }); }
    finally { loading = false; $('cards-wrapper').inert = false; $('restore').disabled = false; updateStatus(); }
});
document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); save(); }
});
window.addEventListener('beforeunload', event => { if (dirty || saving) { event.preventDefault(); event.returnValue = ''; } });
window.budgetHasPendingChanges = () => dirty || saving;
let initialized = false;
function connect() {
    if (initialized || !window.pywebview?.api) return;
    initialized = true; clearTimeout(bridgeTimer); load();
}
window.addEventListener('pywebviewready', connect);
icons(); connect();
bridgeTimer = setTimeout(() => {
    if (!initialized) { showError('BudgetPro 앱 연결이 필요합니다.', { error: '앱 실행 후 다시 시도하세요.' }); updateStatus('연결 대기'); }
}, 5000);
