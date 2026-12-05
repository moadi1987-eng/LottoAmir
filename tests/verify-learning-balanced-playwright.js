'use strict';

const assert = require('assert/strict');
const { openLearningHarness } = require('./helpers/learning-browser');

const OLD_VERSION = 'lotto-backtest-v2:forms-v2:legacy-frequency-fill-v1';
const NEW_VERSION = OLD_VERSION + ':learner-balanced-coverage-v1';
const PIN_V1 = ' {"old":"opaque PIN bytes"} ';
const PIN_V2 = '{"slots":[1,2,3,4],"history":"leave unchanged"}';

// Independently derive the observable score from the saved ticket, not the
// generator or scoreArm: regenerating an old ticket must fail this comparison.
function expectedScore(lines, draw) {
  const rows = lines.map(line => ({ comboNum: line.comboNum,
    regularMatches: line.numbers.filter(number => draw.numbers.includes(number)).length,
    strongMatch: line.strong === draw.strong }));
  return { rows, win3Plus: Number(rows.some(row => row.regularMatches >= 3)),
    win4Plus: Number(rows.some(row => row.regularMatches >= 4)),
    win5Plus: Number(rows.some(row => row.regularMatches >= 5)),
    win6: Number(rows.some(row => row.regularMatches === 6)),
    strongMatches: rows.filter(row => row.strongMatch).length };
}

// This fails if the controller still appends the former concentrated generator,
// even if the snapshot has been relabeled with the new version.
function assertBalanced(lines) {
  assert.equal(lines.length, 14);
  assert.equal(new Set(lines.map(line => line.numbers.join(','))).size, 14);
  const exposures = new Map(); const triples = new Set();
  for (const line of lines) {
    assert.equal(line.numbers.length, 6);
    for (const number of line.numbers) exposures.set(number, (exposures.get(number) || 0) + 1);
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 5; j++) for (let k = j + 1; k < 6; k++) {
      triples.add([line.numbers[i], line.numbers[j], line.numbers[k]].join(','));
    }
  }
  assert.deepEqual([...exposures.keys()].sort((a, b) => a - b), Array.from({ length: 37 }, (_, i) => i + 1));
  assert.ok(Math.max(...exposures.values()) <= 3, 'Balanced tickets cap number exposure at three');
  assert.equal(triples.size, 280);
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    assert.ok(lines[i].numbers.filter(number => lines[j].numbers.includes(number)).length <= 2,
      'Balanced tickets share at most two ordinary numbers');
  }
}

