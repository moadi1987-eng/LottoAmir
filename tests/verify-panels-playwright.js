'use strict';
const assert = require('node:assert/strict');
const { openLearningHarness, configureLearningPage } = require('./helpers/learning-browser');
const { buildLearningDraws, toLearningMatrix } = require('./fixtures/learning-fixture');

const groupButton = (page, group, action) =>
  page.locator(`[data-panel-actions="${group}"] [data-panel-action="${action}"]`);
const toggle = panel => panel.locator(':scope > .lotto-panel-heading > button[aria-expanded]');
const readPins = page => page.evaluate(() => localStorage.getItem('lottoPinnedFormsV2'));

async function assertAmberWarning(panel, text, amount) {
  const warning = panel.getByText(text).filter({ visible: true });
  assert.equal(await warning.count(), 1, 'A folded prize must retain its visible warning: ' + text);
  assert.equal(await panel.locator('.prize-won:visible').innerText(), amount);
  const [red, green, blue] = await warning.evaluate(el => getComputedStyle(el).color.match(/\d+/g).map(Number));
  assert.ok(red >= 220 && green > 115 && green < red && blue < green * 0.7, 'Warning text must remain amber');
}

async function verifyAnalysis(page) {
  const collapse = groupButton(page, 'analysis', 'collapse');
  assert.equal(await collapse.isVisible(), true, 'A group action should be available before using any cards');
  await collapse.press('Enter');
  assert.equal(await page.locator('#rowSelection').isVisible(), false);
  assert.equal(await page.locator('#comparisonInfo').isVisible(), false);
  assert.equal(await page.locator('.future-draw summary:visible').count(), 8, 'Other groups stay open');
  await page.locator('#sideNav button').first().press('Enter');
  assert.equal(await page.locator('#comparisonInfo').isVisible(), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'comparisonCard');
  assert.equal(await page.locator('#rowSelection').isVisible(), false);
  await groupButton(page, 'analysis', 'expand').click();
  const upload = toggle(page.locator('.upload-section'));
  await upload.press('Space');
  assert.equal(await upload.getAttribute('aria-expanded'), 'false');
  await page.evaluate(() => setAnalyzerWorkspace('backtest'));
  await groupButton(page, 'backtest', 'collapse').click();
  assert.equal(await page.locator('#backtestRunBtn').isVisible(), false);
  await groupButton(page, 'backtest', 'expand').click();
  assert.equal(await page.locator('#backtestRunBtn').isVisible(), true);
  await page.evaluate(() => setAnalyzerWorkspace('analysis'));
}

async function verifyPins(page, release) {
  const pins = page.locator('#pinnedFutureCard');
  const slots = pins.locator('.pinned-future-source');
  const first = slots.first();
  const second = slots.nth(1);
  const openDraws = card => card.locator('.future-draw[open]');
  assert.equal(await openDraws(pins).count(), 4);
  assert.equal(await toggle(first).isVisible(), true, 'Every PIN should have a disclosure button');
  await first.locator('[data-pin-draw-label="#3101"] > summary').press('Space');
  await second.locator('[data-pin-draw-label="#3100"] > summary').press('Enter');
  await toggle(first).click();
  release();
  await page.waitForFunction(() => lottoPrizeLoadState === 'ready');
  assert.equal(await openDraws(first).count(), 0, 'Delayed prize data must not reopen the latest draw');
  assert.equal(await openDraws(second).getAttribute('data-pin-draw-label'), '#3100');
  assert.equal(await toggle(first).getAttribute('aria-expanded'), 'false');
  assert.equal(await toggle(first).evaluate(node => node === document.activeElement), true);
  assert.match(await first.innerText(), /₪42/, 'A collapsed PIN still shows the latest known result');
  await groupButton(page, 'pins', 'collapse').click();
  assert.equal(await pins.locator('.future-draw > summary:visible').count(), 0);
  assert.equal(await pins.locator('.prize-won:visible').count(), 4, 'One labeled prize per PIN remains on the parent');
  await assertAmberWarning(pins.locator('[data-slot="main-improved"]'), /ידני, לא מאומת/, '₪28');
  assert.equal(await pins.getByText(/ידני, לא מאומת/).filter({ visible: true }).count(), 1, 'Only the manual slot is marked');
  await page.reload();
  await page.waitForFunction(() => analysisPhase === 'ready' && lottoPrizeLoadState === 'ready');
  assert.equal(await page.locator('#rowSelection').isVisible(), false);
  assert.equal(await toggle(pins).getAttribute('aria-expanded'), 'false');
  await groupButton(page, 'pins', 'expand').click();
  assert.equal(await openDraws(first).count(), 0);
  assert.equal(await openDraws(second).getAttribute('data-pin-draw-label'), '#3100');
  assert.equal(await openDraws(pins).count(), 3, 'Open all leaves each history selection alone');
  assert.match(await second.locator('[data-pin-winnings="value"]').innerText(), /₪28/);
  const link = openDraws(second).locator('[data-pin-prize-source]');
  await link.focus();
  await page.evaluate(() => renderPinnedFutureComparisons());
  assert.ok(await link.evaluate(el => el === document.activeElement), 'Same-draw redraw must preserve prize link focus');
  await page.evaluate(() => {
    delete lottoPrizeDocument.draws[3100];
    renderPinnedFutureComparisons();
  });
  assert.ok(await openDraws(second).locator('summary').evaluate(el => el === document.activeElement),
    'A missing prize link falls back to the draw summary');
  await page.evaluate(() => {
    pinnedForms.main.baseline.pinnedAt = '2020-10-24T13:00:00Z';
    renderPinnedFutureComparisons();
  });
  assert.equal(await openDraws(first).getAttribute('data-pin-draw-label'), '#3101', 'A replacement PIN has its own state');
  await page.evaluate(() => {
    document.querySelector('.pinned-future-source .future-draw[open] > summary').click();
    renderPinnedFutureComparisons();
  });
  assert.equal(await openDraws(first).count(), 0, 'A redraw before the deferred toggle event must still see an explicit close');
}

