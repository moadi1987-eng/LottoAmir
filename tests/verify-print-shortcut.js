// Headed Chrome integration check. Never clicks Print or uses kiosk printing.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { chromium } = require('playwright');
const { PNG } = require('pngjs');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, message, timeout = 12000) {
    const end = Date.now() + timeout;
    do {
        const value = await fn();
        if (value) return value;
        await sleep(100);
    } while (Date.now() < end);
    throw new Error(message);
}

async function verify(focus) {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lotto-ctrl-p-'));
    const printer = process.env.PREVIEW_PRINTER || 'Save as PDF';
    const url = process.env.PREVIEW_URL || 'http://print.test/Lotto_All_In_One.html';
    try {
        fs.mkdirSync(path.join(profile, 'Default'));
        const appState = JSON.stringify({version: 2, recentDestinations: [{id: printer, origin: 'local', account: ''}],
            selectedDestinationId: printer, mediaSize: {name:'ISO_A4', width_microns:210000, height_microns:297000}});
        fs.writeFileSync(path.join(profile, 'Default', 'Preferences'), JSON.stringify({printing:{print_preview_sticky_settings:{appState}}}));
        const ctx = await chromium.launchPersistentContext(profile, {headless:false,
            executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, args:['--window-position=-3000,0', '--window-size=1600,1000']});
        try {
            const page = ctx.pages()[0];
            const cdp = await ctx.newCDPSession(page);
            await ctx.route('**/*', route => {
                const u = new URL(route.request().url());
                if (u.host !== new URL(url).host) return route.abort();
                if (u.host !== 'print.test') return route.continue();
                const file = path.join(__dirname, '..', u.pathname);
                return fs.existsSync(file) ? route.fulfill({path:file}) : route.abort();
            });
            await page.goto(url);
            await page.locator('#navFormBtn').click();
            assert.equal(await page.locator('#formSection').isVisible(), true);
            const editor = page.frameLocator('#formIframe');
            await editor.locator('#formImage').evaluate(async img => {
                fillAllFromCombinations(Array.from({length:14}, () => ({numbers:[1,2,3,4,5,6],strong:4})));
                await img.decode();
            });
            // Marks only: a visible form background alone must not pass.
            await editor.locator('[onclick="toggleBg()"]').click();
            assert.equal(await editor.locator('.mark.final').count(), 98);
            if (focus === 'shell') await page.locator('#navFormBtn').focus();
            await page.keyboard.press('Control+p');
            const target = await until(async () => (await cdp.send('Target.getTargets')).targetInfos.find(t => t.url.startsWith('chrome://print/')),
                'Ctrl+P did not open native Chrome print preview from ' + focus);
            assert.equal(ctx.pages().filter(p => /^https?:/.test(p.url())).length, 1, 'unexpected intermediate window');
            const {sessionId} = await cdp.send('Target.attachToTarget', {targetId:target.targetId});
            let seq = 0;
            async function preview(method, params) {
                const id = ++seq;
                const response = new Promise(resolve => {
                    const handler = event => {
                        const msg = JSON.parse(event.message);
                        if (event.sessionId !== sessionId || msg.id !== id) return;
                        cdp.off('Target.receivedMessageFromTarget', handler);
                        resolve(msg);
                    };
                    cdp.on('Target.receivedMessageFromTarget', handler);
                });
                await cdp.send('Target.sendMessageToTarget', {sessionId, message:JSON.stringify({id,method,params})});
                const msg = await response;
                assert.ok(!msg.error, JSON.stringify(msg.error));
                return msg.result;
            }
            const width = await until(async () => (await preview('Runtime.evaluate', {expression:`(() => {
                const app = document.querySelector('print-preview-app');
                const area = app?.shadowRoot?.querySelector('print-preview-preview-area');
                return app?.destination_?.id === ${JSON.stringify(printer)} && area?.previewState === 'display-preview' && area.getBoundingClientRect().width;
            })()`,returnByValue:true})).result.value, 'Did not render preview for ' + printer);
            // The HP preview is white paper on a grey surround. Sample only inside the
            // paper and count separate rows of black marks, not borders or controls.
            const rows = await until(async () => {
                const {data} = await preview('Page.captureScreenshot', {format:'png'});
                const png = PNG.sync.read(Buffer.from(data, 'base64'));
                const v = (x,y) => png.data[(y * png.width + x) * 4];
                const mid = Math.floor(png.height/2);
                const xs = Array.from({length:Math.min(Math.floor(width),png.width)}, (_,x)=>x).filter(x=>v(x,mid)>248);
                if (!xs.length) return false;
                let bands=0, last=-2;
                for(let y=8;y<png.height-8;y++) {
                    for(let x=xs[0]+5;x<xs.at(-1)-5;x++) {
                        if(v(x,y)>45) continue;
                        if(y>last+1) bands++;
                        last=y; break;
                    }
                }
                return bands >= 14 && bands;
            }, 'Paper is blank or missing ticket marks from ' + focus);
            console.log(focus + ': native preview on ' + printer + ', ' + rows + ' separate rows of marks');
        } finally { await ctx.close(); }
    } finally { fs.rmSync(profile, {recursive:true,force:true,maxRetries:4,retryDelay:100}); }
}

(async () => { for(const focus of ['editor','shell']) await verify(focus); })()
    .catch(e => {console.error(e); process.exitCode=1;});
