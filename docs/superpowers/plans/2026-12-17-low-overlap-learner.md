# Low-overlap learner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Release the approved layout for new tickets while retaining all saved tickets.

**Architecture:** Change the frozen rank mapping and add a version to the existing allowlist. Use the stored version for each ticket label, not the experiment header.

**Tech Stack:** JavaScript, IndexedDB, Web Workers, Node, Chromium and Playwright.

**Spec:** `docs/superpowers/specs/2026-12-17-low-overlap-learner-design.md`

## Global Constraints

14 rows, 37 numbers, 2–3 occurrences per number, 210 distinct pairs. Same strong rotation, policy and scoring. No stored-data migration or reset.

## Review Focus

- Legacy and balanced pending tickets survive repeated refresh and are scored from their saved rows.
- New and mixed backups and archives preserve immutable versions and PINs.
- Unsupported versions stay read-only; stale workers cannot create new tickets.
- No future results influence ranks, strong numbers or learning windows.
- Mobile and desktop display the method of each snapshot, including mixed history.

## Task 1: Versioned layout and upgrade

Files: lotto-learning-core.js, lotto-learning-ui.js, lotto-learning-controller.js, lotto-learning-worker.js, lotto_analyzer.html, Lotto_All_In_One.html, docs/learning-experiment.md, tests/verify-learning-{balanced,balanced-playwright,core,worker}.js.

Interfaces: generateBalancedPolicyForm(rows, cutoff, window) returns the same 14-line schema; BALANCED_CORE_VERSION identifies the previous mapping, CORE_VERSION the new one.

- [ ] Pin the studied mapping, require max intersection 1 and 210 pairs, and test both previous versions through real browser refresh, scoring and append. Run the affected Node suites and confirm the old generator fails.
- [ ] Change only the template, strategy and core identifiers, explicit compatibility set, per-version labels and asset versions. Preserve saved rows, comparison arms and window policy.
- [ ] Run node tests/verify-learning-balanced.js and node tests/verify-learning-balanced-playwright.js; expect geometry and preservation checks to pass. Verify stale-version rejection.
- [ ] Commit the scoped implementation and tests. Run every tests/*.js plus Python unittest discovery; expect zero failures. Compare all 1,062 historical draws against the approved research run.

## Release

Review the diff, check the remote tip before non-force push to main, then verify the Pages build, asset bytes and real worker in a fresh browser context.