async function verifyLearning(page, state) {
  const panel = page.locator('#learningExperimentCard');
  const entry = panel.locator('[data-learning-history-target="3700"]');
  const expanded = entry.locator('[data-learning-key="comparisons-3700"]');
  const latest = panel.locator('[data-learning-latest-result]');
  const render = async (id, revision) => page.evaluate(({ state, id, revision }) => {
    state.experiment.id = id;
    state.revision = revision;
    learningUI.render({ mode: 'live', stored: state });
  }, { state, id, revision });
  await render('fixture', 10);
  const collapse = groupButton(page, 'learning', 'collapse');
  assert.equal(await collapse.isVisible(), true, 'Learner cards need a group control');
  await collapse.click();
  const late = /באותו יום או מאוחר.*לא נכלל/;
  await assertAmberWarning(panel, late, '₪15');
  await groupButton(page, 'learning', 'expand').click();
  assert.equal(await entry.locator('table').count(), 0, 'Open all does not build history tables');
  await toggle(latest).click();
  await assertAmberWarning(latest, late, '₪15');
  const history = panel.locator('.learning-history');
  await toggle(history).click();
  await assertAmberWarning(history, late, '₪15');
  await toggle(history).click();
  await assertAmberWarning(entry, late, '₪15');
  await entry.locator(':scope > summary').click();
  await expanded.locator(':scope > summary').click();
  const nested = expanded.locator('[data-learning-key="technical-3700"] > summary');
  await nested.press('Enter');
  await render('fixture', 11);
  assert.equal(await nested.evaluate(el => el === document.activeElement), true);
  await page.reload();
  await page.waitForFunction(() => analysisPhase === 'ready' && lottoLearningView?.sourceState.status === 'ready');
  await render('fixture', 12);
  assert.equal(await entry.locator('table').count(), 3);
  assert.equal(await nested.evaluate(el => el.parentNode.open), true);
  assert.equal(await latest.locator('table:visible').count(), 0, 'Matching target in latest and history has independent state');
  await render('new-experiment', 13);
  assert.equal(await entry.locator('table').count(), 0, 'Experiment restart must not inherit history expansion');
}

async function verifyQuota(page) {
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === 'lottoUiPanelsV1') throw new DOMException('full', 'QuotaExceededError');
      return set.call(this, key, value);
    };
  });
  const first = page.locator('.pinned-future-source').first();
  await toggle(first).click();
  await page.evaluate(() => renderPinnedFutureComparisons());
  assert.equal(await first.locator('summary:visible').count(), 0, 'Failed preference writes keep in-memory state');
  await toggle(first).click();
  assert.equal(await first.locator('summary:visible').count(), 2);
}

