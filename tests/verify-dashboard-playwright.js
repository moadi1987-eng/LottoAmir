'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { configureLearningPage, openLearningHarness, holdNextWorkbook } = require('./helpers/learning-browser');
const { buildLearningDraws, toLearningMatrix } = require('./fixtures/learning-fixture');
const assertPrizeStyle = require('./helpers/prize-style');

const draws = buildLearningDraws(121).reverse();
draws[0] = { drawNumber: 3120, date: '2025-05-03', numbers: [1, 2, 3, 4, 5, 6], strong: 7 };
draws[1] = { drawNumber: 3119, date: '2025-05-01', numbers: [8, 9, 10, 11, 12, 13], strong: 2 };
const prizes = { schemaVersion: 1, draws: { 3120: {
  drawNumber: 3120, drawDate: '03/05/2025',
  sourceUrl: 'https://www.pais.co.il/Lotto/CurrentLotto.aspx?lotteryId=3120',
  regular: { '3+strong': { winnerCount: 5, prizeIls: 42 } },
} } };

function pin(source, mode, anchor, hits) {
  return { source, mode, pinnedAt: '2025-04-20T00:00:00Z', manual: mode === 'improved',
    anchorDrawNumber: anchor.drawNumber, anchorDrawDate: anchor.date,
    combinations: Array.from({ length: 14 }, (_, i) => ({
      comboNum: i + 1, strong: 7, strategy: 'sample',
      numbers: i < hits ? [1, 2, 3, 20, 21, 22 + i] : [14, 15, 16, 17, 18, 19 + i],
    })) };
}
const rawPinsBefore = JSON.stringify({ version: 2,
  main: { baseline: pin('main', 'baseline', draws[2], 2), improved: pin('main', 'improved', draws[1], 0) },
  form2: { baseline: pin('form2', 'baseline', draws[0], 2),
    improved: pin('form2', 'improved', { drawNumber: 2500, date: '2019-03-01' }, 1) },
});

