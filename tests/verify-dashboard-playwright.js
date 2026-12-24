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

async function verifyPrizeCompleteness(page, analyzer) {
  const neighbor = pin('form2', 'baseline', draws[1], 1);
  neighbor.combinations[0].strong = 1; // Three matches without strong; the main ticket needs 3+strong.
  const plain = { 3: { winnerCount: 2, prizeIls: 15 } };
  const amounts = async locator => (await locator.allTextContents()).slice(0, 3);
  const pins = analyzer.locator('#pinnedFutureCard');
  const results = [];
  for (const [drawDate, regular] of [
    ['04/05/2025', { ...plain, ...prizes.draws[3120].regular }],
    ['03/05/2025', plain],
  ]) {
    await analyzer.evaluate(({ neighbor, drawDate, regular }) => {
      pinnedForms.form2.baseline = neighbor;
      Object.assign(lottoPrizeDocument.draws[3120], { drawDate, regular });
      renderPinnedFutureComparisons();
    }, { neighbor, drawDate, regular });
    const home = await amounts(page.locator('#homePins [data-amount]:visible'));
    await page.locator('[data-target="pinnedFutureCard"]').click();
    for (const toggle of await pins.locator('.pinned-future-source .lotto-panel-toggle').all()) await toggle.click();
    const cards = await amounts(pins.locator('.pinned-future-source .lotto-panel-summary bdi:visible'));
    await pins.locator(':scope > .lotto-panel-heading .lotto-panel-toggle').click();
    const parent = await amounts(pins.locator('#pinnedFoldedPrizes bdi:visible'));
    results.push({ home, cards, parent });
    await pins.locator('[data-panel-action="expand"]').click();
    await page.locator('#navHomeBtn').click();
  }
  const wrongDate = ['לא זמין', 'לא זמין', 'לא זמין'];
  const missingTier = ['לא זמין', '₪0', '₪15'];
  assert.deepEqual(results, [
    { home: wrongDate, cards: wrongDate, parent: wrongDate },
    { home: missingTier, cards: missingTier, parent: missingTier },
  ]);
  await analyzer.evaluate(source => {
    loadPinnedForms();
    lottoPrizeDocument = normalizeLottoPrizeDocument(source);
    renderPinnedFutureComparisons();
  }, prizes);
}

// Build a real, report-validated view without committing an experiment into the user's store.
async function showLearner(analyzer, scenario) {
  await analyzer.evaluate(async ({ scenario, draw, following, lines }) => {
    const core = LottoLearningCore;
    const view = lottoLearningController.readView();
    if (scenario === 'readonly') {
      view.stored.compatibility = 'readonly';
      publishLearningView(view);
      return;
    }
    if (scenario === 'mismatch') draw.numbers[5] = 37;
    if (scenario === 'rollback') view.error = { code: 'SOURCE_ROLLBACK' };
    const experimentId = 'dashboard-fixture';
    const versions = { protocolVersion: core.PROTOCOL_VERSION, coreVersion: core.CORE_VERSION, seedHex: '1'.repeat(32) };
    const source = { kind: 'canonical', url: 'NUMBERS.xlsx', fetchedAt: '2025-05-01T07:00:00Z', generation: 1, digest: 'a'.repeat(64) };
    const shared = { ...versions, experimentId, window: 500, source };
    const arms = () => ({ learner: structuredClone(lines), legacy: structuredClone(lines), random: structuredClone(lines) });
    const snapshots = [3119, 3121].map(target => ({ ...structuredClone(shared), target, anchor: target - 1, arms: arms(),
      createdAt: target === 3119 ? '2025-05-01T08:00:00Z' : '2025-05-04T08:00:00Z' }));
    const scores = Object.fromEntries(Object.entries(snapshots[0].arms).map(([arm, rows]) => [arm, core.scoreArm(rows, draw)]));
    const prices = { draws: scenario === 'unavailable' ? {} : { 3119: {
      drawDate: '01/05/2025', sourceUrl: 'https://www.pais.co.il/Lotto/CurrentLotto.aspx?lotteryId=3119',
      regular: { '3': { winnerCount: 4, prizeIls: 16 } },
    } } };
    const prizeArms = Object.fromEntries(Object.entries(snapshots[0].arms).map(([arm, rows]) => [arm, calculateLearningDrawWinnings(rows, draw, prices)]));
    const stored = { ...view.stored, revision: lottoLearningView.stored.revision + 1, snapshots,
      experiment: { id: experimentId, ...versions, originAnchor: 3118, lastProcessedDraw: 3120, status: scenario === 'conflict' ? 'conflict' : 'paused',
        sourceCutoff: 3120, sourceDigest: source.digest },
      decisions: [{ cutoff: 3118, window: 500, counts: { 100: 0, 200: 0, 500: 0 } }],
      observations: [{ experimentId, target: 3119, draw, kind: 'same-day-or-late', scores },
        { experimentId, target: 3120, draw: following, kind: 'missing', scores: null }],
      prizes: scenario === 'pending' ? [] : [{ experimentId, target: 3119, checkedAt: '2025-05-04T08:00:00Z',
        drawDigest: await core.hashHistory([draw]), arms: prizeArms }],
    };
    publishLearningView({ ...view, stored, report: LottoLearningReport.summarizeExperiment(stored) });
  }, { scenario, draw: draws[1], following: draws[0], lines: pin('main', 'baseline', draws[2], 1).combinations
    .map((row, i) => i ? row : { ...row, numbers: [8, 9, 10, 20, 21, 22] }) });
}

