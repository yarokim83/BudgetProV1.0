const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
    const root = path.resolve(__dirname, '../ui');
    const server = http.createServer((request, response) => {
        const file = path.resolve(root, '.' + new URL(request.url, 'http://localhost').pathname);
        if (!file.startsWith(root + path.sep)) { response.writeHead(403).end(); return; }
        try {
            response.setHeader('Content-Type', ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.ico': 'image/x-icon' })[path.extname(file)] || 'application/octet-stream');
            response.end(fs.readFileSync(file));
        } catch (_) { response.writeHead(404).end(); }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    let browser;
    try {
        browser = await chromium.launch({ channel: 'msedge', headless: true });
        const context = await browser.newContext({ viewport: { width: 1080, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('dialog', dialog => dialog.accept());
        await page.addInitScript(() => {
            const seed = { version: 2, revision: 'initial', accounts: [
                { id: 'first', name: '장비 자재비_QC 예산', budget: 2000, exec: 1001 },
                { id: 'second', name: '동력비_윤활유 예산', budget: 1000000, exec: 250000 },
            ] };
            window.testData = JSON.parse(sessionStorage.getItem('testData') || JSON.stringify(seed));
            window.saveCalls = 0;
            // A stale legacy cache must never override the backend.
            localStorage.setItem('budgetProData', JSON.stringify({ '장비 자재비_QC 예산': { budget: 999999, exec: 0 } }));
            window.pywebview = { api: {
                set_pending_changes: async () => {},
                load_all_data: async () => ({ ok: true, data: structuredClone(window.testData), path: 'test-only' }),
                save_all_data: async (data, revision) => {
                    window.saveCalls++;
                    if (window.failSave) return { ok: false, error: 'Test write failure' };
                    if (revision !== window.testData.revision) return { ok: false, error: 'Conflict' };
                    window.testData = { ...structuredClone(data), revision: String(Date.now()) };
                    sessionStorage.setItem('testData', JSON.stringify(window.testData));
                    return { ok: true, data: structuredClone(window.testData) };
                },
            } };
        });
        await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
        await page.locator('#first-budget').waitFor();
        assert.equal(await page.locator('#first-budget').inputValue(), '2,000');
        assert.equal(await page.evaluate(() => window.saveCalls), 0);
        assert.match(await page.locator('#sentence-first').innerText(), /미집행 : 0천/);
        await page.locator('#first-budget').fill('1e6');
        assert.equal(await page.locator('#first-budget').getAttribute('aria-invalid'), 'true');
        assert.equal(await page.locator('#save').isDisabled(), true);
        await page.locator('#first-budget').fill('1000');
        assert.match(await page.locator('#warning-first').innerText(), /예산 초과/);
        await page.locator('#first-budget').fill('5000');
        await page.locator('#save').click();
        await page.waitForFunction(() => document.getElementById('save-status').textContent === '저장됨');
        await page.reload();
        assert.equal(await page.locator('#first-budget').inputValue(), '5,000');
        await page.locator('#card-first').getByRole('button', { name: '계정 이름 변경', exact: true }).click();
        const maliciousName = '<img src=x onerror=alert(1)> 예산';
        await page.locator('#account-name').fill(maliciousName);
        await page.getByRole('button', { name: '확인', exact: true }).click();
        assert.equal(await page.locator('#card-first h3').innerText(), maliciousName);
        assert.equal(await page.locator('#card-first img').count(), 0);
        assert.equal(await page.locator('#first-budget').inputValue(), '5,000');
        await page.locator('#card-first').getByRole('button', { name: '아래로 이동', exact: true }).click();
        assert.equal(await page.locator('.card').first().getAttribute('id'), 'card-second');
        await page.locator('#add').click();
        await page.locator('#account-name').fill('신규 계정');
        await page.getByRole('button', { name: '확인', exact: true }).click();
        assert.equal(await page.locator('.card').count(), 3);
        await page.locator('.card').last().getByRole('button', { name: '계정 삭제', exact: true }).click();
        await page.locator('#save').click();
        await page.waitForFunction(() => document.getElementById('save-status').textContent === '저장됨');
        await page.reload();
        assert.equal(await page.locator('.card').count(), 2);
        assert.equal(await page.locator('.card').first().getAttribute('id'), 'card-second');
        await page.locator('#card-second').getByRole('button', { name: '결과 문장 복사', exact: true }).click();
        assert.match(await page.evaluate(() => navigator.clipboard.readText()), /집행 : ￦250천/);
        await page.locator('#card-second').getByRole('button', { name: '예산 복사', exact: true }).click();
        assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '1,000,000원');
        await page.locator('#card-second').getByRole('button', { name: '미집행 복사', exact: true }).click();
        assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '750,000원');
        await page.evaluate(() => { window.failSave = true; });
        await page.locator('#first-budget').fill('7000');
        await page.locator('#save').click();
        await page.locator('#error-panel').waitFor({ state: 'visible' });
        assert.equal(await page.locator('#first-budget').inputValue(), '7,000');
        assert.equal(await page.locator('#save').isEnabled(), true);
        await page.evaluate(() => { window.failSave = false; });
        await page.locator('#save').click();
        await page.waitForFunction(() => document.getElementById('save-status').textContent === '저장됨');
        fs.mkdirSync('test-results', { recursive: true });
        for (const [width, height] of [[1080, 800], [640, 800], [360, 740]]) {
            await page.setViewportSize({ width, height });
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `overflow at ${width}`);
            assert.equal(await page.locator('.brand img').evaluate(el => el.complete && el.naturalWidth > 0), true);
            assert.ok(await page.locator('svg').count() > 10);
            await page.screenshot({ path: `test-results/ui-${width}.png`, fullPage: true });
        }
        assert.deepEqual(errors, []);
        console.log('UI passed: source-of-truth, validation, calculation, save/reload, rename, reorder, add/delete, HTML escaping, clipboard, save failure, desktop/mobile layout.');
    } finally {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