async function main() {
  fs.mkdirSync('test-results', { recursive: true });
  const h = await openLearningHarness();
  const { page, baseUrl } = h;
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('dialog', dialog => dialog.accept());
  const { workbookBytes } = await configureLearningPage(page, {
    workbook: () => toLearningMatrix(draws), prizes: () => prizes,
  });
  const home = page.locator('#homeSection');
  const slot = key => home.locator('[data-ticket="' + key + '"]');
  const first = slot('main-baseline');
  const rawPins = () => page.evaluate(() => localStorage.getItem('lottoPinnedFormsV2'));
  const screenshot = async name => page.screenshot({ path: 'test-results/dashboard-' + name + '-' + page.viewportSize().width + '.png' });
  const fits = async target => {
    const widths = await target.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth]);
    assert.ok(widths[1] <= widths[0] + 1, target.url() + ' overflow ' + widths);
  };
  try {
    await page.evaluate(raw => localStorage.setItem('lottoPinnedFormsV2', raw), rawPinsBefore);
    await page.goto(baseUrl + '/Lotto_All_In_One.html');
    assert.ok(await home.isVisible(), 'Home should be the initial destination');
    assert.equal(await page.locator('#formSection').isVisible(), false);
    const analyzer = page.frame({ name: 'analyzerIframe' }) || page.frames().find(f => f.url().includes('lotto_analyzer'));
    const editor = page.frames().find(f => f.url().includes('Lottery_V41_Final'));
    await analyzer.waitForFunction(() => analysisPhase === 'ready' && lottoPrizeLoadState === 'ready');
    await home.getByText('₪84', { exact: true }).waitFor();
    assert.deepEqual(await home.locator('[data-ball]').allTextContents(), ['1', '2', '3', '4', '5', '6', '7']);
    assert.equal(await home.locator('[data-ball="strong"]').textContent(), '7');
    assert.match(await home.innerText(), /3120/);
    assert.match(await first.innerText(), /50%/); // Two winning lines but just one successful draw of two.
    await assertPrizeStyle(first.locator('[data-amount]'), true);
    assert.match(await slot('main-improved').innerText(), /ידני/);
    assert.match(await slot('main-improved').innerText(), /₪0/);
    await assertPrizeStyle(slot('main-improved').locator('[data-amount]'), false);
    assert.match(await slot('form2-baseline').innerText(), /ממתין/);
    assert.match(await slot('form2-improved').innerText(), /עוגן/);
    assert.doesNotMatch(await slot('form2-improved').innerText(), /₪|%/);
    console.log('PASS canonical latest, independent post-anchor rates, positive/zero, pending, unknown anchor');

    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await fits(page);
      await screenshot('home');
      for (const [selector, visible, name] of [
        ['[data-target="pinnedFutureCard"]', '#pinnedFutureCard', 'pin'],
        ['[data-target="learningExperimentCard"]', '#learningExperimentCard', 'learner'],
        ['#navAnalyzerBtn', '.upload-section', 'analysis'],
        ['#navFormBtn', '#formSection', 'forms'],
      ]) {
        await page.locator(selector).focus();
        await page.keyboard.press('Enter');
        const owner = name === 'forms' ? page : analyzer;
        await owner.locator(visible).waitFor();
        assert.equal(await home.isVisible(), false);
        assert.equal(await page.locator('#formSection').isVisible(), name === 'forms');
        if (owner === analyzer) {
          assert.equal(await analyzer.locator('.header').isVisible(), false);
          for (const pane of ['#pinnedFutureCard', '#learningExperimentCard', '.upload-section', '#backtestWorkspace']) {
            assert.equal(await analyzer.locator(pane).isVisible(), pane === visible, name + ': ' + pane);
          }
        }
        await fits(page);
        await fits(name === 'forms' ? editor : analyzer);
        if (name === 'pin') {
          const draw = analyzer.locator('#pinnedFutureCard .future-draw[open]').first();
          const visible = await draw.evaluate(details => {
            const table = details.querySelector('table');
            const cells = [table.querySelector('button[data-pin-sort-key="hits"]'),
              ...table.querySelectorAll('tbody tr:first-child .pinned-number-token'),
              table.querySelector('tbody tr:first-child [data-pin-line-prize]')];
            const { left, right } = table.parentElement.getBoundingClientRect();
            return cells.filter(cell => {
              const box = cell.getBoundingClientRect();
              return box.left >= left && box.right <= right && box.width > 0;
            }).length;
          });
          assert.equal(visible, 8, 'Hit sort, all six regular numbers and prize must fit without a swipe');
        }
        await screenshot(name);
        if (name === 'pin' && width === 390) {
          await analyzer.locator('.future-draw[open] table').first().evaluate(table => table.scrollIntoView({ behavior: 'instant' }));
          await screenshot('mobile-table');
        }
      }
      await page.locator('#navHomeBtn').click();
      await home.waitFor();
    }
    assert.equal(await rawPins(), rawPinsBefore);
    console.log('PASS five keyboard routes, isolated workspaces and 1440/390 bounds');

    await analyzer.evaluate(() => publishLearningView({ ...lottoLearningView, stored: {
      experiment: { status: 'paused' }, snapshots: [{ target: 3119, anchor: 3118 }, { target: 3121, anchor: 3120 }],
      observations: [{ target: 3119, draw: { drawNumber: 3119, date: '2025-05-01' }, kind: 'same-day-or-late' }],
      prizes: [{ target: 3119, arms: { learner: { status: 'available', totalPrizeIls: 16 } } }],
    } }));
    const learner = home.locator('[data-learner]');
    await learner.getByText('₪16', { exact: true }).waitFor();
    assert.match(await learner.innerText(), /3119/);
    assert.match(await learner.innerText(), /3121/);
    assert.match(await learner.innerText(), /1[.\/]0?5[.\/]2025/);
    assert.match(await learner.innerText(), /מאוחר|לא נכלל/);
    assert.doesNotMatch(await home.innerText(), /₪100/);
    assert.match(await first.innerText(), /₪84/);
    const fold = action => home.locator('[data-panel-actions="home"] [data-panel-action="' + action + '"]');
    assert.equal(await home.locator('[data-panel-group="home"]').count(), 3, 'Home cards are independently foldable');
    await fold('collapse').click();
    assert.equal(await home.locator('[data-ball]:visible').count(), 0);
    assert.match(await learner.innerText(), /₪16/);
    assert.match(await learner.innerText(), /מאוחר|לא נכלל/);
    assert.match(await first.innerText(), /₪84/);
    assert.doesNotMatch(await first.innerText(), /50%/);
    await fold('expand').click();
    await page.locator('#navAnalyzerBtn').click();
    await analyzer.locator('#fileInput').setInputFiles({ name: 'manual.xlsx', buffer: workbookBytes(toLearningMatrix(draws.slice(1))) });
    await analyzer.locator('#analyzeBtn').click();
    await analyzer.waitForFunction(() => analysisPhase === 'ready');
    await page.locator('#navHomeBtn').click();
    assert.match(await home.innerText(), /ידני/);
    assert.doesNotMatch(await home.innerText(), /₪/);
    assert.equal(await home.locator('[data-ball]').count(), 0);
    await analyzer.evaluate(() => loadDefaultNumbersFile());
    assert.doesNotMatch(await home.innerText(), /₪|#3119/);
    await analyzer.evaluate(() => document.getElementById('analyzeBtn').click());
    await home.getByText('₪84', { exact: true }).waitFor();
    console.log('PASS separate dated learner, manual source and staged canonical refresh');

    const release = await holdNextWorkbook(page);
    await page.reload();
    try { await home.getByRole('button', { name: 'קיבוע טופס ראשון' }).click(); }
    finally { release(); }
    const loaded = page.frames().find(f => f.url().includes('lotto_analyzer'));
    await loaded.waitForFunction(() => analysisPhase === 'ready');
    assert.equal(await loaded.evaluate(() => document.activeElement.id), 'combosCard', 'Early PIN shortcut should focus loaded combinations');
    await page.locator('#navHomeBtn').click();
    await fold('collapse').click();
    await page.route('**/LOTTO_PRIZES.json', route => route.abort());
    await page.reload();
    assert.equal(await home.locator('[data-panel-group="home"] [aria-expanded="false"]').count(), 3);
    await fold('expand').click();
    await first.getByText(/לא זמין|לא זמינים/).first().waitFor();
    assert.doesNotMatch(await first.innerText(), /₪/);
    assert.match(await first.innerText(), /50%/);
    assert.equal(await rawPins(), rawPinsBefore);
    await page.route('**/NUMBERS.xlsx', route => route.abort());
    await page.reload();
    await home.getByText(/לא זמי/).first().waitFor();
    assert.doesNotMatch(await home.innerText(), /₪/);
    await page.locator('[data-target="pinnedFutureCard"]').click();
    await page.frameLocator('#analyzerIframe').locator('#pinnedFutureCard').waitFor();
    assert.equal(await rawPins(), rawPinsBefore);
    assert.deepEqual(errors, []);
    console.log('PASS missing sources, reload, PIN availability and immutable saved tickets');
    await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
      get() { throw new Error('Storage disabled'); },
    }));
    await page.reload();
    await page.locator('#navFormBtn').click();
    await page.frameLocator('#formIframe').locator('#tableSelectors .tbl-btn').first().waitFor();
    await page.locator('#navHomeBtn').click();
    assert.ok(await home.isVisible());
    assert.deepEqual(errors, []);
    console.log('PASS storage denied retains editor and Home navigation');
  } finally { await h.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
