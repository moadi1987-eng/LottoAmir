'use strict';
const assert = require('node:assert/strict');
const { openLearningHarness, configureLearningPage } = require('./helpers/learning-browser');
const { buildLearningDraws, toLearningMatrix } = require('./fixtures/learning-fixture');
const matrix = count => toLearningMatrix(buildLearningDraws(count).reverse());

async function main() {
  const h = await openLearningHarness();
  const { page, baseUrl } = h;
  const url = baseUrl + '/lotto_analyzer.html';
  const errors = [];
  let count = 502, requests = 0, starts = 0;
  page.on('pageerror', error => errors.push(error.message));
  page.on('worker', w => { if (w.url().includes('lotto-backtest-worker')) starts++; });
  const { workbookBytes } = await configureLearningPage(page);
  let release;
  let gate = new Promise(resolve => { release = resolve; });
  let unavailable = false;
  await page.route('**/NUMBERS.xlsx', async route => {
    requests++;
    await gate;
    await route.fulfill(unavailable ? { status: 503, body: 'offline' } : { body: workbookBytes(matrix(count)) });
  });
  try {
    await page.goto(baseUrl + '/Lotto_All_In_One.html');
    const frame = await (await page.locator('#analyzerIframe').elementHandle()).contentFrame();
    await frame.waitForFunction(() => typeof setAnalyzerWorkspace === 'function');
    assert.equal(await frame.locator('#defaultDataBtn').isDisabled(), true, 'Startup must load NUMBERS without a click');
    await page.locator('#navBacktestBtn').click();
    await frame.locator('#backtestWorkspace').waitFor();
    assert.equal(starts, 0);
    release();
    await frame.waitForFunction(() => currentBacktestResult?.split.eligibleCount === 2);
    assert.equal(await frame.evaluate(() => lastAnalysis.totalDraws), 502);
    assert.equal(await frame.locator('#backtestWorkspace').isVisible(), true);
    assert.equal(await frame.locator('#results').isVisible(), false);
    assert.equal(requests, 1);
    assert.equal(starts, 1);
    assert.equal(await frame.evaluate(() => lottoLearningView.stored.experiment), null);
    assert.match(await frame.locator('#backtestDatasetMeta').innerText(), /הסתיימה/);
    console.log('PASS site entry, early Backtest, one real worker and no implicit tracking');

    await page.goto(url);
    await page.waitForFunction(() => lastAnalysis?.totalDraws === 502);
    assert.equal(await page.evaluate(() => scrollY), 0);
    await page.evaluate(() => setAnalyzerWorkspace('backtest'));
    assert.equal(await page.evaluate(() => currentBacktestResult?.split.eligibleCount), 2);
    assert.equal(await page.evaluate(() => currentBacktestRunId), null);
    assert.equal(starts, 1, 'Reopening unchanged data reuses the verified cached result');
    count = 503;
    await page.reload();
    await page.waitForFunction(() => lastAnalysis?.totalDraws === 503);
    assert.equal(await page.evaluate(() => currentBacktestResult), null);
    assert.equal(starts, 1, 'Analysis alone never runs the Backtest worker');
    const ownership = await page.evaluate(() => {
      setAnalyzerWorkspace('backtest');
      const id = currentBacktestRunId;
      setAnalyzerWorkspace('analysis'); setAnalyzerWorkspace('backtest');
      const still = currentBacktestRunId;
      cancelBacktest('user');
      setAnalyzerWorkspace('analysis'); setAnalyzerWorkspace('backtest');
      return { id, still, cancelled: currentBacktestRunId };
    });
    assert.ok(ownership.id);
    assert.equal(ownership.id, ownership.still);
    assert.equal(ownership.cancelled, null);
    await page.locator('#backtestRunBtn').click();
    await page.waitForFunction(() => currentBacktestResult?.split.eligibleCount === 3);
    console.log('PASS standalone, cache reuse, changed draws, cancellation and explicit rerun');

    // A pending prize fetch must not keep an older range eligible for Backtest.
    let releasePrizes;
    const prices = new Promise(resolve => { releasePrizes = resolve; });
    await page.route('**/LOTTO_PRIZES.json', async route => {
      await prices;
      await route.fallback();
    }, { times: 1 });
    await page.reload();
    await page.waitForFunction(() => lastAnalysis?.totalDraws === 503);
    const stale = await page.evaluate(() => {
      setRowSelection('1-502');
      document.getElementById('analyzeBtn').click();
      setAnalyzerWorkspace('backtest');
      return currentBacktestResult?.split.eligibleCount ?? null;
    });
    try {
      assert.equal(stale, null, 'Old cache must be invalidated before waiting for prizes');
      await page.waitForFunction(() => lastAnalysis?.totalDraws === 502);
      assert.equal(await page.evaluate(() => getEffectiveBacktestRows().length), 502);
      assert.ok(await page.evaluate(() => currentBacktestRunId));
      await page.evaluate(() => cancelBacktest('user'));
    } finally { releasePrizes(); }
    await page.evaluate(() => lottoPrizeLoadPromise);
    assert.equal(await page.evaluate(() => currentBacktestRunId), null);
    await page.evaluate(() => { setAnalyzerWorkspace('analysis'); setRowSelection(''); });
    await page.evaluate(() => loadDefaultNumbersFile({ waitForLearning: true }));
    await page.evaluate(() => setAnalyzerWorkspace('backtest'));
    await page.waitForFunction(() => currentBacktestResult?.split.eligibleCount === 3, null, { timeout: 5000 });
    await page.evaluate(() => { setAnalyzerWorkspace('analysis'); setRowSelection('1-501'); setAnalyzerWorkspace('backtest'); });
    await page.waitForFunction(() => lastAnalysis?.totalDraws === 501);
    assert.equal(await page.evaluate(() => currentBacktestResult), null);
    assert.match(await page.locator('#backtestDatasetMeta').innerText(), /502/);
    console.log('PASS slow prizes cannot override range/cancel and tracker refresh restores matching cache automatically');

    gate = new Promise(resolve => { release = resolve; });
    await page.reload();
    await page.locator('#fileInput').setInputFiles({ name: 'manual.xlsx', buffer: workbookBytes(matrix(501)),
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    assert.equal(await page.locator('#defaultDataBtn').isEnabled(), true, 'Manual takeover releases default control before late response');
    await page.locator('#analyzeBtn').click();
    await page.waitForFunction(() => lastAnalysis?.totalDraws === 501);
    release();
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => setAnalyzerWorkspace('backtest'));
    assert.match(await page.locator('#backtestDatasetMeta').innerText(), /502/);
    assert.equal(await page.evaluate(() => currentBacktestRunId), null);
    assert.equal(await page.evaluate(() => lastAnalysis.totalDraws), 501);
    assert.equal(await page.evaluate(() => lottoLearningView.sourceState.kind), 'manual');
    console.log('PASS manual choice wins over late auto-load, 501 draws do not launch a worker');

    unavailable = true;
    await page.reload();
    await page.locator('#error').waitFor({ state: 'visible' });
    await page.evaluate(() => setAnalyzerWorkspace('backtest'));
    assert.match(await page.locator('#backtestDatasetMeta').innerText(), /טעינ|לטעון/);
    assert.equal(await page.evaluate(() => currentBacktestRunId), null);
    unavailable = false;
    await page.evaluate(() => setAnalyzerWorkspace('analysis'));
    await page.locator('#defaultDataBtn').click();
    await page.locator('#analyzeBtn').click();
    await page.waitForFunction(() => lastAnalysis?.totalDraws === 503);
    assert.deepEqual(errors, []);
    console.log('PASS failed automatic load retains manual recovery');
  } finally { release(); await h.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
