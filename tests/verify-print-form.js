const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const { PNG } = require('pngjs');

async function verify() {
    const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'lotto-print-'));
    try {
        const context = await browser.newContext();
        const page = await context.newPage();
        await context.route('**/*', route => {
            const url = new URL(route.request().url());
            const file = path.join(__dirname, '..', path.basename(url.pathname));
            if (url.host !== 'print.test' || !fs.existsSync(file)) return route.abort();
            return route.fulfill({ path: file });
        });
        await page.goto('http://print.test/Lotto_All_In_One.html');
        const frame = page.frames().find(item => item.url().endsWith('Lottery_V41_Final.html'));
        for (const type of ['short', 'long']) {
            await frame.evaluate(type => {
                setFormType(type);
                fillAllFromCombinations([{ numbers: [1, 2, 3, 4, 5, 6], strong: 4 }]);
            }, type);
            await frame.goto(frame.url());
            assert.equal(await frame.locator('.mark.final').count(), 7);
            await frame.evaluate(() => {
                toggleDebug();
                window.print = () => { window.printCalls = (window.printCalls || 0) + 1; };
            });
            await page.locator('#navPrintBtn').click();
            await frame.waitForFunction(() => window.printCalls === 1);
            await frame.getByRole('button', { name: '🖨️ הדפס', exact: true }).click();
            await frame.waitForFunction(() => window.printCalls === 2);

            // Chromium exports PDFs from a top-level document. Restore the very same ticket.
            const ticket = await context.newPage();
            await ticket.goto(frame.url());
            await ticket.evaluate(async () => { await formImage.decode(); toggleDebug(); toggleBg(); });
            const pdf = path.join(temp, type + '.pdf');
            for (const template of [false, true]) {
                if (template) await ticket.evaluate(() => toggleBg());
                await ticket.pdf({ path: pdf, format: 'A4', printBackground: false });
                const prefix = path.join(temp, type + String(template));
                execFileSync('pdftoppm', ['-r', '96', '-png', pdf, prefix]);
                assert.ok(!fs.existsSync(prefix + '-2.png'), 'expected a single sheet');
                const png = PNG.sync.read(fs.readFileSync(prefix + '-1.png'));
                let ink = 0;
                for (let i = 0; i < png.data.length; i += 4) {
                    if (Math.min(...png.data.subarray(i, i + 3)) < 140) ink++;
                }
                assert.ok(template ? ink > 5000 : ink > 100 && ink < 1000, type + ' template=' + template + ' ink=' + ink);
            }
            await ticket.close();
        }
    } finally {
        await browser.close();
        fs.rmSync(temp, { recursive: true, force: true });
    }
}

verify().then(() => console.log('Form printing verified')).catch(error => { console.error(error); process.exitCode = 1; });
