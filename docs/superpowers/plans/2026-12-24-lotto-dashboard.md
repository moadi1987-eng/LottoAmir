# LottoAmir dashboard and ticket controls Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let Amir deliberately pin a non-validated candidate, remember the workspace and quickly see results in a five-area RTL site.

**Architecture:** Keep the same shell and both mounted documents. The analyzer supplies read-only presentation data to the shell. Use a small shared disclosure helper independent of ticket storage.

**Tech Stack:** Static HTML/CSS, browser JS, Node assert, Playwright and Chrome.

**Spec:** docs/superpowers/specs/2026-12-24-lotto-dashboard-design.md

## Global Constraints

- No changes to lottery algorithms, results, learner storage, printing geometry or site origin.
- Preserve lottoPinnedFormsV2 and V1 compatibility, independent slots, learning records and archives.
- Hebrew RTL; green bold positive prizes only, amber warnings. No real user data in tests.
- Only 14 valid improved rows from a completed current Backtest; no fallback to baseline.

## Review Focus

- Dismiss either manual confirmation: all four slots stay unchanged.
- New data or incomplete candidate: no stale PIN.
- Redraw or reload after closing the newest draw: none reopens.
- Quota failure: UI still toggles and does not reset data.
- Missing prize file or unmatched anchor: no fabricated zero or backdated success.

---

### Task 1: Explicit manual PIN

**Files:** lotto_analyzer.html, tests/verify-pinned-forms-playwright.js
**Interfaces:** keep canPinForm(source, mode) as automatic gate; add canPinManually(source):boolean and optional manual:true on new improved snapshots.

- [ ] Test both prompt cancellations (`assert.equal(after,before)` on raw V2); confirm replacement and assert same three neighbors, exact candidate, manual flag after reload. Reject incomplete, stale and missing rows.
- [ ] Run `node tests/verify-pinned-forms-playwright.js`; expect missing manual path.
- [ ] Require current result and candidate, explain failed checks by the button, route both pin and replace through the same guard and two confirmations. Preserve labels and old slots.
- [ ] Run that test and `node tests/verify-pinned-forms.js`; expect both PASS.
- [ ] Commit the two files by path.

### Task 2: Persistent panels

**Files:** lotto-panels.js, lotto-panels.css, lotto_analyzer.html, lotto-learning-ui.js, Lottery_V41_Final.html, tests/verify-panels-playwright.js
**Interfaces:** window.LottoPanels.attach(element, key, heading) for grouped headings, open(element) for explicit navigation, independent lottoUiPanelsV1 preferences. Preserve existing section IDs, summary nodes and form geometry.

- [ ] Add browser assertions for bulk toggles, direct navigation after collapse, reload (`assert.equal(openDraws,0)`), delayed prize redraw, lazy learner history, editor and storage failure. Compare raw saved pins.
- [ ] Run `node tests/verify-panels-playwright.js`; expect missing controls.
- [ ] Implement accessible buttons with aria-expanded; scope selections to ticket identity and draw, persist explicit none. Retain one PIN draw per ticket. Restore lazy details by context. Keep prize summaries outside collapsed content. Opening a rail target expands it before focus.
- [ ] Run panel test, PIN browser tests and `node tests/verify-learning-regression-playwright.js`; expect PASS without ticket or focus changes.
- [ ] Commit listed paths.

### Task 3: Home and connected visual redesign

**Files:** Lotto_All_In_One.html, index.html, lotto-dashboard.js, lotto-dashboard.css, lotto_analyzer.html, lotto-learning.css, Lottery_V41_Final.html, tests/verify-dashboard-playwright.js, tests/verify-print-form.js, tests/verify-print-shortcut.js
**Interfaces:** analyzer getDashboardSnapshot() provides latest canonical draw, eligible PIN statistics, separately dated learner data. Notify shell via dashboardchange. Reuse setActiveSection, goToAnalyzerSection and child scrollToSection.

- [ ] Test Home first, all five routes, keyboard, no overflow at 390/1440, missing prize data, manual source, no post-anchor draw, persistence and PIN immutability (`assert.equal(rawPinsAfter,rawPinsBefore)`). Explicitly open editor before testing print.
- [ ] Run `node tests/verify-dashboard-playwright.js`; expect missing Home.
- [ ] Build responsive Home, isolated destinations, consistent dark UI and navigation. Reuse getFutureRowsForPin, scorePinnedFormAgainstDraw and calculatePinnedDrawWinnings; never sum learner and PIN. Preserve auto-analysis, transfer and print. Version modified assets.
- [ ] Run dashboard, shell, Backtest, learner and both print tests. Inspect browser renders desktop and mobile. Expect no errors or geometry shifts.
- [ ] Commit the reviewed paths.

### Release

- [ ] Run `git diff --check 2375071` and all Node test entrypoints under tests plus Python unittest discovery; verify clean working tree and unchanged data files.
- [ ] Review storage isolation, no stale result, accessibility and production links. Resolve failures and retest before publish.
- [ ] Confirm remote ancestry then `git push origin HEAD:refs/heads/main` without force. Verify Pages deployment and live browser in an isolated profile with no real user data.