async function main() {
  const h = await openLearningHarness();
  const { page, baseUrl } = h;
  try {
    // Seed the on-disk format that predates this release. Bypass the NEW writer
    // so the regression tests an upgrade read, not whether it can create old data.
    const original = await page.evaluate(async ({ oldVersion, pin1, pin2 }) => {
      const core = LottoLearningCore;
      const rows = LottoLearningFixture.buildLearningDraws(701);
      const seedHex = '00112233445566778899aabbccddeeff';
      const experiment = { id: 'old-balanced-upgrade-fixture', protocolVersion: core.PROTOCOL_VERSION,
        coreVersion: oldVersion, seedHex, originAnchor: 3699, lastProcessedDraw: 3700, status: 'active',
        sourceDigest: await core.hashHistory(rows), sourceCutoff: 3700 };
      const snapshots = [];
      for (const anchor of [3699, 3700]) {
        const history = rows.filter(draw => draw.drawNumber <= anchor);
        const arms = core.buildArms(history, anchor, 500, seedHex, 'live');
        // This API intentionally remains the original baseline form2 generator.
        arms.learner = core.generatePolicyForm(history, anchor, 500);
        const createdAt = history.at(-1).date + 'T12:00:00Z';
        snapshots.push({ experimentId: experiment.id, target: anchor + 1, anchor, createdAt,
          protocolVersion: core.PROTOCOL_VERSION, coreVersion: oldVersion, seedHex, window: 500,
          source: { kind: 'canonical', url: 'NUMBERS.xlsx', fetchedAt: createdAt,
            generation: 1, digest: await core.hashHistory(history) }, arms });
      }
      const draw = rows.at(-1);
      const observations = [{ experimentId: experiment.id, target: draw.drawNumber, draw, kind: 'eligible',
        scores: Object.fromEntries(['learner', 'legacy', 'random'].map(arm =>
          [arm, core.scoreArm(snapshots[0].arms[arm], draw)])) }];
      const unavailable = { status: 'unavailable', totalPrizeIls: null, winningCombinationCount: null,
        sourceUrl: null, lines: Array.from({ length: 14 }, () => ({ status: 'unavailable', tierKey: null, prizeIls: null })) };
      const prizes = [{ experimentId: experiment.id, target: 3700,
        drawDigest: await core.hashHistory([draw]), checkedAt: '2025-12-05T12:00:00Z',
        arms: Object.fromEntries(['learner', 'legacy', 'random'].map(arm => [arm, structuredClone(unavailable)])) }];
      const state = { compatibility: 'compatible', incompatibilityCodes: [], rawBackup: null, revision: 7,
        experiment, decisions: [{ cutoff: 3699, window: 500, counts: { 100: 0, 200: 0, 500: 0 } }],
        snapshots, observations, prizes, faults: [] };
      const initialized = await LottoLearningStore.open(); initialized.close();
      await new Promise((resolve, reject) => {
        const request = indexedDB.open('lottoLearningExperimentV1');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction(Array.from(db.objectStoreNames), 'readwrite');
          tx.objectStore('meta').put({ key: 'active', revision: state.revision, experiment });
          for (const name of ['snapshots', 'observations', 'prizes']) state[name].forEach(record => tx.objectStore(name).add(record));
          state.decisions.forEach(record => tx.objectStore('decisions').add({ ...record, experimentId: experiment.id }));
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onabort = () => { db.close(); reject(tx.error); };
        };
      });
      localStorage.setItem('lottoPinnedFormsV1', pin1); localStorage.setItem('lottoPinnedFormsV2', pin2);
      return state;
    }, { oldVersion: OLD_VERSION, pin1: PIN_V1, pin2: PIN_V2 });

    const opened = await page.evaluate(async () => {
      const store = await LottoLearningStore.open();
      try { return await store.read(); } finally { store.close(); }
    });
    assert.equal(opened.compatibility, 'compatible',
      'Known pre-balanced experiments must remain writable after the core upgrade: ' + opened.incompatibilityCodes.join(','));
    assert.deepEqual(opened, original, 'Opening an old database must not migrate any stored record or version');
    console.log('PASS old-version physical state opens unchanged after upgrade');

    await page.evaluate(async () => {
      window.upgradeStore = await LottoLearningStore.open();
      window.upgradeController = LottoLearningController.create({ store: upgradeStore,
        now: () => '2025-12-05T12:00:00Z', workerFactory: () => new Worker('/lotto-learning-worker.js') });
      window.publishUpgrade = async count => {
        const generation = upgradeController.beginSource('canonical');
        await upgradeController.acceptSource(LottoLearningFixture.toLearningMatrix(LottoLearningFixture.buildLearningDraws(count)),
          { kind: 'canonical', generation, url: 'NUMBERS.xlsx', fetchedAt: '2025-12-05T12:00:00Z' });
        return { view: upgradeController.readView(), stored: await upgradeStore.read() };
      };
    });
    const repeated = await page.evaluate(() => publishUpgrade(701));
    assert.equal(repeated.view.error, null);
    assert.deepEqual(repeated.stored, original, 'Refresh cannot replace the old pending ticket or increment the revision');
    console.log('PASS same-source refresh keeps the old pending ticket and revision unchanged');

    const updated = await page.evaluate(() => publishUpgrade(702));
    assert.equal(updated.view.error, null);
    const mixed = updated.stored;
    assert.deepEqual(mixed.snapshots.map(snapshot => snapshot.target), [3700, 3701, 3702]);
    assert.deepEqual(mixed.snapshots.slice(0, 2), original.snapshots);
    assert.deepEqual(mixed.decisions, original.decisions);
    assert.deepEqual(mixed.observations.slice(0, 1), original.observations);
    assert.deepEqual(mixed.prizes, original.prizes);
    for (const key of ['id', 'protocolVersion', 'coreVersion', 'seedHex', 'originAnchor']) {
      assert.equal(mixed.experiment[key], original.experiment[key], 'Immutable experiment header: ' + key);
    }
    assert.equal(mixed.experiment.lastProcessedDraw, 3701);
    assert.equal(mixed.snapshots.at(-1).coreVersion, NEW_VERSION);
    assertBalanced(mixed.snapshots.at(-1).arms.learner);
    for (const arm of ['learner', 'legacy', 'random']) {
      assert.deepEqual(mixed.observations.at(-1).scores[arm], expectedScore(original.snapshots[1].arms[arm], mixed.observations.at(-1).draw));
    }
    assert.equal(mixed.revision, original.revision + 1);
    console.log('PASS next target appends a balanced ticket; old tickets, decisions, results and header remain intact');

    // The visible method must come from each saved snapshot, never the current
    // engine or experiment header (which deliberately remains the old version).
    await page.addScriptTag({ url: baseUrl + '/lotto-learning-ui.js' });
    await page.addStyleTag({ url: baseUrl + '/lotto-learning.css' });
    await page.evaluate(() => {
      const root = document.createElement('section'); root.id = 'learningExperimentCard'; root.dir = 'rtl'; document.body.append(root);
      window.upgradeUI = LottoLearningUI.mount(root, null); upgradeUI.render(upgradeController.readView());
    });
    const panel = page.locator('#learningExperimentCard');
    const pendingMethod = panel.locator('[data-learning-snapshot-id="' + mixed.experiment.id + ':3702"] [data-learning-method]');
    const previousMethod = panel.locator('[data-learning-latest-result] [data-learning-method]');
    assert.match(await pendingMethod.textContent(), /פיזור מאוזן/);
    assert.match(await previousMethod.textContent(), /שיטה קודמת/);
    // Only the legacy tickets have outcomes here. The pending balanced ticket
    // must not be attributed to the success-rate summary as a completed result.
    const mixedNotice = await panel.locator('[data-learning-mixed-methods]').textContent();
    assert.match(mixedNotice, /היסטוריית המעקב/);
    assert.match(mixedNotice, /ממתין.*אינו נכלל/);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await pendingMethod.isVisible(), true, 'Current method is visible on mobile');
    assert.equal(await previousMethod.isVisible(), true, 'Previous-ticket method is visible on mobile');
    console.log('PASS mixed-generation tickets visibly identify their saved method on mobile');

    await page.evaluate(() => upgradeController.close());
    await page.reload();
    const reloaded = await page.evaluate(async () => {
      const store = await LottoLearningStore.open(); try { return await store.read(); } finally { store.close(); }
    });
    assert.deepEqual(reloaded, mixed, 'Mixed-generation state survives a fresh page/module load');

    const backups = await page.evaluate(async oldState => {
      window.physicalUpgradeBytes = () => new Promise((resolve, reject) => {
        const request = indexedDB.open('lottoLearningExperimentV1');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result; const names = Array.from(db.objectStoreNames); const records = {};
          const tx = db.transaction(names, 'readonly');
          for (const name of names) {
            records[name] = {};
            tx.objectStore(name).getAll().onsuccess = event => { records[name].records = event.target.result; };
            tx.objectStore(name).getAllKeys().onsuccess = event => { records[name].keys = event.target.result; };
          }
          tx.oncomplete = () => { db.close(); resolve(JSON.stringify(records)); };
          tx.onabort = () => { db.close(); reject(tx.error); };
        };
      });
      const store = await LottoLearningStore.open();
      try {
        const current = await store.read(); const before = await physicalUpgradeBytes();
        const imported = [oldState, current].map(state => LottoLearningReport.readBackup(LottoLearningReport.exportBackup(state)));
        return { imported: imported.map(result => ({ mode: result.mode, state: result.state })),
          unchanged: before === await physicalUpgradeBytes(), pins: [localStorage.getItem('lottoPinnedFormsV1'), localStorage.getItem('lottoPinnedFormsV2')] };
      } finally { store.close(); }
    }, original);
    assert.deepEqual(backups.imported, [{ mode: 'readonly-import', state: original }, { mode: 'readonly-import', state: mixed }]);
    assert.equal(backups.unchanged, true);
    assert.deepEqual(backups.pins, [PIN_V1, PIN_V2]);
    console.log('PASS old/mixed backups preserve exact saved records without physical-store or PIN writes');

    const archived = await page.evaluate(async states => {
      const archives = states.map((state, index) => {
        const copy = structuredClone(state); copy.experiment.id = 'archived-upgrade-' + index;
        for (const name of ['snapshots', 'observations', 'prizes']) copy[name].forEach(record => { record.experimentId = copy.experiment.id; });
        return { key: 'archive:' + copy.experiment.id, archivedAt: '2025-12-05T12:00:00Z', state: copy };
      });
      await new Promise((resolve, reject) => {
        const request = indexedDB.open('lottoLearningExperimentV1');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result; const tx = db.transaction('meta', 'readwrite');
          archives.forEach(archive => tx.objectStore('meta').add(archive));
          tx.oncomplete = () => { db.close(); resolve(); }; tx.onabort = () => { db.close(); reject(tx.error); };
        };
      });
      const before = await physicalUpgradeBytes(); const store = await LottoLearningStore.open();
      try { return { expected: archives.map(({ archivedAt, state }) => ({ archivedAt, state })), actual: await store.readArchives(),
        active: await store.read(), unchanged: before === await physicalUpgradeBytes() }; }
      finally { store.close(); }
    }, [original, mixed]);
    assert.deepEqual(archived.actual, archived.expected);
    assert.deepEqual(archived.active, mixed);
    assert.equal(archived.unchanged, true);
    console.log('PASS old and mixed-version archives stay readable without rewriting active or archived records');

    // A permissive prefix/substring compatibility rule would wrongly accept this
    // future algorithm; unknown snapshots must quarantine the entire physical DB.
    const unknown = await page.evaluate(async () => {
      await new Promise((resolve, reject) => {
        const request = indexedDB.open('lottoLearningExperimentV1');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result; const tx = db.transaction('snapshots', 'readwrite');
          const snapshots = tx.objectStore('snapshots');
          snapshots.get(['old-balanced-upgrade-fixture', 3702]).onsuccess = event => {
            const snapshot = event.target.result; snapshot.coreVersion += ':future-v999'; snapshots.put(snapshot);
          };
          tx.oncomplete = () => { db.close(); resolve(); }; tx.onabort = () => { db.close(); reject(tx.error); };
        };
      });
      const before = await physicalUpgradeBytes(); const store = await LottoLearningStore.open();
      const code = async action => { try { await action(); return 'saved'; } catch (error) { return error.code; } };
      try {
        const state = await store.read(); const exported = LottoLearningReport.exportBackup(state);
        return { compatibility: state.compatibility, codes: state.incompatibilityCodes,
          commit: await code(() => store.commit(8, {})), pause: await code(() => store.setPaused(8, true)),
          rawExport: exported === JSON.stringify(state.rawBackup), unchanged: before === await physicalUpgradeBytes(),
          pins: [localStorage.getItem('lottoPinnedFormsV1'), localStorage.getItem('lottoPinnedFormsV2')] };
      } finally { store.close(); }
    });
    assert.deepEqual(unknown, { compatibility: 'readonly', codes: ['UNKNOWN_CORE'], commit: 'INCOMPATIBLE_STORE',
      pause: 'INCOMPATIBLE_STORE', rawExport: true, unchanged: true, pins: [PIN_V1, PIN_V2] });
    console.log('PASS unknown snapshot versions remain readonly and raw-exportable without any mutation');
    console.log('Balanced learner upgrade browser verification passed');
  } finally { await h.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