async function main() {
  fs.mkdirSync('test-results', { recursive: true });
  const h = await openLearningHarness();
  const { page, baseUrl } = h;
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('dialog', dialog => dialog.accept());
  // Keep Chromium file chooser interception active between the two keyboard actions.
  page.on('filechooser', () => {});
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
    await verifyPrizeCompleteness(page, analyzer);
    console.log('PASS Home and both folded PIN levels agree on dates, missing tiers and independent payouts');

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

    await showLearner(analyzer, 'available');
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
    await showLearner(analyzer, 'pending');
    assert.match(await learner.innerText(), /ממתין לנתוני פרסים/);
    await showLearner(analyzer, 'unavailable');
    assert.match(await learner.innerText(), /לא זמי/);
    assert.doesNotMatch(await learner.innerText(), /ממתין לנתוני פרסים|₪/);
    for (const scenario of ['mismatch', 'rollback', 'conflict', 'readonly']) {
      await showLearner(analyzer, scenario);
      assert.doesNotMatch(await learner.innerText(), /₪|טרם נוצר/, scenario);
      assert.match(await learner.innerText(), /סתירה|לא זמי|לקריאה בלבד/, scenario);
      assert.match(await first.innerText(), /₪84/);
    }
    console.log('PASS learner pending, unavailable, mismatched draw, rollback, conflict and readonly storage');
    await page.locator('#navAnalyzerBtn').click();
    for (const [name, id, key] of [['בחירת קובץ ידני', 'fileInput', 'Enter'], ['טען ובדוק מול הגרלה', 'loadAnalysisInput', 'Space']]) {
      const trigger = analyzer.getByText(name, { exact: true });
      await trigger.focus();
      assert.ok(await trigger.evaluate(el => document.activeElement === el && el.tabIndex >= 0), name + ' must be keyboard accessible');
      const [picker] = await Promise.all([page.waitForEvent('filechooser', { timeout: 6000 }), page.keyboard.press(key)]);
      assert.equal(await picker.element().getAttribute('id'), id);
      await picker.setFiles([]);
    }
    console.log('PASS keyboard activation opens workbook and comparison file choosers');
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

    for (const badRow of ['3oops', 'extra column']) {
      const rows = toLearningMatrix(draws);
      if (badRow === '3oops') rows[0][4] = badRow;
      else rows[0].push(123);
      await page.route('**/NUMBERS.xlsx', route => route.fulfill({ body: workbookBytes(rows) }), { times: 1 });
      await analyzer.evaluate(() => loadDefaultNumbersFile({ autoAnalyze: true, waitForLearning: true }));
      assert.equal(await analyzer.evaluate(() => lottoLearningView.sourceState.status), 'error');
      assert.equal(await home.locator('[data-ball]').count(), 0, 'Invalid raw draw must not become official: ' + badRow);
      assert.doesNotMatch(await home.innerText(), /₪|%/);
      assert.match(await home.innerText(), /לא זמי/);
      assert.equal(await rawPins(), rawPinsBefore);
    }
    console.log('PASS malformed numeric cells and extra columns cannot create official results');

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
    await page.route('**/NUMBERS.xlsx', route => route.fulfill({ body: workbookBytes(toLearningMatrix(draws)) }));
    await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: null }));
    await page.reload();
    await home.locator('[data-ball="strong"]').waitFor();
    await page.frames().find(f => f.url().includes('lotto_analyzer')).waitForFunction(() => lottoLearningView?.error);
    assert.match(await learner.innerText(), /לא זמי|אינו זמין/);
    assert.doesNotMatch(await learner.innerText(), /טרם נוצר/);
    console.log('PASS blocked IndexedDB does not turn into an empty learner or hide the canonical draw');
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
