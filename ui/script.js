const ACCOUNTS = [
    "장비 자재비_QC 예산",
    "장비 자재비_ARMGC 예산",
    "장비 외주수리_QC 예산",
    "장비 외주수리_ARMGC 예산",
    "동력비_윤활유"
];

// Helper to format number with commas
function formatNumber(num) {
    if (isNaN(num)) return "0";
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

// Helper to parse input to raw number
function parseNumberRef(str) {
    if (!str) return 0;
    return parseInt(str.replace(/,/g, ''), 10) || 0;
}

// Real-time comma insertion for inputs
function handleInputFormatting(e) {
    const rawValue = parseNumberRef(e.target.value);
    if (rawValue === 0 && e.target.value.trim() === '') {
        e.target.value = '';
    } else {
        e.target.value = formatNumber(rawValue);
    }

    // Automatically recalculate based on row
    const idParts = e.target.id.split('-');
    const index = idParts[2];
    calculateRow(index);
}

// Recalculate and update UI for a specific row
function calculateRow(index) {
    const budgetInput = document.getElementById(`budget-input-${index}`);
    const execInput = document.getElementById(`exec-input-${index}`);

    const budgetStr = budgetInput.value;
    const execStr = execInput.value;

    const budget_won = parseNumberRef(budgetStr) || 0;
    const execute_won = parseNumberRef(execStr) || 0;

    // Calculate values
    const budget_k = Math.floor(budget_won / 1000);
    const execute_k = Math.floor(execute_won / 1000);
    const unexecuted_k = budget_k - execute_k;
    const unexecuted_won = budget_won - execute_won;

    let percent = 0.0;
    if (budget_won > 0) {
        percent = (execute_won / budget_won) * 100;
    }

    const accountName = ACCOUNTS[index];

    // Format UI fields
    const f_budget_k = formatNumber(budget_k);
    const f_unexec_k = formatNumber(unexecuted_k);
    const f_exec_k = formatNumber(execute_k);

    const sentence1 = `${accountName} : ￦${f_budget_k}천, 미집행 : ${f_unexec_k}천, 집행 : ￦${f_exec_k}(${percent.toFixed(1)} %)`;

    const f_budget_won = formatNumber(budget_won);
    const f_unexec_won = formatNumber(unexecuted_won);
    const itemName = accountName.replace(" 예산", "");

    // Update Outputs
    document.getElementById(`sent1-${index}`).value = sentence1;
    document.getElementById(`item-${index}`).value = itemName;
    document.getElementById(`budget-won-${index}`).value = f_budget_won;
    document.getElementById(`unexec-won-${index}`).value = f_unexec_won;

    // Save to LocalStorage
    saveToStorage(accountName, budget_won, execute_won);
}

// Local storage helpers
function saveToStorage(accountName, budget, exec) {
    let data = JSON.parse(localStorage.getItem('budgetProData') || '{}');
    data[accountName] = { budget, exec };
    localStorage.setItem('budgetProData', JSON.stringify(data));

    // Also try to save to python backend if available
    if (window.pywebview) {
        window.pywebview.api.save_data(accountName, budget, exec);
    }
}

function loadFromStorage(accountName) {
    let data = JSON.parse(localStorage.getItem('budgetProData') || '{}');
    return data[accountName] || { budget: 0, exec: 0 };
}

// Copy to clipboard with toast notification
function copyToClipboard(textId) {
    const el = document.getElementById(textId);
    if (!el || !el.value) return;

    navigator.clipboard.writeText(el.value).then(() => {
        showToast();
    }).catch(err => {
        console.error('Failed to copy text: ', err);
    });
}

function showToast() {
    const toast = document.getElementById('toast');
    toast.className = 'toast show';
    setTimeout(() => {
        toast.className = 'toast hidden';
    }, 2000);
}

// UI Generator
function generateUI() {
    const wrapper = document.getElementById('cards-wrapper');

    ACCOUNTS.forEach((account, index) => {
        const saved = loadFromStorage(account);
        const initBudget = saved.budget > 0 ? formatNumber(saved.budget) : '';
        const initExec = saved.exec > 0 ? formatNumber(saved.exec) : '0';

        const cardHTML = `
            <div class="card">
                <div class="card-header">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color: var(--accent)"><rect x="2" y="4" width="20" height="16" rx="2" ry="2"></rect><line x1="2" y1="10" x2="22" y2="10"></line></svg>
                    ${account}
                </div>
                
                <div class="input-row">
                    <div class="input-group">
                        <label>예산 (원)</label>
                        <input type="text" id="budget-input-${index}" class="entry-input" value="${initBudget}" placeholder="0" />
                    </div>
                    <div class="input-group">
                        <label>집행 (원)</label>
                        <input type="text" id="exec-input-${index}" class="entry-input" value="${initExec}" placeholder="0" />
                    </div>
                </div>
                
                <div class="results">
                    <div class="result-row main">
                        <span class="result-label">결과 문장</span>
                        <input type="text" id="sent1-${index}" class="result-text main-sentence" readonly />
                        <button onclick="copyToClipboard('sent1-${index}')" class="btn-primary">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                            복사
                        </button>
                    </div>
                    
                    <div class="result-row">
                        <div class="sub-items">
                            <div class="sub-item-group">
                                <span>Item:</span>
                                <input type="text" id="item-${index}" class="result-text" readonly />
                                <button onclick="copyToClipboard('item-${index}')">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                                </button>
                            </div>
                            
                            <div class="sub-item-group">
                                <span>Budget:</span>
                                <input type="text" id="budget-won-${index}" class="result-text" readonly />
                                <button onclick="copyToClipboard('budget-won-${index}')">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                                </button>
                            </div>
                            
                            <div class="sub-item-group">
                                <span>Available:</span>
                                <input type="text" id="unexec-won-${index}" class="result-text" readonly />
                                <button onclick="copyToClipboard('unexec-won-${index}')">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
        wrapper.insertAdjacentHTML('beforeend', cardHTML);

        // Add event listeners for inputs
        document.getElementById(`budget-input-${index}`).addEventListener('input', handleInputFormatting);
        document.getElementById(`exec-input-${index}`).addEventListener('input', handleInputFormatting);

        // Initial calculation
        if (initBudget || initExec !== '0') {
            calculateRow(index);
        }
    });
}

// Initialize on load
document.addEventListener('DOMContentLoaded', () => {
    generateUI();

    // Listen for pywebview ready to fetch initial data if localstorage is empty
    window.addEventListener('pywebviewready', function () {
        window.pywebview.api.load_all_data().then(data => {
            if (data && Object.keys(data).length > 0) {
                // Merge python backend data into local storage if it exists
                let localData = JSON.parse(localStorage.getItem('budgetProData') || '{}');
                let updated = false;
                for (let acc in data) {
                    if (!localData[acc]) {
                        localData[acc] = { budget: parseInt(data[acc].budget) || 0, exec: parseInt(data[acc].exec) || 0 };
                        updated = true;
                    }
                }
                if (updated) {
                    localStorage.setItem('budgetProData', JSON.stringify(localData));
                    // Re-render UI to reflect backend data
                    document.getElementById('cards-wrapper').innerHTML = '';
                    generateUI();
                }
            }
        });
    });
});
