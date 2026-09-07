(function (root) {
    'use strict';
    const MAX_AMOUNT = 999999999999;
    const format = value => new Intl.NumberFormat('ko-KR').format(value);
    function parseAmount(text) {
        const raw = text.trim();
        if (raw === '') return 0;
        if (!/^(\d+|\d{1,3}(,\d{3})+)$/.test(raw)) throw new Error('0 이상의 정수 금액을 입력하세요.');
        const value = Number(raw.replaceAll(',', ''));
        if (!Number.isSafeInteger(value) || value > MAX_AMOUNT) throw new Error('999,999,999,999원 이하로 입력하세요.');
        return value;
    }
    function calculate(row) {
        const remaining = row.budget - row.exec;
        const percent = row.budget > 0 ? (row.exec / row.budget * 100).toFixed(1) : null;
        const thousand = value => format(Math.trunc(value / 1000) || 0);
        const sentence = `${row.name} : ￦${thousand(row.budget)}천, 미집행 : ${thousand(remaining)}천, 집행 : ￦${thousand(row.exec)}천(${percent === null ? '산정 불가' : percent + ' %'})`;
        return { remaining, percent, sentence, item: row.name.replace(/ 예산$/, '') };
    }
    const api = { MAX_AMOUNT, format, parseAmount, calculate };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.BudgetModel = api;
})(globalThis);
