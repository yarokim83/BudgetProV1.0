const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseAmount, calculate } = require('../ui/model.js');

test('whole won validation never partially parses input', () => {
    for (const text of ['1e6', '1.5', 'abc', '-1', '1,00', '9999999999999', '1 000']) {
        assert.throws(() => parseAmount(text), text);
    }
    assert.equal(parseAmount('1,000'), 1000);
    assert.equal(parseAmount(''), 0);
    assert.equal(parseAmount('999999999999'), 999999999999);
});
test('remaining is calculated in won before truncation', () => {
    const result = calculate({ name: 'Test 예산', budget: 2000, exec: 1001 });
    assert.equal(result.remaining, 999);
    assert.match(result.sentence, /미집행 : 0천/);
    assert.match(result.sentence, /집행 : ￦1천/);
    assert.equal(result.item, 'Test');
});
test('zero budget and overspending remain explicit', () => {
    assert.equal(calculate({ name: 'Test', budget: 0, exec: 100 }).percent, null);
    const result = calculate({ name: 'Test', budget: 1000, exec: 2500 });
    assert.equal(result.remaining, -1500);
    assert.match(result.sentence, /미집행 : -1천/);
    assert.equal(result.percent, '250.0');
});
