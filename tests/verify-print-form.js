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
            const file = path.join(__dirname, '..', url.pathname);
            if (url.host !== 'print.test' || !fs.existsSync(file)) return route.abort();
            return route.fulfill({ path: file });
        });
        await page.goto('http://print.test/Lotto_All_In_One.html');
        const frame = page.frames().find(item => new URL(item.url()).pathname.endsWith('Lottery_V41_Final.html'));
        for (const type of ['short', 'long']) {
            await frame.evaluate(type => {
                setFormType(type);
                fillAllFromCombinations(Array.from({length: state.maxTables}, () => ({ numbers: [1, 2, 3, 4, 5, 6], strong: 4 })));
            }, type);
            await frame.goto(frame.url());
            await frame.evaluate(() => {
                document.getElementById('formX').value = '0.5';
                document.getElementById('formY').value = '0.7';
                updateFormPosition();
                moveForm('right');
                moveForm('up');
                saveCalibration();
            });
            await frame.goto(frame.url());
            assert.deepEqual(await frame.evaluate(() => [
                Number(document.getElementById('formX').value), Number(document.getElementById('formY').value)
            ]), [0.6, 0.6]);
            const points = await frame.evaluate(() => {
                const origin = document.getElementById('pageBase').getBoundingClientRect();
                return Array.from(document.querySelectorAll('.mark.final'), mark => {
                    const box = mark.getBoundingClientRect();
                    return [Math.round(box.left + box.width / 2 - origin.left), Math.round(box.top + box.height / 2 - origin.top)];
                });
            });
            assert.equal(points.length, type === 'long' ? 98 : 70);
            await frame.evaluate(() => toggleBg());
            const pdf = path.join(temp, type + '.pdf');
            for (const template of [false, true]) {
                const download = page.waitForEvent('download');
                if (template) {
                    await frame.evaluate(() => { toggleBg(); toggleDebug(); });
                    await page.locator('#navPrintBtn').click();
                } else {
                    await frame.getByRole('button', { name: '🖨️ PDF להדפסה', exact: true }).click();
                }
                const file = await download;
                assert.equal(file.suggestedFilename(), 'LottoAmir-' + (type === 'short' ? 10 : 14) + '.pdf');
                await file.saveAs(pdf);
                verifyPixels(pdf, 'download');
                const nativePdf = path.join(temp, type + '-native.pdf');
                await page.pdf({ path: nativePdf, format: 'A4', printBackground: false });
                verifyPixels(nativePdf, 'native');
                if (template) await page.locator('#navPrintBtn').focus();
                else await frame.locator('#btnDebug').focus();
                const opened = page.waitForEvent('popup');
                // The real dialog is modal. Capture its invocation so this test can
                // rasterize the exact document from the shortcut without starting two jobs.
                await frame.evaluate(() => {
                    const open = window.open;
                    window.open = (...args) => {
                        window.open = open;
                        const child = open.apply(window, args);
                        child.print = () => { child.document.documentElement.dataset.printRequested = 'yes'; };
                        return child;
                    };
                });
                await page.keyboard.press('Control+p');
                const preview = await opened;
                await preview.locator('#nativePrintSheet svg').waitFor();
                await preview.waitForFunction(() => document.documentElement.dataset.printRequested === 'yes', null, { polling: 50, timeout: 4000 }).catch(async error => {
                    throw new Error(type + '/' + template + ': ' + await preview.evaluate(() => JSON.stringify({
                        image: document.images[0]?.currentSrc, loaded: document.images[0]?.complete, print: String(window.print)
                    })), { cause: error });
                });
                assert.equal(await preview.locator('ellipse').count(), points.length);
                const shortcutPdf = path.join(temp, type + '-shortcut.pdf');
                await preview.pdf({ path: shortcutPdf, preferCSSPageSize: true, printBackground: false });
                verifyPixels(shortcutPdf, 'shortcut');
                await preview.close();

                function verifyPixels(pdf, mode) {
                    const prefix = path.join(temp, type + mode + String(template));
                    execFileSync('pdftoppm', ['-r', '96', '-png', pdf, prefix]);
                    assert.ok(!fs.existsSync(prefix + '-2.png'), 'expected a single sheet');
                    const png = PNG.sync.read(fs.readFileSync(prefix + '-1.png'));
                    let ink = 0;
                    for (let i = 0; i < png.data.length; i += 4) {
                        if (Math.min(...png.data.subarray(i, i + 3)) < 140) ink++;
                    }
                    assert.ok(template ? ink > 10000 : ink > 1000 && ink < 10000, type + ' template=' + template + ' ink=' + ink);
                    for (const [x, y] of points) {
                        const offset = (y * png.width + x) * 4;
                        assert.ok(png.data.subarray(offset, offset + 3).every(value => value < 70), 'missing mark at ' + [x, y]);
                    }
                }
            }
        }
    } finally {
        await browser.close();
        fs.rmSync(temp, { recursive: true, force: true });
    }
}

verify().then(() => console.log('Form printing verified')).catch(error => { console.error(error); process.exitCode = 1; });