async function verifyEditor(page, baseUrl) {
  await page.goto(baseUrl + '/Lottery_V41_Final.html');
  const calibration = page.locator('.sidebar details');
  const pageBase = page.locator('#pageBase');
  const geometry = await pageBase.boundingBox();
  assert.equal(await page.locator('.sidebar .section .lotto-panel-toggle').count(), 6,
    'Each editor block, including printing, should have its own heading');
  await calibration.locator('summary').press('Space');
  await groupButton(page, 'editor', 'collapse').click();
  assert.equal(await page.locator('#inputReg').isVisible(), false);
  assert.equal(await page.locator('#formX').isVisible(), false);
  assert.deepEqual(await pageBase.boundingBox(), geometry);
  await page.reload();
  assert.equal(await page.locator('#inputReg').isVisible(), false);
  await groupButton(page, 'editor', 'expand').click();
  assert.equal(await page.locator('#formX').isVisible(), true, 'Calibration disclosure remains open across reloads');
  assert.equal(await page.locator('[onclick="printFilledForm()"]').isVisible(), true);
  assert.deepEqual(await pageBase.boundingBox(), geometry);
  const selector = page.locator('#tableSelectors .tbl-btn').nth(2);
  const picker = page.locator('#pickerOverlay');
  await selector.press('Enter');
  assert.ok(await picker.isVisible());
  assert.ok(await picker.evaluate(el => el.contains(document.activeElement)), 'Keyboard activation must focus the picker');
  await page.keyboard.press('Tab');
  assert.ok(await picker.evaluate(el => el.contains(document.activeElement)), 'Tab should advance within the picker');
  await picker.getByRole('button', { name: 'ביטול' }).press('Enter');
  assert.ok(await picker.isHidden());
  assert.ok(await selector.evaluate(el => el === document.activeElement), 'Closing returns focus to the invoking table');
}

async function run() {
  const { page, baseUrl, close } = await openLearningHarness();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const draws = buildLearningDraws(102);
  const pin = { pinnedAt: '2020-10-24T12:00:00Z', anchorDrawNumber: 3099, anchorDrawDate: '24/10/2020',
    combinations: Array.from({ length: 14 }, (_, i) => ({ comboNum: i + 1, strategy: 'test',
      numbers: [1, 2, 3, 11 + i, 25, 26], strong: 1 })) };
  const original = JSON.stringify({ version: 2, main: { baseline: pin, improved: { ...pin, manual: true } },
    form2: { baseline: pin, improved: pin } });
  const prizes = { schemaVersion: 1, draws: {} };
  for (const draw of draws.slice(-2)) {
    draw.numbers = [1, 2, 3, 4, 5, 6]; draw.strong = 1;
    prizes.draws[draw.drawNumber] = { drawNumber: draw.drawNumber, drawDate: draw.date.split('-').reverse().join('/'),
      sourceUrl: 'https://www.pais.co.il/Lotto/CurrentLotto.aspx?lotteryId=' + draw.drawNumber,
      regular: { '3+strong': { winnerCount: 1, prizeIls: draw.drawNumber === 3101 ? 3 : 2 } } };
  }
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  try {
    await page.evaluate(raw => {
      localStorage.setItem('lottoPinnedFormsV2', raw);
      localStorage.setItem('lottoUiPanelsV1', 'not valid JSON');
    }, original);
    const learner = await page.evaluate(async () => {
      const state = await makeStartTransition();
      state.compatibility = 'compatible';
      const draw = LottoLearningFixture.buildLearningDraws(701).at(-1);
      state.experiment.lastProcessedDraw = draw.drawNumber;
      state.observations = [{ target: draw.drawNumber, kind: 'same-day-or-late', draw }];
      state.prizes = [{ target: draw.drawNumber, arms: { learner: {
        status: 'available', totalPrizeIls: 15, lines: [] } } }];
      return state;
    });
    await configureLearningPage(page, { workbook: () => toLearningMatrix(draws), prizes: () => prizes });
    await page.route('**/LOTTO_PRIZES.json', async route => { await pending; await route.fallback(); }, { times: 1 });
    await page.goto(baseUrl + '/lotto_analyzer.html');
    await page.waitForFunction(() => analysisPhase === 'ready');
    await verifyAnalysis(page);
    console.log('PASS analysis, keyboard, explicit navigation and Backtest group controls');
    await verifyPins(page, release);
    console.log('PASS per-ticket history, late prizes, keyboard focus, collapsed summaries and reload');
    await verifyLearning(page, learner);
    console.log('PASS lazy learner history, per-experiment context, folded amounts and nested focus');
    await verifyQuota(page);
    await verifyEditor(page, baseUrl);
    console.log('PASS quota fallback, six editor panels, retained calibration and unchanged preview geometry');
    assert.equal(await readPins(page), original);
    assert.deepEqual(errors, []);
  } finally { release(); await close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
